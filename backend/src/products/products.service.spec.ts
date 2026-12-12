import { ConflictException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { DatabaseService } from '../database/database.service';
import { ProductsService } from './products.service';

describe('ProductsService', () => {
  it('inserts INITIAL_STOCK movement inside transaction when initialStock > 0', async () => {
    const queryMock = vi
      .fn()
      .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 2, name: 'Grocery' }] })
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [
          {
            id: 10,
            sku: 'GRO-RICE',
            name: 'Rice 5kg',
            category_id: 2,
            unit_price: '450.00',
            current_stock: 18,
            created_at: new Date('2026-01-01T00:00:00Z'),
            updated_at: new Date('2026-01-01T00:00:00Z'),
          },
        ],
      })
      .mockResolvedValueOnce({ rowCount: 1, rows: [] });

    const dbMock = {
      withTransaction: vi.fn(async (fn) => fn({ query: queryMock })),
    } as unknown as DatabaseService;

    const service = new ProductsService(dbMock);
    const product = await service.create({
      sku: 'GRO-RICE',
      name: 'Rice 5kg',
      categoryId: 2,
      unitPrice: 450,
      initialStock: 18,
    });

    expect(product.currentStock).toBe(18);
    expect(queryMock).toHaveBeenCalledTimes(3);
    expect(queryMock.mock.calls[2][0]).toContain('INITIAL_STOCK');
  });

  it('throws 404 NotFoundException if categoryId does not exist', async () => {
    const queryMock = vi.fn().mockResolvedValueOnce({ rowCount: 0, rows: [] });
    const dbMock = {
      withTransaction: vi.fn(async (fn) => fn({ query: queryMock })),
    } as unknown as DatabaseService;

    const service = new ProductsService(dbMock);

    await expect(
      service.create({
        sku: 'X-1',
        name: 'Item',
        categoryId: 99,
        unitPrice: 10,
      }),
    ).rejects.toThrow(NotFoundException);
  });

  it('maps PostgreSQL 23503 foreign key violation on delete to 409 Conflict', async () => {
    const dbMock = {
      query: vi.fn().mockRejectedValueOnce({ code: '23503' }),
    } as unknown as DatabaseService;

    const service = new ProductsService(dbMock);
    await expect(service.remove(1)).rejects.toThrow(ConflictException);
  });
});
