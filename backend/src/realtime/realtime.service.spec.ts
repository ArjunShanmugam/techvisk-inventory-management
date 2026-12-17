import { describe, expect, it, vi } from 'vitest';
import { DatabaseService } from '../database/database.service';
import { StockService } from '../stock/stock.service';
import { RealtimeService } from './realtime.service';

describe('RealtimeService & Graceful Degradation', () => {
  it('stays in disabled/no-op mode when Firebase env vars are missing', async () => {
    const prevUrl = process.env.FIREBASE_DATABASE_URL;
    delete process.env.FIREBASE_DATABASE_URL;

    const service = new RealtimeService();
    service.onModuleInit();

    expect(service.isEnabled()).toBe(false);
    await expect(
      service.publishProductUpsert('PRODUCT_CREATED', {
        productId: 1,
        name: 'Item',
        currentStock: 10,
        updatedAt: '2026-01-01T00:00:00.000Z',
      }),
    ).resolves.toBeUndefined();

    if (prevUrl !== undefined) {
      process.env.FIREBASE_DATABASE_URL = prevUrl;
    }
  });

  it('catches and logs Firebase write errors without throwing', async () => {
    const service = new RealtimeService();
    const setMock = vi.fn().mockRejectedValue(new Error('Firebase unavailable'));

    (service as unknown as { enabled: boolean; db: unknown }).enabled = true;
    (service as unknown as { db: unknown }).db = {
      ref: vi.fn(() => ({ set: setMock, remove: vi.fn() })),
    };

    await expect(
      service.publishProductUpsert('STOCK_ADJUSTED', {
        productId: 1,
        name: 'Rice 5kg',
        currentStock: 7,
        delta: -3,
        reason: 'SALE',
        updatedAt: '2026-01-01T00:00:00.000Z',
      }),
    ).resolves.toBeUndefined();
  });

  it('StockService.adjustStock still succeeds when RealtimeService fails or throws', async () => {
    const queryMock = vi
      .fn()
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: 1, sku: 'GRO-1', name: 'Rice 5kg', current_stock: 10 }],
      })
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [
          {
            id: 42,
            product_id: 1,
            delta: -3,
            reason: 'SALE',
            created_at: new Date('2026-01-01T00:00:00Z'),
          },
        ],
      })
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [
          {
            id: 1,
            sku: 'GRO-1',
            name: 'Rice 5kg',
            current_stock: 7,
            updated_at: new Date('2026-01-01T00:00:00Z'),
          },
        ],
      });

    const dbMock = {
      withTransaction: vi.fn(async (fn) => fn({ query: queryMock })),
    } as unknown as DatabaseService;

    const realtimeService = new RealtimeService();
    (realtimeService as unknown as { enabled: boolean; db: unknown }).enabled =
      true;
    (realtimeService as unknown as { db: unknown }).db = {
      ref: vi.fn(() => ({
        set: vi.fn().mockRejectedValue(new Error('Network timeout')),
      })),
    };

    const stockService = new StockService(dbMock, undefined, realtimeService);
    const result = await stockService.adjustStock({
      productId: 1,
      delta: -3,
      reason: 'SALE',
    });

    expect(result.product.currentStock).toBe(7);
    expect(result.movement.delta).toBe(-3);
  });
});
