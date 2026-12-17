import {
  Injectable,
  NotFoundException,
  Optional,
  UnprocessableEntityException,
} from '@nestjs/common';
import { mapPgError } from '../common/pg-error.util';
import { DatabaseService } from '../database/database.service';
import { RealtimeService } from '../realtime/realtime.service';
import { RedisService } from '../redis/redis.service';
import { AdjustStockDto } from './dto/adjust-stock.dto';
import { QueryMovementsDto } from './dto/query-movements.dto';

export interface StockMovementRecord {
  id: number;
  productId: number;
  productName?: string;
  sku?: string;
  delta: number;
  reason: string;
  createdAt: string;
}

export interface AdjustStockResult {
  product: {
    id: number;
    sku: string;
    name: string;
    currentStock: number;
    updatedAt: string;
  };
  movement: StockMovementRecord;
}

interface MovementRow {
  id: number;
  product_id: number;
  product_name?: string;
  sku?: string;
  delta: number;
  reason: string;
  created_at: Date;
}

@Injectable()
export class StockService {
  constructor(
    private readonly db: DatabaseService,
    @Optional() private readonly redis?: RedisService,
    @Optional() private readonly realtime?: RealtimeService,
  ) {}

  private toMovementRecord(row: MovementRow): StockMovementRecord {
    return {
      id: row.id,
      productId: row.product_id,
      ...(row.product_name !== undefined
        ? { productName: row.product_name }
        : {}),
      ...(row.sku !== undefined ? { sku: row.sku } : {}),
      delta: Number(row.delta),
      reason: row.reason,
      createdAt:
        row.created_at instanceof Date
          ? row.created_at.toISOString()
          : String(row.created_at),
    };
  }

  async adjustStock(dto: AdjustStockDto): Promise<AdjustStockResult> {
    try {
      const result = await this.db.withTransaction(async (client) => {
        const lockRes = await client.query<{
          id: number;
          sku: string;
          name: string;
          current_stock: number;
        }>(
          'SELECT id, sku, name, current_stock FROM products WHERE id = $1 FOR UPDATE;',
          [dto.productId],
        );

        if (lockRes.rowCount === 0) {
          throw new NotFoundException(`Product #${dto.productId} not found.`);
        }

        const currentProduct = lockRes.rows[0];
        const nextStock = Number(currentProduct.current_stock) + dto.delta;

        if (nextStock < 0) {
          throw new UnprocessableEntityException(
            'Insufficient stock: cannot deduct more than available',
          );
        }

        const movementRes = await client.query<MovementRow>(
          `INSERT INTO stock_movements (product_id, delta, reason)
           VALUES ($1, $2, $3)
           RETURNING id, product_id, delta, reason, created_at;`,
          [dto.productId, dto.delta, dto.reason],
        );

        const updateRes = await client.query<{
          id: number;
          sku: string;
          name: string;
          current_stock: number;
          updated_at: Date;
        }>(
          `UPDATE products
           SET current_stock = $1, updated_at = NOW()
           WHERE id = $2
           RETURNING id, sku, name, current_stock, updated_at;`,
          [nextStock, dto.productId],
        );

        const updated = updateRes.rows[0];
        const movement = movementRes.rows[0];

        return {
          product: {
            id: updated.id,
            sku: updated.sku,
            name: updated.name,
            currentStock: Number(updated.current_stock),
            updatedAt:
              updated.updated_at instanceof Date
                ? updated.updated_at.toISOString()
                : String(updated.updated_at),
          },
          movement: this.toMovementRecord({
            ...movement,
            product_name: updated.name,
            sku: updated.sku,
          }),
        };
      });

      await this.redis?.invalidateProductCaches(result.product.id);
      await this.realtime?.publishProductUpsert('STOCK_ADJUSTED', {
        productId: result.product.id,
        name: result.product.name,
        currentStock: result.product.currentStock,
        delta: result.movement.delta,
        reason: result.movement.reason,
        updatedAt: result.product.updatedAt,
      });

      return result;
    } catch (err) {
      const mapped = mapPgError(err);
      if (mapped) {
        throw mapped;
      }
      throw err;
    }
  }

  async findMovements(
    query: QueryMovementsDto,
  ): Promise<StockMovementRecord[]> {
    const limit = query.limit ?? 50;
    const res = await this.db.query<MovementRow>(
      `SELECT sm.id, sm.product_id, sm.delta, sm.reason, sm.created_at,
              p.name AS product_name, p.sku
       FROM stock_movements sm
       JOIN products p ON sm.product_id = p.id
       ORDER BY sm.created_at DESC, sm.id DESC
       LIMIT $1;`,
      [limit],
    );
    return res.rows.map((row) => this.toMovementRecord(row));
  }
}
