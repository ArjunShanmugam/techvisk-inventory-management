import {
  Injectable,
  Logger,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { CacheStatus, RedisService } from '../redis/redis.service';

export type ForecastRiskLevel = 'CRITICAL' | 'WATCH' | 'HEALTHY';

export interface InventoryForecastItem {
  productId: number;
  sku: string;
  name: string;
  currentStock: number;
  reorderThreshold: number;
  avgDailyDemand: number;
  predicted7dDemand: number;
  daysUntilStockout: number | null;
  recommendedReorderQty: number;
  riskLevel: ForecastRiskLevel;
  modelUsed: string;
  updatedAt: string | null;
}

export interface ForecastsResponse {
  items: InventoryForecastItem[];
  degraded: boolean;
}

export interface StockAnomalyRecord {
  id: number;
  eventId: string | null;
  productId: number;
  sku: string;
  name: string;
  movementDelta: number;
  baselineDailyAvg: number;
  anomalyScore: number;
  reason: string;
  detectedAt: string;
}

export interface RetrainResponse {
  trained: boolean;
  productsForecasted: number;
  lgbmUsed: boolean;
  isolationForestUsed: boolean;
  lastTrainedAt: string | null;
}

@Injectable()
export class MlService {
  private readonly logger = new Logger(MlService.name);
  static readonly FORECASTS_CACHE_KEY = 'ml:forecasts';

  constructor(
    private readonly db: DatabaseService,
    @Optional() private readonly redis?: RedisService,
  ) {}

  private getMlServiceUrl(): string {
    return (process.env.ML_SERVICE_URL ?? 'http://localhost:8000').replace(
      /\/+$/,
      '',
    );
  }

  private async fetchWithTimeout(
    url: string,
    init: RequestInit = {},
    timeoutMs = 3000,
  ): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { ...init, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  }

  async getForecasts(): Promise<{
    data: ForecastsResponse;
    cacheStatus: CacheStatus;
  }> {
    if (this.redis) {
      const cached = await this.redis.getJson<ForecastsResponse>(
        MlService.FORECASTS_CACHE_KEY,
      );
      if (cached.status === 'HIT') {
        return { data: cached.value, cacheStatus: 'HIT' };
      }
    }

    const cacheStatus: CacheStatus = this.redis ? 'MISS' : 'BYPASS';

    try {
      const res = await this.fetchWithTimeout(
        `${this.getMlServiceUrl()}/forecasts`,
        { method: 'GET' },
        2500,
      );
      if (!res.ok) {
        throw new Error(`ml-service responded with HTTP ${res.status}`);
      }
      const items = (await res.json()) as InventoryForecastItem[];
      const payload: ForecastsResponse = { items, degraded: false };
      if (this.redis) {
        await this.redis.setJson(MlService.FORECASTS_CACHE_KEY, payload, 60);
      }
      return { data: payload, cacheStatus };
    } catch (err) {
      this.logger.warn(
        `ml-service unavailable for /forecasts; falling back to PostgreSQL: ${err instanceof Error ? err.message : String(err)}`,
      );
      const items = await this.queryForecastsFromDb();
      return {
        data: { items, degraded: true },
        cacheStatus,
      };
    }
  }

  async queryForecastsFromDb(): Promise<InventoryForecastItem[]> {
    const res = await this.db.query<{
      product_id: number;
      sku: string;
      name: string;
      current_stock: number;
      reorder_threshold: number;
      avg_daily_demand: string | number;
      predicted_7d_demand: string | number;
      days_until_stockout: string | number | null;
      recommended_reorder_qty: number;
      risk_level: ForecastRiskLevel;
      model_used: string;
      updated_at: Date | string | null;
    }>(
      `SELECT p.id AS product_id, p.sku, p.name, p.current_stock,
              GREATEST(5, CEIL(COALESCE(f.avg_daily_demand, 0) * 7))::int AS reorder_threshold,
              COALESCE(f.avg_daily_demand, 0) AS avg_daily_demand,
              COALESCE(f.predicted_7d_demand, 0) AS predicted_7d_demand,
              f.days_until_stockout,
              COALESCE(f.recommended_reorder_qty, 0) AS recommended_reorder_qty,
              COALESCE(f.risk_level, CASE WHEN p.current_stock <= 0 THEN 'CRITICAL' ELSE 'HEALTHY' END) AS risk_level,
              COALESCE(f.model_used, 'rolling_avg_fallback') AS model_used,
              f.updated_at
       FROM products p
       LEFT JOIN product_stock_forecasts f ON f.product_id = p.id
       ORDER BY
         CASE COALESCE(f.risk_level, 'HEALTHY')
           WHEN 'CRITICAL' THEN 0
           WHEN 'WATCH' THEN 1
           ELSE 2
         END,
         f.days_until_stockout ASC NULLS LAST,
         p.id ASC;`,
    );

    return res.rows.map((r) => ({
      productId: Number(r.product_id),
      sku: r.sku,
      name: r.name,
      currentStock: Number(r.current_stock),
      reorderThreshold: Number(r.reorder_threshold),
      avgDailyDemand: Number(r.avg_daily_demand),
      predicted7dDemand: Number(r.predicted_7d_demand),
      daysUntilStockout:
        r.days_until_stockout !== null ? Number(r.days_until_stockout) : null,
      recommendedReorderQty: Number(r.recommended_reorder_qty),
      riskLevel: r.risk_level,
      modelUsed: r.model_used,
      updatedAt:
        r.updated_at instanceof Date
          ? r.updated_at.toISOString()
          : r.updated_at
            ? String(r.updated_at)
            : null,
    }));
  }

  async getAnomalies(limit = 50): Promise<StockAnomalyRecord[]> {
    const safeLimit = Math.min(Math.max(1, Math.floor(limit)), 200);
    const res = await this.db.query<{
      id: number;
      event_id: string | null;
      product_id: number;
      sku: string;
      name: string;
      movement_delta: number;
      baseline_daily_avg: string | number;
      anomaly_score: string | number;
      reason: string;
      detected_at: Date | string;
    }>(
      `SELECT a.id, a.event_id, a.product_id, p.sku, p.name,
              a.movement_delta, a.baseline_daily_avg, a.anomaly_score,
              a.reason, a.detected_at
       FROM stock_anomalies a
       JOIN products p ON p.id = a.product_id
       ORDER BY a.detected_at DESC, a.id DESC
       LIMIT $1;`,
      [safeLimit],
    );

    return res.rows.map((r) => ({
      id: Number(r.id),
      eventId: r.event_id,
      productId: Number(r.product_id),
      sku: r.sku,
      name: r.name,
      movementDelta: Number(r.movement_delta),
      baselineDailyAvg: Number(r.baseline_daily_avg),
      anomalyScore: Number(r.anomaly_score),
      reason: r.reason,
      detectedAt:
        r.detected_at instanceof Date
          ? r.detected_at.toISOString()
          : String(r.detected_at),
    }));
  }

  async retrain(): Promise<RetrainResponse> {
    try {
      const res = await this.fetchWithTimeout(
        `${this.getMlServiceUrl()}/train`,
        { method: 'POST' },
        15_000,
      );
      if (!res.ok) {
        throw new Error(`ml-service /train returned HTTP ${res.status}`);
      }
      const result = (await res.json()) as RetrainResponse;
      if (this.redis) {
        await this.redis.del(MlService.FORECASTS_CACHE_KEY);
      }
      return result;
    } catch (err) {
      throw new ServiceUnavailableException(
        `ML sidecar is unreachable or failed to retrain: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
}
