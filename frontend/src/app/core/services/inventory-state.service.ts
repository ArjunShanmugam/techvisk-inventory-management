import { Injectable, OnDestroy, computed, inject, signal } from '@angular/core';
import { Subscription, firstValueFrom } from 'rxjs';
import {
  AdjustStockPayload,
  Category,
  CreateProductPayload,
  DashboardSummary,
  Product,
  UpdateProductPayload,
} from '../models/inventory.models';
import { ApiService } from './api.service';
import { ErrorBannerService } from './error-banner.service';
import {
  RealtimeInventoryService,
  RealtimeInventoryUpdate,
} from './realtime-inventory.service';

@Injectable({ providedIn: 'root' })
export class InventoryStateService implements OnDestroy {
  private readonly api = inject(ApiService);
  private readonly errorBanner = inject(ErrorBannerService);
  private readonly realtime = inject(RealtimeInventoryService);
  private readonly realtimeSub: Subscription;

  constructor() {
    this.realtimeSub = this.realtime.updates$.subscribe((event) => {
      this.applyRealtimeUpdate(event);
    });
  }

  ngOnDestroy(): void {
    this.realtimeSub.unsubscribe();
  }

  readonly summary = signal<DashboardSummary>({
    totalProducts: 0,
    totalCategories: 0,
    lowStockAlerts: 0,
  });
  readonly categories = signal<Category[]>([]);
  readonly products = signal<Product[]>([]);
  readonly totalProductsCount = signal<number>(0);

  readonly searchQuery = signal<string>('');
  readonly pageSize = signal<number>(20);
  readonly currentOffset = signal<number>(0);

  readonly stockFilter = signal<'all' | 'low' | 'out'>('all');
  readonly categoryFilterId = signal<number | null>(null);

  readonly filteredProducts = computed(() => {
    const sf = this.stockFilter();
    const catId = this.categoryFilterId();
    return this.products().filter((p) => {
      if (catId !== null && p.categoryId !== catId) return false;
      if (sf === 'low' && p.currentStock > 5) return false;
      if (sf === 'out' && p.currentStock !== 0) return false;
      return true;
    });
  });

  readonly catalogValue = computed(() =>
    this.products().reduce(
      (sum, p) => sum + Number(p.unitPrice) * Number(p.currentStock),
      0,
    ),
  );

  readonly outOfStockCount = computed(
    () => this.products().filter((p) => p.currentStock === 0).length,
  );

  readonly loadingProducts = signal<boolean>(false);
  readonly productsLoadError = signal<string | null>(null);
  readonly recentlyUpdatedProductIds = signal<Set<number>>(new Set());
  readonly productModalOpen = signal<boolean>(false);
  readonly editingProduct = signal<Product | null>(null);
  private readonly flashTimers = new Map<number, ReturnType<typeof setTimeout>>();

  async loadDashboardData(): Promise<void> {
    this.realtime.connect();
    await Promise.all([
      this.refreshSummary(),
      this.refreshCategories(),
      this.refreshProducts(),
    ]);
  }

  private applyRealtimeUpdate(event: RealtimeInventoryUpdate): void {
    const productId = Number(event.productId);
    if (Number.isNaN(productId)) {
      return;
    }

    if (event.type === 'PRODUCT_CREATED' || event.type === 'PRODUCT_DELETED') {
      void Promise.all([this.refreshProducts(), this.refreshSummary()]);
      return;
    }

    const nextStock =
      event.currentStock !== undefined ? Number(event.currentStock) : NaN;
    if (!Number.isNaN(nextStock)) {
      let patched = false;
      this.products.update((items) =>
        items.map((item) => {
          if (Number(item.id) !== productId) {
            return item;
          }
          patched = true;
          return {
            ...item,
            ...(event.name !== undefined ? { name: event.name } : {}),
            currentStock: nextStock,
            updatedAt: event.updatedAt ?? item.updatedAt,
          };
        }),
      );
      if (patched || event.type === 'STOCK_ADJUSTED') {
        this.markProductLiveUpdated(productId);
        void this.refreshSummary();
      }
    }
  }

  private markProductLiveUpdated(productId: number): void {
    const existingTimer = this.flashTimers.get(productId);
    if (existingTimer) {
      clearTimeout(existingTimer);
    }
    this.recentlyUpdatedProductIds.update((prev) => {
      const next = new Set(prev);
      next.add(productId);
      return next;
    });
    const timer = setTimeout(() => {
      this.flashTimers.delete(productId);
      this.recentlyUpdatedProductIds.update((prev) => {
        if (!prev.has(productId)) return prev;
        const next = new Set(prev);
        next.delete(productId);
        return next;
      });
    }, 900);
    this.flashTimers.set(productId, timer);
  }

  async refreshSummary(): Promise<void> {
    try {
      const data = await firstValueFrom(this.api.getDashboardSummary());
      this.summary.set(data);
    } catch {
      // HTTP error banner handled by httpErrorInterceptor
    }
  }

