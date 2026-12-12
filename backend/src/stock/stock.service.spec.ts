import {
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { DatabaseService } from '../database/database.service';
import { StockService } from './stock.service';

describe('StockService', () => {
  it('locks row with FOR UPDATE, records movement, and updates stock on valid adjustment', async () => {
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

    const service = new StockService(dbMock);
    const result = await service.adjustStock({
      productId: 1,
      delta: -3,
      reason: 'SALE',
    });

    expect(queryMock.mock.calls[0][0]).toContain('FOR UPDATE');
    expect(result.product.currentStock).toBe(7);
    expect(result.movement.delta).toBe(-3);
    expect(result.movement.reason).toBe('SALE');
  });

  it('throws 422 UnprocessableEntityException when deduction exceeds current_stock', async () => {
    const queryMock = vi.fn().mockResolvedValueOnce({
      rowCount: 1,
      rows: [{ id: 1, sku: 'GRO-1', name: 'Rice 5kg', current_stock: 2 }],
    });

    const dbMock = {
      withTransaction: vi.fn(async (fn) => fn({ query: queryMock })),
    } as unknown as DatabaseService;

    const service = new StockService(dbMock);

    await expect(
      service.adjustStock({ productId: 1, delta: -5, reason: 'ADJUSTMENT' }),
    ).rejects.toThrow(UnprocessableEntityException);
  });

  it('throws 404 NotFoundException when product does not exist', async () => {
    const queryMock = vi.fn().mockResolvedValueOnce({
      rowCount: 0,
      rows: [],
    });

    const dbMock = {
      withTransaction: vi.fn(async (fn) => fn({ query: queryMock })),
    } as unknown as DatabaseService;

    const service = new StockService(dbMock);

    await expect(
      service.adjustStock({ productId: 999, delta: 1, reason: 'RESTOCK' }),
    ).rejects.toThrow(NotFoundException);
  });
});
