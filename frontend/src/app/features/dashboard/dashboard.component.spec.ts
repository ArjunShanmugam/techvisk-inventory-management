import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { EMPTY, of, throwError } from 'rxjs';
import { Product, StockMovement } from '../../core/models/inventory.models';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { RealtimeInventoryService } from '../../core/services/realtime-inventory.service';
import { computeSquarifiedTreemap } from '../../shared/utils/squarify';
import { DashboardComponent } from './dashboard.component';

const PRODUCTS: Product[] = [
  {
    id: 1,
    sku: 'SKU-1',
    name: 'Alpha Sensor',
    categoryId: 1,
    categoryName: 'Sensors',
    unitPrice: 100,
    currentStock: 0,
    createdAt: '',
    updatedAt: '',
  },
  {
    id: 2,
    sku: 'SKU-2',
    name: 'Beta Motor',
    categoryId: 1,
    categoryName: 'Sensors',
    unitPrice: 250,
    currentStock: 5,
    createdAt: '',
    updatedAt: '',
  },
  {
    id: 3,
    sku: 'SKU-3',
    name: 'Gamma Cable',
    categoryId: 2,
    categoryName: 'Cables',
    unitPrice: 50,
    currentStock: 10,
    createdAt: '',
    updatedAt: '',
  },
];

const MOVEMENTS: StockMovement[] = [
  {
    id: 1,
    productId: 1,
    productName: 'Alpha Sensor',
    sku: 'SKU-1',
    delta: -2,
    reason: 'SALE',
    createdAt: '2026-12-17T14:20:00.000Z',
  },
];

describe('DashboardComponent (Overview)', () => {
  let apiSpy: jasmine.SpyObj<ApiService>;
  let canManageSignal = signal(false);

  beforeEach(async () => {
    canManageSignal = signal(false);

    apiSpy = jasmine.createSpyObj<ApiService>('ApiService', [
      'getDashboardSummary',
      'getCategories',
      'getProducts',
      'getStockMovements',
    ]);
    apiSpy.getDashboardSummary.and.returnValue(
      of({ totalProducts: 3, totalCategories: 2, lowStockAlerts: 2 }),
    );
    apiSpy.getCategories.and.returnValue(of([]));
    apiSpy.getProducts.and.returnValue(
      of({ items: PRODUCTS, total: PRODUCTS.length }),
    );
    apiSpy.getStockMovements.and.returnValue(of(MOVEMENTS));

    const authStub: Partial<AuthService> = {
      canManageCatalog: canManageSignal.asReadonly(),
      canDeleteCatalog: signal(false).asReadonly(),
    };

    const realtimeStub: Partial<RealtimeInventoryService> = {
      status: signal<'live' | 'offline'>('offline'),
      updates$: EMPTY,
      connect: jasmine.createSpy('connect'),
    };

    await TestBed.configureTestingModule({
      imports: [DashboardComponent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { data: { focusMode: 'all' } } },
        },
        { provide: ApiService, useValue: apiSpy },
        { provide: AuthService, useValue: authStub },
        { provide: RealtimeInventoryService, useValue: realtimeStub },
      ],
    }).compileComponents();
  });

  it('computes dark hero band totals and squarified treemap block proportions and labels', async () => {
    const fixture = TestBed.createComponent(DashboardComponent);
    const comp = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    // Value: 100*0 + 250*5 + 50*10 = 1750; Total units: 0+5+10 = 15; Low stock (<=5): 2
    expect(comp.totalUnits()).toBe(15);
    expect(comp.lowStockCount()).toBe(2);

    const el = fixture.nativeElement as HTMLElement;
    const heroText = el.querySelector('.hero-band')?.textContent ?? '';
    expect(heroText).toContain('₹1,750');
    expect(heroText).toContain('15');
    expect(heroText).toContain('2');

    // Treemap blocks: Sensors = 1250 (71.4%), Cables = 500 (28.6%)
    const blocks = comp.treemapBlocks();
    expect(blocks.length).toBe(2);
    expect(blocks[0].name).toBe('Sensors');
    expect(blocks[0].value).toBe(1250);
    expect(blocks[0].percentLabel).toBe('71.4%');
    expect(blocks[1].name).toBe('Cables');
    expect(blocks[1].value).toBe(500);
    expect(blocks[1].percentLabel).toBe('28.6%');

    // Area proportions match value shares (71.4% vs 28.6%, summing to ~100%)
    const area0 = blocks[0].widthPct * blocks[0].heightPct;
    const area1 = blocks[1].widthPct * blocks[1].heightPct;
    expect(area0 / (area0 + area1)).toBeCloseTo(1250 / 1750, 2);
    expect(area1 / (area0 + area1)).toBeCloseTo(500 / 1750, 2);

    // Also verify multi-category (5 categories) splits both horizontally and vertically
    const multi = [
      { id: 1, name: 'A', value: 400 },
      { id: 2, name: 'B', value: 250 },
      { id: 3, name: 'C', value: 180 },
      { id: 4, name: 'D', value: 100 },
      { id: 5, name: 'E', value: 70 },
    ];
    const multiBlocks = computeSquarifiedTreemap(multi, 1000, 340);
    expect(multiBlocks.length).toBe(5);
    expect(multiBlocks.some((b) => b.heightPct < 99)).toBeTrue();
    expect(multiBlocks.some((b) => b.widthPct < 99)).toBeTrue();

    const domBlocks = Array.from(el.querySelectorAll('.treemap-block'));
    expect(domBlocks.length).toBe(2);
    expect(domBlocks[0].textContent).toContain('Sensors');
    expect(domBlocks[0].textContent).toContain('₹1,250');
    expect(domBlocks[0].textContent).toContain('71.4%');
    expect(domBlocks[1].textContent).toContain('Cables');
    expect(domBlocks[1].textContent).toContain('₹500');
    expect(domBlocks[1].textContent).toContain('28.6%');

    // Duplicate product table, category manager, and old kpi-row are removed
    expect(el.querySelector('app-inventory-table')).toBeNull();
    expect(el.querySelector('app-kpi-row')).toBeNull();
    expect(el.querySelector('app-category-sidebar')).toBeNull();
  });

  it('shows recent stock activity for employee role with plain-language reasons', async () => {
    const fixture = TestBed.createComponent(DashboardComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const activity = el.querySelector('.activity-panel')?.textContent ?? '';
    expect(activity).toContain('Alpha Sensor');
    expect(activity).toContain('Sale');
    expect(activity).toContain('-2');
  });

  it('shows an error card instead of zeros or partial totals when product loading fails', async () => {
    apiSpy.getProducts.and.returnValue(
      throwError(() => new Error('Backend down')),
    );

    const fixture = TestBed.createComponent(DashboardComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.error-card[role="alert"]')).not.toBeNull();
    expect(el.querySelector('.hero-band')).toBeNull();
  });
});