  async refreshCategories(): Promise<void> {
    try {
      const list = await firstValueFrom(this.api.getCategories());
      this.categories.set(list);
    } catch {
      // HTTP error banner handled by httpErrorInterceptor
    }
  }

  async refreshProducts(): Promise<void> {
    this.loadingProducts.set(true);
    this.productsLoadError.set(null);
    const maxLimit = 100;
    try {
      const firstPage = await firstValueFrom(
        this.api.getProducts(this.searchQuery(), maxLimit, 0),
      );
      const total = firstPage.total;
      const allItems: Product[] = [...firstPage.items];

      let offset = firstPage.items.length;
      while (allItems.length < total && offset > 0) {
        const nextPage = await firstValueFrom(
          this.api.getProducts(this.searchQuery(), maxLimit, offset),
        );
        if (nextPage.items.length === 0) {
          break;
        }
        allItems.push(...nextPage.items);
        offset += nextPage.items.length;
      }

      if (allItems.length < total) {
        const msg = `Incomplete product load (${allItems.length} of ${total}). Refresh to retry.`;
        this.productsLoadError.set(msg);
        this.errorBanner.show(msg);
        this.products.set([]);
        this.totalProductsCount.set(0);
        return;
      }

      this.products.set(allItems);
      this.totalProductsCount.set(total);
    } catch {
      const msg = 'Failed to load products. Refresh to retry.';
      this.productsLoadError.set(msg);
      this.errorBanner.show(msg);
    } finally {
      this.loadingProducts.set(false);
    }
  }

  async setSearch(query: string): Promise<void> {
    this.searchQuery.set(query);
    this.currentOffset.set(0);
    await this.refreshProducts();
  }

  setPageSize(size: number): void {
    this.pageSize.set(size);
    this.currentOffset.set(0);
  }

  setStockFilter(filter: 'all' | 'low' | 'out'): void {
    this.stockFilter.set(filter);
    this.currentOffset.set(0);
  }

  setCategoryFilter(categoryId: number | null): void {
    this.categoryFilterId.set(categoryId);
    this.currentOffset.set(0);
  }

  async clearAllFilters(): Promise<void> {
    this.stockFilter.set('all');
    this.categoryFilterId.set(null);
    this.currentOffset.set(0);
    if (this.searchQuery()) {
      await this.setSearch('');
    }
  }

  goToPage(nextOffset: number): void {
    if (nextOffset < 0) {
      return;
    }
    this.currentOffset.set(nextOffset);
  }

  async createCategory(name: string): Promise<boolean> {
    this.errorBanner.clear();
    try {
      await firstValueFrom(this.api.createCategory(name));
      await Promise.all([this.refreshCategories(), this.refreshSummary()]);
      return true;
    } catch {
      return false;
    }
  }

  async deleteCategory(id: number): Promise<boolean> {
    this.errorBanner.clear();
    try {
      await firstValueFrom(this.api.deleteCategory(id));
      await Promise.all([this.refreshCategories(), this.refreshSummary()]);
      return true;
    } catch {
      return false;
    }
  }

  openCreateProductModal(): void {
    this.errorBanner.clear();
    this.editingProduct.set(null);
    this.productModalOpen.set(true);
  }

  openEditProductModal(product: Product): void {
    this.errorBanner.clear();
    this.editingProduct.set(product);
    this.productModalOpen.set(true);
  }

  closeProductModal(): void {
    this.productModalOpen.set(false);
    this.editingProduct.set(null);
  }

  async createProduct(payload: CreateProductPayload): Promise<boolean> {
    this.errorBanner.clear();
    try {
      await firstValueFrom(this.api.createProduct(payload));
      this.closeProductModal();
      this.currentOffset.set(0);
      await Promise.all([this.refreshProducts(), this.refreshSummary()]);
      return true;
    } catch {
      return false;
    }
  }

  async updateProduct(
    id: number,
    payload: UpdateProductPayload,
  ): Promise<boolean> {
    this.errorBanner.clear();
    try {
      await firstValueFrom(this.api.updateProduct(id, payload));
      this.closeProductModal();
      await Promise.all([this.refreshProducts(), this.refreshSummary()]);
      return true;
    } catch {
      return false;
    }
  }

  async deleteProduct(id: number): Promise<boolean> {
    this.errorBanner.clear();
    try {
      await firstValueFrom(this.api.deleteProduct(id));
      await Promise.all([this.refreshProducts(), this.refreshSummary()]);
      return true;
    } catch {
      return false;
    }
  }

  async adjustStock(payload: AdjustStockPayload): Promise<boolean> {
    this.errorBanner.clear();
    try {
      const res = await firstValueFrom(this.api.adjustStock(payload));
      this.products.update((items) =>
        items.map((item) =>
          item.id === payload.productId
            ? {
                ...item,
                currentStock: res.product.currentStock,
                updatedAt: res.product.updatedAt,
              }
            : item,
        ),
      );
      await this.refreshSummary();
      return true;
    } catch {
      return false;
    }
  }
}
