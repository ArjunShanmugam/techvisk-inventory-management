import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RolesGuard } from '../auth/roles.guard';
import { DatabaseService } from '../database/database.service';
import { RedisService } from '../redis/redis.service';
import { MlController } from './ml.controller';
import { MlService } from './ml.service';

describe('MlService & MlController', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('falls back gracefully to PostgreSQL rows with degraded=true when ml-service is unreachable', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new Error('ECONNREFUSED')),
    );

    const dbMock = {
      query: vi.fn().mockResolvedValueOnce({
        rowCount: 1,
        rows: [
          {
            product_id: 15,
            sku: 'GRC-003',
            name: 'Whole Wheat Atta (5 kg)',
            current_stock: 10,
            reorder_threshold: 18,
            avg_daily_demand: '2.50',
            predicted_7d_demand: '17.50',
            days_until_stockout: '4.0',
            recommended_reorder_qty: 25,
            risk_level: 'WATCH',
            model_used: 'lightgbm',
            updated_at: new Date('2026-12-24T08:00:00Z'),
          },
        ],
      }),
    } as unknown as DatabaseService;

    const redisMock = {
      getJson: vi.fn().mockResolvedValue({ status: 'MISS' }),
      setJson: vi.fn(),
    } as unknown as RedisService;

    const service = new MlService(dbMock, redisMock);
    const { data, cacheStatus } = await service.getForecasts();

    expect(cacheStatus).toBe('MISS');
    expect(data.degraded).toBe(true);
    expect(data.items).toHaveLength(1);
    expect(data.items[0]).toMatchObject({
      productId: 15,
      sku: 'GRC-003',
      daysUntilStockout: 4.0,
      recommendedReorderQty: 25,
      riskLevel: 'WATCH',
      modelUsed: 'lightgbm',
    });
    expect(redisMock.setJson).not.toHaveBeenCalled();
  });

  it('returns cached forecasts on Redis HIT without calling ml-service', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const cachedPayload = {
      items: [
        {
          productId: 1,
          sku: 'SKU-1',
          name: 'Sensor',
          currentStock: 20,
          reorderThreshold: 11,
          avgDailyDemand: 1.5,
          predicted7dDemand: 10.5,
          daysUntilStockout: 13.3,
          recommendedReorderQty: 1,
          riskLevel: 'HEALTHY',
          modelUsed: 'rolling_avg_fallback',
          updatedAt: null,
        },
      ],
      degraded: false,
    };

    const redisMock = {
      getJson: vi.fn().mockResolvedValue({ status: 'HIT', value: cachedPayload }),
    } as unknown as RedisService;

    const service = new MlService({} as DatabaseService, redisMock);
    const res = await service.getForecasts();

    expect(res.cacheStatus).toBe('HIT');
    expect(res.data).toEqual(cachedPayload);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('enforces @Roles("admin", "manager") on POST /api/ml/retrain (403 for employee)', () => {
    const reflector = new Reflector();
    const guard = new RolesGuard(reflector);
    const handler = MlController.prototype.retrain;

    const makeContext = (roles: string[]) =>
      ({
        switchToHttp: () => ({
          getRequest: () => ({ user: { roles } }),
        }),
        getHandler: () => handler,
        getClass: () => MlController,
      }) as unknown as ExecutionContext;

    expect(() => guard.canActivate(makeContext(['employee']))).toThrow(
      ForbiddenException,
    );
    expect(guard.canActivate(makeContext(['manager']))).toBe(true);
    expect(guard.canActivate(makeContext(['admin']))).toBe(true);
  });
});
