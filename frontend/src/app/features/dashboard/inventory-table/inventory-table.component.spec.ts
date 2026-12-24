import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { EMPTY, Subject, of } from 'rxjs';
import { Product } from '../../../core/models/inventory.models';
import { ApiService } from '../../../core/services/api.service';
import { AuthService } from '../../../core/services/auth.service';
import { ErrorBannerService } from '../../../core/services/error-banner.service';
import { InventoryStateService } from '../../../core/services/inventory-state.service';
import {
  RealtimeInventoryService,
  RealtimeInventoryUpdate,
} from '../../../core/services/realtime-inventory.service';
import { InventoryTableComponent } from './inventory-table.component';

function makeProduct(id: number, overrides: Partial<Product> = {}): Product {
  return {
    id,
    sku: `SKU-${String(id).padStart(3, '0')}`,
    name: `Product ${String(id).padStart(3, '0')}`,
    categoryId: id % 2 === 0 ? 2 : 1,
    categoryName: id % 2 === 0 ? 'Hardware' : 'Sensors',
    unitPrice: id * 100,
    currentStock: 10 + id,
    createdAt: '2026-12-17T14:20:00.000Z',
    updatedAt: '2026-12-17T14:20:00.000Z',
    ...overrides,
  };
}

describe('InventoryTableComponent & InventoryStateService', () => {
  let apiSpy: jasmine.SpyObj<ApiService>;
  let canManageSignal = signal(true);
  let canDeleteSignal = signal(true);
  let updatesSubject: Subject<RealtimeInventoryUpdate>;

  beforeEach(async () => {
    canManageSignal = signal(true);
    canDeleteSignal = signal(true);
    updatesSubject = new Subject<RealtimeInventoryUpdate>();

    apiSpy = jasmine.createSpyObj<ApiService>('ApiService', [
      'getProducts',
      'getCategories',
      'getDashboardSummary',
      'adjustStock',
      'deleteProduct',
    ]);
    apiSpy.getCategories.and.returnValue(
      of([
        { id: 1, name: 'Sensors', description: null, createdAt: '' },
        { id: 2, name: 'Hardware', description: null, createdAt: '' },
      ]),
    );
    apiSpy.getDashboardSummary.and.returnValue(
      of({ totalProducts: 0, totalCategories: 2, lowStockAlerts: 0 }),
    );
    apiSpy.getProducts.and.returnValue(of({ items: [], total: 0 }));

    const authStub: Partial<AuthService> = {
      canManageCatalog: canManageSignal.asReadonly(),
      canDeleteCatalog: canDeleteSignal.asReadonly(),
    };

    const realtimeStub: Partial<RealtimeInventoryService> = {
      status: signal<'live' | 'offline'>('offline'),
      updates$: updatesSubject.asObservable(),
      connect: jasmine.createSpy('connect'),
    };

    await TestBed.configureTestingModule({
      imports: [InventoryTableComponent],
      providers: [
        { provide: ApiService, useValue: apiSpy },
        { provide: AuthService, useValue: authStub },
        { provide: RealtimeInventoryService, useValue: realtimeStub },
      ],
    }).compileComponents();
  });

  it('shows Edit and Delete for admin, Edit only for manager, and no overflow menu for employee', () => {
    const state = TestBed.inject(InventoryStateService);
    state.products.set([makeProduct(1)]);
    state.totalProductsCount.set(1);

    const fixture = TestBed.createComponent(InventoryTableComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    // Admin: stepper + Note + overflow (Edit, Delete)
    expect(el.querySelector('.stepper-minus')).not.toBeNull();
    expect(el.querySelector('.stepper-plus')).not.toBeNull();
    expect(el.querySelector('.adjust-btn')?.textContent?.trim()).toBe('Note');

    const overflowBtn = el.querySelector('.overflow-btn') as HTMLButtonElement;
    expect(overflowBtn).not.toBeNull();
    overflowBtn.click();
    fixture.detectChanges();
    let menuItems = Array.from(el.querySelectorAll('.overflow-item')).map((n) =>
      n.textContent?.trim(),
    );
    expect(menuItems).toEqual(['Edit', 'Delete']);

    // Manager: Edit only
    canDeleteSignal.set(false);
    fixture.detectChanges();
    menuItems = Array.from(el.querySelectorAll('.overflow-item')).map((n) =>
      n.textContent?.trim(),
    );
    expect(menuItems).toEqual(['Edit']);

    // Employee: no overflow menu, but stepper and Note remain visible
    canManageSignal.set(false);
    fixture.detectChanges();
    expect(el.querySelector('.overflow-btn')).toBeNull();
    expect(el.querySelector('.stepper-minus')).not.toBeNull();
    expect(el.querySelector('.adjust-btn')?.textContent?.trim()).toBe('Note');
  });

  it('fetches all pages with limit 100 and surfaces an error if loading is incomplete', async () => {
    const page1 = Array.from({ length: 100 }, (_, i) => makeProduct(i + 1));
    const page2 = Array.from({ length: 25 }, (_, i) => makeProduct(i + 101));

    apiSpy.getProducts.and.callFake((_search, limit, offset) => {
      expect(limit).toBe(100);
      if (offset === 0) {
        return of({ items: page1, total: 125 });
      }
      return of({ items: page2, total: 125 });
    });

    const state = TestBed.inject(InventoryStateService);
    const errorBanner = TestBed.inject(ErrorBannerService);
    await state.refreshProducts();

    expect(apiSpy.getProducts.calls.count()).toBe(2);
    expect(state.products().length).toBe(125);
    expect(errorBanner.message()).toBeNull();

    // Incomplete load: total=125 but second page returns empty
    apiSpy.getProducts.calls.reset();
    apiSpy.getProducts.and.callFake((_search, _limit, offset) => {
      if (offset === 0) {
        return of({ items: page1, total: 125 });
      }
      return of({ items: [], total: 125 });
    });

    await state.refreshProducts();
    expect(state.products().length).toBe(0);
    expect(errorBanner.message()).toContain('Incomplete product load (100 of 125)');
  });

  it('filters and sorts across all loaded products beyond the first 20-item page', () => {
    const state = TestBed.inject(InventoryStateService);
    const items = Array.from({ length: 25 }, (_, i) =>
      makeProduct(i + 1, {
        unitPrice: (25 - i) * 10,
        currentStock: i === 24 ? 2 : 20, // Item #25 (beyond page 1) is low stock
        categoryId: i === 24 ? 2 : 1,
      }),
    );
    state.products.set(items);
    state.totalProductsCount.set(25);

    const fixture = TestBed.createComponent(InventoryTableComponent);
    const comp = fixture.componentInstance;
    fixture.detectChanges();

    // Default page size is 20, sorted by name asc -> Product 025 is on page 2
    expect(comp.pagedProducts().length).toBe(20);
    expect(comp.pagedProducts().some((p) => p.id === 25)).toBeFalse();

    // Sort by price asc: Product 025 has lowest price (10) so it moves to page 1
    comp.toggleSort('price');
    fixture.detectChanges();
    expect(comp.pagedProducts()[0].id).toBe(25);

    // Filter by low stock: finds Product 025 from beyond page 1
    state.setStockFilter('low');
    fixture.detectChanges();
    expect(comp.pagedProducts().map((p) => p.id)).toEqual([25]);

    // Filter by category 2: finds Product 025
    state.setStockFilter('all');
    state.setCategoryFilter(2);
    fixture.detectChanges();
    expect(comp.pagedProducts().map((p) => p.id)).toEqual([25]);
  });

  it('applies live-flash only on realtime updates (not initial load) and restores focus on Escape', async () => {
    const state = TestBed.inject(InventoryStateService);
    apiSpy.getProducts.and.returnValue(of({ items: [makeProduct(1)], total: 1 }));
    await state.refreshProducts();

    const fixture = TestBed.createComponent(InventoryTableComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    // Not flashing on initial load
    expect(el.querySelectorAll('.live-flash').length).toBe(0);

    // Emit live update
    updatesSubject.next({
      type: 'STOCK_ADJUSTED',
      productId: 1,
      currentStock: 15,
      updatedAt: '2026-12-23T10:00:00.000Z',
    });
    fixture.detectChanges();
    expect(el.querySelectorAll('.live-flash').length).toBe(2);

    // Open overflow menu and press Escape -> closes and returns focus to trigger
    const overflowBtn = el.querySelector('.overflow-btn') as HTMLButtonElement;
    overflowBtn.focus();
    overflowBtn.click();
    fixture.detectChanges();
    expect(el.querySelector('.overflow-menu')).not.toBeNull();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(el.querySelector('.overflow-menu')).toBeNull();
    expect(document.activeElement).toBe(overflowBtn);
  });
});
