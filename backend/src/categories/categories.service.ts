import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import { mapPgError } from '../common/pg-error.util';
import { DatabaseService } from '../database/database.service';
import { RedisService } from '../redis/redis.service';
import { CreateCategoryDto } from './dto/create-category.dto';

export interface CategoryRecord {
  id: number;
  name: string;
  description: string | null;
  createdAt: string;
}

interface CategoryRow {
  id: number;
  name: string;
  description: string | null;
  created_at: Date;
}

@Injectable()
export class CategoriesService {
  constructor(
    private readonly db: DatabaseService,
    @Optional() private readonly redis?: RedisService,
  ) {}

  private toRecord(row: CategoryRow): CategoryRecord {
    return {
      id: row.id,
      name: row.name,
      description: row.description,
      createdAt:
        row.created_at instanceof Date
          ? row.created_at.toISOString()
          : String(row.created_at),
    };
  }

  async findAll(): Promise<CategoryRecord[]> {
    const res = await this.db.query<CategoryRow>(
      'SELECT id, name, description, created_at FROM categories ORDER BY name ASC;',
    );
    return res.rows.map((row) => this.toRecord(row));
  }

  async create(dto: CreateCategoryDto): Promise<CategoryRecord> {
    try {
      const res = await this.db.query<CategoryRow>(
        'INSERT INTO categories (name, description) VALUES ($1, $2) RETURNING id, name, description, created_at;',
        [dto.name, dto.description || null],
      );
      await this.redis?.invalidateProductCaches();
      return this.toRecord(res.rows[0]);
    } catch (err) {
      const mapped = mapPgError(err, {
        unique: `Category "${dto.name}" already exists.`,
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
        'DELETE FROM categories WHERE id = $1 RETURNING id;',
        [id],
      );
      if (res.rowCount === 0) {
        throw new NotFoundException(`Category #${id} not found.`);
      }
      await this.redis?.invalidateProductCaches();
      return { deleted: true, id };
    } catch (err) {
      const mapped = mapPgError(err, {
        foreignKey:
          'Cannot delete category because it still has associated products.',
      });
      if (mapped) {
        throw mapped;
      }
      throw err;
    }
  }
}
