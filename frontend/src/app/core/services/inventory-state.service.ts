import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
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

@Injectable({ providedIn: 'root' })
export class InventoryStateService {
  private readonly api = inject(ApiService);
  private readonly errorBanner = inject(ErrorBannerService);

  readonly summary = signal<DashboardSummary>({
    totalProducts: 0,
    totalCategories: 0,
    lowStockAlerts: 0,
  });
  readonly categories = signal<Category[]>([]);
  readonly products = signal<Product[]>([]);
  readonly totalProductsCount = signal<number>(0);

  readonly searchQuery = signal<string>('');
  readonly pageSize = 20;
  readonly currentOffset = signal<number>(0);

  readonly loadingProducts = signal<boolean>(false);
  readonly productModalOpen = signal<boolean>(false);
  readonly editingProduct = signal<Product | null>(null);

  async loadDashboardData(): Promise<void> {
    await Promise.all([
      this.refreshSummary(),
      this.refreshCategories(),
      this.refreshProducts(),
    ]);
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
    try {
      const page = await firstValueFrom(
        this.api.getProducts(
          this.searchQuery(),
          this.pageSize,
          this.currentOffset(),
        ),
      );
      this.products.set(page.items);
      this.totalProductsCount.set(page.total);
    } catch {
      // HTTP error banner handled by httpErrorInterceptor
    } finally {
      this.loadingProducts.set(false);
    }
  }

  async setSearch(query: string): Promise<void> {
    this.searchQuery.set(query);
    this.currentOffset.set(0);
    await this.refreshProducts();
  }

  async goToPage(nextOffset: number): Promise<void> {
    if (nextOffset < 0 || nextOffset >= this.totalProductsCount()) {
      return;
    }
    this.currentOffset.set(nextOffset);
    await this.refreshProducts();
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
