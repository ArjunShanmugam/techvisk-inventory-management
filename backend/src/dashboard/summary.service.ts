import { Injectable, Optional } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { CacheStatus, RedisService } from '../redis/redis.service';

export interface DashboardSummary {
  totalProducts: number;
  totalCategories: number;
  lowStockAlerts: number;
}

@Injectable()
export class SummaryService {
  constructor(
    private readonly db: DatabaseService,
    @Optional() private readonly redis?: RedisService,
  ) {}

  async getSummary(
    onCacheStatus?: (status: CacheStatus) => void,
  ): Promise<DashboardSummary> {
    const cacheKey = 'dashboard:summary';

    if (this.redis) {
      const cached = await this.redis.getJson<DashboardSummary>(cacheKey);
      onCacheStatus?.(cached.status);
      if (cached.status === 'HIT') {
        return cached.value;
      }
    } else {
      onCacheStatus?.('BYPASS');
    }

    const [productsRes, categoriesRes, lowStockRes] = await Promise.all([
      this.db.query<{ total_products: number }>(
        'SELECT COUNT(*)::int AS total_products FROM products;',
      ),
      this.db.query<{ total_categories: number }>(
        'SELECT COUNT(*)::int AS total_categories FROM categories;',
      ),
      this.db.query<{ low_stock_count: number }>(
        'SELECT COUNT(*)::int AS low_stock_count FROM products WHERE current_stock <= 5;',
      ),
    ]);

    const summary: DashboardSummary = {
      totalProducts: productsRes.rows[0]?.total_products ?? 0,
      totalCategories: categoriesRes.rows[0]?.total_categories ?? 0,
      lowStockAlerts: lowStockRes.rows[0]?.low_stock_count ?? 0,
    };

    if (this.redis) {
      await this.redis.setJson(cacheKey, summary);
    }

    return summary;
  }
}
