import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { mapPgError } from '../common/pg-error.util';
import { DatabaseService } from '../database/database.service';
import { CreateProductDto } from './dto/create-product.dto';
import { QueryProductsDto } from './dto/query-products.dto';
import { UpdateProductDto } from './dto/update-product.dto';

export interface ProductRecord {
  id: number;
  sku: string;
  name: string;
  categoryId: number;
  categoryName: string;
  unitPrice: number;
  currentStock: number;
  createdAt: string;
  updatedAt: string;
}

interface ProductRow {
  id: number;
  sku: string;
  name: string;
  category_id: number;
  category_name: string;
  unit_price: string | number;
  current_stock: number;
  created_at: Date;
  updated_at: Date;
}

@Injectable()
export class ProductsService {
  constructor(private readonly db: DatabaseService) {}

  private toRecord(row: ProductRow): ProductRecord {
    return {
      id: row.id,
      sku: row.sku,
      name: row.name,
      categoryId: row.category_id,
      categoryName: row.category_name,
      unitPrice: Number(row.unit_price),
      currentStock: Number(row.current_stock),
      createdAt:
        row.created_at instanceof Date
          ? row.created_at.toISOString()
          : String(row.created_at),
      updatedAt:
        row.updated_at instanceof Date
          ? row.updated_at.toISOString()
          : String(row.updated_at),
    };
  }

  async findAll(
    query: QueryProductsDto,
  ): Promise<{ items: ProductRecord[]; total: number }> {
    const search = (query.search ?? '').trim();
    const categoryId = query.categoryId ?? null;
    const limit = query.limit ?? 20;
    const offset = query.offset ?? 0;

    const [itemsRes, countRes] = await Promise.all([
      this.db.query<ProductRow>(
        `SELECT p.id, p.sku, p.name, p.category_id, p.unit_price, p.current_stock,
                p.created_at, p.updated_at, c.name AS category_name
         FROM products p
         JOIN categories c ON p.category_id = c.id
         WHERE ($1 = '' OR p.name ILIKE '%' || $1 || '%' OR p.sku ILIKE '%' || $1 || '%')
           AND ($2::int IS NULL OR p.category_id = $2)
         ORDER BY p.id DESC
         LIMIT $3 OFFSET $4;`,
        [search, categoryId, limit, offset],
      ),
      this.db.query<{ total: number }>(
        `SELECT COUNT(*)::int AS total
         FROM products p
         WHERE ($1 = '' OR p.name ILIKE '%' || $1 || '%' OR p.sku ILIKE '%' || $1 || '%')
           AND ($2::int IS NULL OR p.category_id = $2);`,
        [search, categoryId],
      ),
    ]);

    return {
      items: itemsRes.rows.map((row) => this.toRecord(row)),
      total: countRes.rows[0]?.total ?? 0,
    };
  }

  async create(dto: CreateProductDto): Promise<ProductRecord> {
    const initialStock = dto.initialStock ?? 0;

    try {
      return await this.db.withTransaction(async (client) => {
        const catRes = await client.query<{ id: number; name: string }>(
          'SELECT id, name FROM categories WHERE id = $1;',
          [dto.categoryId],
        );
        if (catRes.rowCount === 0) {
          throw new NotFoundException(`Category #${dto.categoryId} not found.`);
        }

        const insertRes = await client.query<Omit<ProductRow, 'category_name'>>(
          `INSERT INTO products (sku, name, category_id, unit_price, current_stock)
           VALUES ($1, $2, $3, $4, $5)
           RETURNING id, sku, name, category_id, unit_price, current_stock, created_at, updated_at;`,
          [dto.sku, dto.name, dto.categoryId, dto.unitPrice, initialStock],
        );

        const created = insertRes.rows[0];

        if (initialStock > 0) {
          await client.query(
            `INSERT INTO stock_movements (product_id, delta, reason)
             VALUES ($1, $2, 'INITIAL_STOCK');`,
            [created.id, initialStock],
          );
        }

        return this.toRecord({
          ...created,
          category_name: catRes.rows[0].name,
        });
      });
    } catch (err) {
      const mapped = mapPgError(err, {
        unique: `Product SKU "${dto.sku}" already exists.`,
      });
      if (mapped) {
        throw mapped;
      }
      throw err;
    }
  }

  async update(id: number, dto: UpdateProductDto): Promise<ProductRecord> {
    const setClauses: string[] = [];
    const params: unknown[] = [];

    if (dto.sku !== undefined) {
      params.push(dto.sku);
      setClauses.push(`sku = $${params.length}`);
    }
    if (dto.name !== undefined) {
      params.push(dto.name);
      setClauses.push(`name = $${params.length}`);
    }
    if (dto.categoryId !== undefined) {
      const catRes = await this.db.query<{ id: number }>(
        'SELECT id FROM categories WHERE id = $1;',
        [dto.categoryId],
      );
      if (catRes.rowCount === 0) {
        throw new NotFoundException(`Category #${dto.categoryId} not found.`);
      }
      params.push(dto.categoryId);
      setClauses.push(`category_id = $${params.length}`);
    }
    if (dto.unitPrice !== undefined) {
      params.push(dto.unitPrice);
      setClauses.push(`unit_price = $${params.length}`);
    }

    if (setClauses.length === 0) {
      throw new BadRequestException('No updatable fields provided.');
    }

    setClauses.push('updated_at = NOW()');
    params.push(id);

    try {
      const res = await this.db.query<ProductRow>(
        `WITH updated AS (
           UPDATE products
           SET ${setClauses.join(', ')}
           WHERE id = $${params.length}
           RETURNING id, sku, name, category_id, unit_price, current_stock, created_at, updated_at
         )
         SELECT u.id, u.sku, u.name, u.category_id, u.unit_price, u.current_stock,
                u.created_at, u.updated_at, c.name AS category_name
         FROM updated u
         JOIN categories c ON u.category_id = c.id;`,
        params,
      );

      if (res.rowCount === 0) {
        throw new NotFoundException(`Product #${id} not found.`);
      }

      return this.toRecord(res.rows[0]);
    } catch (err) {
      const mapped = mapPgError(err, {
        unique: dto.sku
          ? `Product SKU "${dto.sku}" already exists.`
          : 'Duplicate product SKU.',
      });
      if (mapped) {
        throw mapped;
      }
      throw err;
    }
  }

  async remove(id: number): Promise<{ deleted: true; id: number }> {
    try {
      const res = await this.db.query<{ id: number }>(
        'DELETE FROM products WHERE id = $1 RETURNING id;',
        [id],
      );
      if (res.rowCount === 0) {
        throw new NotFoundException(`Product #${id} not found.`);
      }
      return { deleted: true, id };
    } catch (err) {
      const mapped = mapPgError(err, {
        foreignKey:
          'Cannot delete product because it has historical stock movements.',
      });
      if (mapped) {
        throw mapped;
      }
      throw err;
    }
  }
}
