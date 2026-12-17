import { describe, expect, it, vi } from 'vitest';
import { DatabaseService } from '../database/database.service';
import { ProductsService } from '../products/products.service';
import { SummaryService } from '../dashboard/summary.service';
import { RedisService } from './redis.service';

describe('RedisService & Cache-Aside Integration', () => {
  it('returns BYPASS when Redis client is not ready or throws on GET', async () => {
    const service = new RedisService();
    expect(await service.getJson('dashboard:summary')).toEqual({
      status: 'BYPASS',
    });

    (service as unknown as { client: unknown; isReady: boolean }).isReady = true;
    (service as unknown as { client: unknown }).client = {
      get: vi.fn().mockRejectedValueOnce(new Error('ECONNREFUSED')),
    };

    expect(await service.getJson('dashboard:summary')).toEqual({
      status: 'BYPASS',
    });
  });

  it('returns HIT on cached JSON and MISS when key is absent', async () => {
    const service = new RedisService();
    const getMock = vi
      .fn()
      .mockResolvedValueOnce(JSON.stringify({ totalProducts: 5 }))
      .mockResolvedValueOnce(null);

    (service as unknown as { client: unknown; isReady: boolean }).isReady = true;
    (service as unknown as { client: unknown }).client = { get: getMock };

    expect(await service.getJson('dashboard:summary')).toEqual({
      status: 'HIT',
      value: { totalProducts: 5 },
    });
    expect(await service.getJson('products:detail:1')).toEqual({
      status: 'MISS',
    });
  });

  it('invalidates detail, summary, and list keys via SCAN on write', async () => {
    const service = new RedisService();
    const delMock = vi.fn().mockResolvedValue(1);
    const scanMock = vi
      .fn()
      .mockResolvedValueOnce(['0', ['products:list:search=:page=1:limit=20:cat=all']]);

    (service as unknown as { client: unknown; isReady: boolean }).isReady = true;
    (service as unknown as { client: unknown }).client = {
      del: delMock,
      scan: scanMock,
    };

    await service.invalidateProductCaches(42);

    expect(delMock).toHaveBeenCalledWith('dashboard:summary', 'products:detail:42');
    expect(scanMock).toHaveBeenCalledWith(
      '0',
      'MATCH',
      'products:list:*',
      'COUNT',
      100,
    );
    expect(delMock).toHaveBeenCalledWith(
      'products:list:search=:page=1:limit=20:cat=all',
    );
  });

  it('ProductsService.findOne serves HIT from Redis without querying PostgreSQL', async () => {
    const dbMock = {
      query: vi.fn(),
    } as unknown as DatabaseService;

    const cachedProduct = {
      id: 7,
      sku: 'ELEC-7',
      name: 'USB-C Hub',
      categoryId: 1,
      categoryName: 'Electronics',
      unitPrice: 49.99,
      currentStock: 12,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };

    const redisMock = {
      getJson: vi.fn().mockResolvedValueOnce({ status: 'HIT', value: cachedProduct }),
      setJson: vi.fn(),
    } as unknown as RedisService;

    const service = new ProductsService(dbMock, redisMock);
    let observedStatus = '';
    const result = await service.findOne(7, (status) => {
      observedStatus = status;
    });

    expect(observedStatus).toBe('HIT');
    expect(result).toEqual(cachedProduct);
    expect(dbMock.query).not.toHaveBeenCalled();
  });

  it('SummaryService.getSummary falls back to PostgreSQL when Redis returns BYPASS', async () => {
    const dbMock = {
      query: vi
        .fn()
        .mockResolvedValueOnce({ rows: [{ total_products: 14 }] })
        .mockResolvedValueOnce({ rows: [{ total_categories: 3 }] })
        .mockResolvedValueOnce({ rows: [{ low_stock_count: 2 }] }),
    } as unknown as DatabaseService;

    const redisMock = {
      getJson: vi.fn().mockResolvedValueOnce({ status: 'BYPASS' }),
      setJson: vi.fn().mockResolvedValueOnce(undefined),
    } as unknown as RedisService;

    const service = new SummaryService(dbMock, redisMock);
    let observedStatus = '';
    const summary = await service.getSummary((status) => {
      observedStatus = status;
    });

    expect(observedStatus).toBe('BYPASS');
    expect(summary).toEqual({
      totalProducts: 14,
      totalCategories: 3,
      lowStockAlerts: 2,
    });
    expect(dbMock.query).toHaveBeenCalledTimes(3);
  });

  it('ProductsService.update invalidates caches only after DB update succeeds', async () => {
    const dbMock = {
      query: vi.fn().mockResolvedValueOnce({
        rowCount: 1,
        rows: [
          {
            id: 3,
            sku: 'SKU-3',
            name: 'Updated Item',
            category_id: 1,
            category_name: 'General',
            unit_price: '19.50',
            current_stock: 5,
            created_at: new Date('2026-01-01T00:00:00Z'),
            updated_at: new Date('2026-01-02T00:00:00Z'),
          },
        ],
      }),
    } as unknown as DatabaseService;

    const redisMock = {
      invalidateProductCaches: vi.fn().mockResolvedValueOnce(undefined),
    } as unknown as RedisService;

    const service = new ProductsService(dbMock, redisMock);
    const updated = await service.update(3, { name: 'Updated Item' });

    expect(updated.name).toBe('Updated Item');
    expect(redisMock.invalidateProductCaches).toHaveBeenCalledWith(3);
  });
});
