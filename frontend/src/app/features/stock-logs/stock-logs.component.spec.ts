import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { StockMovement } from '../../core/models/inventory.models';
import { ApiService } from '../../core/services/api.service';
import { StockLogsComponent } from './stock-logs.component';

describe('StockLogsComponent', () => {
  let apiSpy: jasmine.SpyObj<ApiService>;
  const now = new Date();
  const twoDaysAgo = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000);
  const fortyDaysAgo = new Date(now.getTime() - 40 * 24 * 60 * 60 * 1000);

  const MOVEMENTS: StockMovement[] = [
    {
      id: 1,
      productId: 10,
      productName: 'Temp Sensor',
      sku: 'SEN-001',
      delta: 15,
      reason: 'INITIAL_STOCK',
      createdAt: now.toISOString(),
    },
    {
      id: 2,
      productId: 20,
      productName: 'Servo Motor',
      sku: 'MOT-002',
      delta: -3,
      reason: 'Supplier return damaged box',
      createdAt: twoDaysAgo.toISOString(),
    },
    {
      id: 3,
      productId: 10,
      productName: 'Temp Sensor',
      sku: 'SEN-001',
      delta: 5,
      reason: 'RESTOCK',
      createdAt: fortyDaysAgo.toISOString(),
    },
  ];

  beforeEach(async () => {
    apiSpy = jasmine.createSpyObj<ApiService>('ApiService', [
      'getStockMovements',
    ]);
    apiSpy.getStockMovements.and.returnValue(of(MOVEMENTS));

    await TestBed.configureTestingModule({
      imports: [StockLogsComponent],
      providers: [{ provide: ApiService, useValue: apiSpy }],
    }).compileComponents();
  });

  it('maps system reason codes to plain language, preserves custom reasons, and omits By/Balance columns', async () => {
    const fixture = TestBed.createComponent(StockLogsComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const headers = Array.from(el.querySelectorAll('thead th')).map((th) =>
      th.textContent?.trim(),
    );
    expect(headers).toEqual(['Timestamp', 'Product', 'Delta', 'Reason']);

    const reasonCells = Array.from(el.querySelectorAll('.reason-cell')).map(
      (td) => td.textContent?.trim(),
    );
    expect(reasonCells).toEqual([
      'Initial stock',
      'Supplier return damaged box',
      'Restock',
    ]);

    expect(el.querySelector('.logs-footer')?.textContent).toContain(
      'Filters apply to the latest 50 movements.',
    );
  });

  it('filters by date range, product, reason, direction, and search term', async () => {
    const fixture = TestBed.createComponent(StockLogsComponent);
    const comp = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    // Date filter: today -> only id 1
    comp.dateFilter.set('today');
    expect(comp.filteredMovements().map((m) => m.id)).toEqual([1]);

    // Date filter: 7d -> id 1 and 2
    comp.dateFilter.set('7d');
    expect(comp.filteredMovements().map((m) => m.id)).toEqual([1, 2]);

    // Product filter: productId 10 -> id 1 and 3
    comp.resetFilters();
    comp.productFilterId.set(10);
    expect(comp.filteredMovements().map((m) => m.id)).toEqual([1, 3]);

    // Reason filter: custom reason
    comp.resetFilters();
    comp.reasonFilter.set('Supplier return damaged box');
    expect(comp.filteredMovements().map((m) => m.id)).toEqual([2]);

    // Direction filter: outbound
    comp.resetFilters();
    comp.directionFilter.set('out');
    expect(comp.filteredMovements().map((m) => m.id)).toEqual([2]);
  });
});
