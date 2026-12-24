import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { EMPTY, of, throwError } from 'rxjs';
import { Category, Product } from '../../core/models/inventory.models';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { InventoryStateService } from '../../core/services/inventory-state.service';
import { RealtimeInventoryService } from '../../core/services/realtime-inventory.service';
import { CategoriesViewComponent } from './categories-view.component';

const CATEGORIES: Category[] = [
  { id: 1, name: 'Sensors', description: null, createdAt: '' },
  { id: 2, name: 'Empty Group', description: null, createdAt: '' },
];

const PRODUCTS: Product[] = [
  {
    id: 10,
    sku: 'SEN-001',
    name: 'Temp Sensor',
    categoryId: 1,
    categoryName: 'Sensors',
    unitPrice: 500,
    currentStock: 12,
    createdAt: '',
    updatedAt: '',
  },
  {
    id: 11,
    sku: 'SEN-002',
    name: 'Pressure Sensor',
    categoryId: 1,
    categoryName: 'Sensors',
    unitPrice: 900,
    currentStock: 8,
    createdAt: '',
    updatedAt: '',
  },
];

describe('CategoriesViewComponent', () => {
  let apiSpy: jasmine.SpyObj<ApiService>;
  let canManageSignal = signal(true);
  let canDeleteSignal = signal(true);

  beforeEach(async () => {
    canManageSignal = signal(true);
    canDeleteSignal = signal(true);

    apiSpy = jasmine.createSpyObj<ApiService>('ApiService', [
      'getCategories',
      'getProducts',
      'getDashboardSummary',
      'deleteCategory',
      'createCategory',
      'adjustStock',
    ]);
    apiSpy.getCategories.and.returnValue(of(CATEGORIES));
    apiSpy.getProducts.and.returnValue(
      of({ items: PRODUCTS, total: PRODUCTS.length }),
    );
    apiSpy.getDashboardSummary.and.returnValue(
      of({ totalProducts: 2, totalCategories: 2, lowStockAlerts: 0 }),
    );
    apiSpy.deleteCategory.and.returnValue(of({ deleted: true, id: 2 }));

    const authStub: Partial<AuthService> = {
      canManageCatalog: canManageSignal.asReadonly(),
      canDeleteCatalog: canDeleteSignal.asReadonly(),
    };

    const realtimeStub: Partial<RealtimeInventoryService> = {
      status: signal<'live' | 'offline'>('offline'),
      updates$: EMPTY,
      connect: jasmine.createSpy('connect'),
    };

    await TestBed.configureTestingModule({
      imports: [CategoriesViewComponent],
      providers: [
        provideRouter([]),
        { provide: ApiService, useValue: apiSpy },
        { provide: AuthService, useValue: authStub },
        { provide: RealtimeInventoryService, useValue: realtimeStub },
      ],
    }).compileComponents();
  });

  it('renders one table with colgroup, accurate group counts, and empty categories', async () => {
    const fixture = TestBed.createComponent(CategoriesViewComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelectorAll('table').length).toBe(1);
    expect(el.querySelectorAll('table colgroup col').length).toBe(5);

    const groupRows = Array.from(el.querySelectorAll('tr.group-row'));
    expect(groupRows.length).toBe(2);
    expect(groupRows[0].textContent).toContain('Sensors');
    expect(groupRows[0].textContent).toContain('2 items');
    expect(groupRows[0].textContent).toContain('20 units in stock');

    expect(groupRows[1].textContent).toContain('Empty Group');
    expect(groupRows[1].textContent).toContain('0 items');
    expect(groupRows[1].textContent).toContain('0 units in stock');
  });

  it('enforces role visibility for Add product, Add category, Edit, stock +/-, and Delete category', async () => {
    const fixture = TestBed.createComponent(CategoriesViewComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    // Admin: all actions visible
    expect(el.querySelector('.btn-primary')?.textContent?.trim()).toBe('Add product');
    expect(el.querySelector('.add-category-form')).not.toBeNull();
    expect(el.querySelectorAll('.overflow-btn').length).toBe(2);
    expect(el.querySelectorAll('.action-link').length).toBe(2);
    expect(el.querySelectorAll('.stepper-minus').length).toBe(2);

    // Manager: Add product, Add category, Edit, steppers visible; no Delete overflow
    canDeleteSignal.set(false);
    fixture.detectChanges();
    expect(el.querySelector('.add-category-form')).not.toBeNull();
    expect(el.querySelectorAll('.overflow-btn').length).toBe(0);
    expect(el.querySelectorAll('.action-link').length).toBe(2);
    expect(el.querySelectorAll('.stepper-minus').length).toBe(2);

    // Employee: only stock +/- steppers visible
    canManageSignal.set(false);
    fixture.detectChanges();
    expect(el.querySelector('.btn-primary')).toBeNull();
    expect(el.querySelector('.add-category-form')).toBeNull();
    expect(el.querySelectorAll('.overflow-btn').length).toBe(0);
    expect(el.querySelectorAll('.action-link').length).toBe(0);
    expect(el.querySelectorAll('.stepper-minus').length).toBe(2);
  });

  it('shows Close only when deleting a non-empty category, and confirms + deletes an empty category', async () => {
    const fixture = TestBed.createComponent(CategoriesViewComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    // Non-empty category (Sensors, 2 products) -> Close only, no Delete button
    const overflowBtns = el.querySelectorAll<HTMLButtonElement>('.overflow-btn');
    overflowBtns[0].click();
    fixture.detectChanges();

    el.querySelector<HTMLButtonElement>('.overflow-item.danger')!.click();
    fixture.detectChanges();

    let dialog = el.querySelector('.confirm-dialog[role="alertdialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog?.textContent).toContain(
      'This category has 2 products. Move them to another category before deleting.',
    );
    expect(dialog?.querySelector('.confirm-delete')).toBeNull();
    expect(dialog?.querySelector('.confirm-cancel')?.textContent?.trim()).toBe('Close');

    dialog?.querySelector<HTMLButtonElement>('.confirm-cancel')!.click();
    fixture.detectChanges();

    // Empty category (Empty Group, 0 products) -> normal confirmation + deleteCategory(2)
    overflowBtns[1].click();
    fixture.detectChanges();
    el.querySelector<HTMLButtonElement>('.overflow-item.danger')!.click();
    fixture.detectChanges();

    dialog = el.querySelector('.confirm-dialog[role="alertdialog"]');
    expect(dialog).not.toBeNull();
    const confirmBtn = dialog?.querySelector<HTMLButtonElement>('.confirm-delete');
    expect(confirmBtn).not.toBeNull();
    confirmBtn!.click();
    await fixture.whenStable();

    expect(apiSpy.deleteCategory).toHaveBeenCalledWith(2);
  });

  it('shows an error card and hides category counts when product loading fails', async () => {
    apiSpy.getProducts.and.returnValue(
      throwError(() => new Error('Network error')),
    );

    const fixture = TestBed.createComponent(CategoriesViewComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.error-card[role="alert"]')).not.toBeNull();
    expect(el.querySelector('table')).toBeNull();
  });
});
