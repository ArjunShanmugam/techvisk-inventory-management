import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { EMPTY, Subject, of } from 'rxjs';
import { Order, Product } from '../../core/models/inventory.models';
import { ApiService } from '../../core/services/api.service';
import { RealtimeInventoryService } from '../../core/services/realtime-inventory.service';
import { OrdersComponent } from './orders.component';

const PRODUCTS: Product[] = [
  {
    id: 1,
    sku: 'SEN-001',
    name: 'Temp Sensor',
    categoryId: 1,
    categoryName: 'Sensors',
    unitPrice: 500,
    currentStock: 20,
    createdAt: '',
    updatedAt: '',
  },
  {
    id: 2,
    sku: 'MOT-002',
    name: 'Servo Motor',
    categoryId: 1,
    categoryName: 'Sensors',
    unitPrice: 1200,
    currentStock: 10,
    createdAt: '',
    updatedAt: '',
  },
];

const ORDERS: Order[] = [
  {
    id: 101,
    orderNumber: 'ORD-101',
    customerName: 'Acme Corp',
    status: 'CONFIRMED',
    priority: 'NORMAL',
    totalAmount: 1000,
    createdAt: '2026-12-17T14:20:00.000Z',
    updatedAt: '2026-12-17T14:20:00.000Z',
    items: [],
  },
  {
    id: 102,
    orderNumber: 'ORD-102',
    customerName: 'Beta Labs',
    status: 'PENDING',
    priority: 'HIGH',
    totalAmount: 500,
    createdAt: '2026-12-17T14:21:00.000Z',
    updatedAt: '2026-12-17T14:21:00.000Z',
    items: [],
  },
  {
    id: 103,
    orderNumber: 'ORD-103',
    customerName: 'Gamma Inc',
    status: 'FAILED',
    priority: 'URGENT',
    totalAmount: 1200,
    createdAt: '2026-12-17T14:22:00.000Z',
    updatedAt: '2026-12-17T14:22:00.000Z',
    items: [],
  },
];

describe('OrdersComponent', () => {
  let apiSpy: jasmine.SpyObj<ApiService>;

  beforeEach(async () => {
    apiSpy = jasmine.createSpyObj<ApiService>('ApiService', [
      'getProducts',
      'getOrders',
      'getOrderEventFlowStatus',
      'createOrder',
      'getCategories',
      'getDashboardSummary',
    ]);
    apiSpy.getProducts.and.returnValue(
      of({ items: PRODUCTS, total: PRODUCTS.length }),
    );
    apiSpy.getOrders.and.returnValue(of(ORDERS));
    apiSpy.getOrderEventFlowStatus.and.returnValue(
      of({ outboxEvents: [], processedEvents: [], notifications: [] }),
    );
    apiSpy.getCategories.and.returnValue(of([]));
    apiSpy.getDashboardSummary.and.returnValue(
      of({ totalProducts: 2, totalCategories: 1, lowStockAlerts: 0 }),
    );

    const realtimeStub: Partial<RealtimeInventoryService> = {
      status: signal<'live' | 'offline'>('offline'),
      updates$: EMPTY,
      connect: jasmine.createSpy('connect'),
    };

    await TestBed.configureTestingModule({
      imports: [OrdersComponent],
      providers: [
        { provide: ApiService, useValue: apiSpy },
        { provide: RealtimeInventoryService, useValue: realtimeStub },
      ],
    }).compileComponents();

    spyOn(window, 'setInterval').and.returnValue(
      0 as unknown as ReturnType<typeof setInterval>,
    );
  });

  it('renders order statuses as a 6px dot plus distinct label for Confirmed, Pending, and Failed', async () => {
    const fixture = TestBed.createComponent(OrdersComponent);
    await fixture.componentInstance.ngOnInit();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const indicators = Array.from(el.querySelectorAll('.status-indicator'));
    expect(indicators.length).toBe(3);
    expect(indicators[0].classList).toContain('confirmed');
    expect(indicators[0].textContent?.trim()).toBe('Confirmed');
    expect(indicators[1].classList).toContain('pending');
    expect(indicators[1].textContent?.trim()).toBe('Pending');
    expect(indicators[2].classList).toContain('failed');
    expect(indicators[2].textContent?.trim()).toBe('Failed');
    expect(indicators[0].querySelector('.status-dot')).not.toBeNull();

    fixture.destroy();
  });

  it('moves endpoint chip, architecture subtitle, and pipeline log into the System activity tab', async () => {
    const fixture = TestBed.createComponent(OrdersComponent);
    const comp = fixture.componentInstance;
    await comp.ngOnInit();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.pipeline-card')).toBeNull();
    expect(el.textContent).not.toContain('POST /api/orders');

    comp.pageTab.set('system');
    fixture.detectChanges();

    const pipeline = el.querySelector('.pipeline-card');
    expect(pipeline).not.toBeNull();
    expect(pipeline?.textContent).toContain('POST /api/orders');
    expect(pipeline?.textContent).toContain('orders.exchange');
    expect(pipeline?.textContent).toContain('OutboxPublisherService');

    comp.activeTab.set('processed');
    fixture.detectChanges();
    expect(pipeline?.textContent).toContain('idempotency');

    comp.activeTab.set('notifications');
    fixture.detectChanges();
    expect(pipeline?.textContent).toContain('NotificationConsumer');

    fixture.destroy();
  });

  it('calculates estimated total across line items and prevents double submission', async () => {
    const pendingOrder$ = new Subject<Order>();
    apiSpy.createOrder.and.returnValue(pendingOrder$.asObservable());

    const fixture = TestBed.createComponent(OrdersComponent);
    const comp = fixture.componentInstance;
    await comp.ngOnInit();
    fixture.detectChanges();

    comp.customerName.set('Acme Robotics');
    comp.updateLineQuantity(0, 2); // 2 * 500 = 1000
    comp.addLine();
    comp.updateLineProduct(1, 2); // Servo Motor (1200)
    comp.updateLineQuantity(1, 1); // 1 * 1200 = 1200
    fixture.detectChanges();

    expect(comp.estimatedTotal()).toBe(2200);

    // Double click / double submit while in-flight
    void comp.submitOrder();
    void comp.submitOrder();

    expect(apiSpy.createOrder).toHaveBeenCalledTimes(1);

    pendingOrder$.next(ORDERS[1]);
    pendingOrder$.complete();
    await Promise.resolve();

    fixture.destroy();
  });
});
