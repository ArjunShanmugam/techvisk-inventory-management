import { CurrencyPipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { Category, Product } from '../../core/models/inventory.models';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { InventoryStateService } from '../../core/services/inventory-state.service';
import { CategorySidebarComponent } from '../dashboard/category-sidebar/category-sidebar.component';

interface CategoryGroup {
  category: Category;
  products: Product[];
  totalUnits: number;
}

@Component({
  selector: 'app-categories-view',
  standalone: true,
  imports: [CurrencyPipe, CategorySidebarComponent],
  template: `
    <div class="categories-layout">
      <div class="left-column">
        <!-- Category Filter Strip -->
        <section class="filter-card">
          <div class="filter-head">
            <div>
              <h2>Products by Category</h2>
              <span class="sub-text">
                Inspect product details, pricing, and stock levels grouped by category
              </span>
            </div>
            <button type="button" class="refresh-btn" (click)="loadAllProducts()">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M21 12a9 9 0 1 1-2.64-6.36" />
                <polyline points="21 3 21 9 15 9" />
              </svg>
              <span>Refresh</span>
            </button>
          </div>

          <div class="category-pills">
            <button
              type="button"
              class="pill"
              [class.active]="selectedCategoryId() === null"
              (click)="selectCategory(null)"
            >
              <span>All Categories</span>
              <span class="pill-count">{{ filteredProducts().length }}</span>
            </button>

            @for (cat of state.categories(); track cat.id) {
              <button
                type="button"
                class="pill"
                [class.active]="selectedCategoryId() === cat.id"
                (click)="selectCategory(cat.id)"
              >
                <span>{{ cat.name }}</span>
                <span class="pill-count">{{ countForCategory(cat.id) }}</span>
              </button>
            }
          </div>
        </section>

        <!-- Category-wise Product Detail Cards -->
        @if (loading()) {
          <div class="empty-card">Loading category-wise products...</div>
        } @else if (visibleGroups().length === 0) {
          <div class="empty-card">
            No categories found. Create a category on the right to organize products.
          </div>
        } @else {
          @for (group of visibleGroups(); track group.category.id) {
            <section class="group-card">
              <div class="group-head">
                <div class="group-title-row">
                  <h3>{{ group.category.name }}</h3>
                  <span class="group-badge">
                    {{ group.products.length }}
                    {{ group.products.length === 1 ? 'item' : 'items' }}
                  </span>
                </div>
                <span class="group-units">
                  Total in stock: <strong>{{ group.totalUnits }}</strong> units
                </span>
              </div>

              @if (group.products.length === 0) {
                <div class="group-empty">
                  No products in this category{{ state.searchQuery() ? ' matching your search' : '' }}.
                </div>
              } @else {
                <div class="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Item Name</th>
                        <th>SKU</th>
                        <th>Stock</th>
                        <th class="col-price">Unit Price</th>
                        <th class="col-actions">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      @for (product of group.products; track product.id) {
                        <tr class="data-row">
                          <td class="item-name">{{ product.name }}</td>
                          <td class="item-sku">{{ product.sku }}</td>
                          <td>
                            <div class="stock-stepper">
                              <button
                                type="button"
                                class="stepper-btn stepper-minus"
                                title="Deduct 1"
                                (click)="adjustStock(product, -1)"
                              >
                                &minus;
                              </button>
                              <span
                                class="stepper-count"
                                [class.low-stock]="product.currentStock <= 5"
                              >
                                {{ product.currentStock }}
                              </span>
                              <button
                                type="button"
                                class="stepper-btn stepper-plus"
                                title="Add 1"
                                (click)="adjustStock(product, 1)"
                              >
                                +
                              </button>
                            </div>
                          </td>
                          <td class="price-cell col-price">
                            {{ product.unitPrice | currency: 'INR' : 'symbol' : '1.2-2' }}
                          </td>
                          <td class="col-actions">
                            @if (auth.canManageCatalog()) {
                              <button
                                type="button"
                                class="action-link edit-link"
                                (click)="state.openEditProductModal(product)"
                              >
                                Edit
                              </button>
                            }
                          </td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
              }
            </section>
          }
        }
      </div>

      <div class="right-column">
        <app-category-sidebar />
      </div>
    </div>
  `,
  styles: `
    .categories-layout {
      display: grid;
      grid-template-columns: minmax(0, 72%) minmax(260px, 28%);
      gap: var(--grid-gap);
      align-items: start;
    }

    .left-column {
      display: flex;
      flex-direction: column;
      gap: var(--grid-gap);
    }

    .right-column {
      display: flex;
      flex-direction: column;
      gap: var(--grid-gap);
    }

    .filter-card,
    .group-card,
    .empty-card {
      background-color: var(--surface-white);
      border: 1px solid var(--border-card);
      border-radius: var(--card-radius);
      padding: 20px 24px;
    }

    .filter-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 14px;
    }

    .filter-head h2 {
      margin: 0;
      font-size: 17px;
      font-weight: 700;
    }

    .sub-text {
      font-size: 12.5px;
      color: var(--text-secondary);
    }

    .refresh-btn {
      height: 34px;
      padding: 0 12px;
      border-radius: 10px;
      border: 1px solid var(--border-control);
      background: var(--surface-white);
      color: var(--text-primary);
      font-size: 13px;
      font-weight: 600;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      cursor: pointer;
      transition: background-color 0.12s ease;
    }

    .refresh-btn svg {
      width: 14px;
      height: 14px;
      color: var(--text-secondary);
    }

    .refresh-btn:hover {
      background-color: #F4F4F5;
    }

    .category-pills {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }

    .pill {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 7px 13px;
      border-radius: 9999px;
      border: 1px solid var(--border-control);
      background-color: var(--surface-white);
      color: var(--text-primary);
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      transition: background-color 0.15s ease, color 0.15s ease, border-color 0.15s ease;
    }

    .pill:hover:not(.active) {
      background-color: #F4F4F5;
    }

    .pill.active {
      background-color: var(--surface-dark);
      color: var(--text-inverse);
      border-color: var(--surface-dark);
    }

    .pill-count {
      padding: 1px 7px;
      border-radius: 9999px;
      font-size: 11.5px;
      font-variant-numeric: tabular-nums;
      background-color: #F4F4F5;
      color: var(--text-secondary);
    }

    .pill.active .pill-count {
      background-color: #FFFFFF;
      color: var(--surface-dark);
    }

    .group-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 10px;
      padding-bottom: 12px;
      border-bottom: 1px solid var(--divider);
      margin-bottom: 6px;
    }

    .group-title-row {
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .group-head h3 {
      margin: 0;
      font-size: 16px;
      font-weight: 700;
    }

    .group-badge {
      padding: 2px 9px;
      border-radius: 9999px;
      background-color: #F4F4F5;
      color: var(--text-secondary);
      font-size: 12px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }

    .group-units {
      font-size: 13px;
      color: var(--text-secondary);
      font-variant-numeric: tabular-nums;
    }

    .group-empty,
    .empty-card {
      text-align: center;
      color: var(--text-secondary);
      font-size: 14px;
      padding: 28px 16px;
    }

    .table-wrap {
      overflow-x: auto;
    }

    table {
      width: 100%;
      border-collapse: collapse;
    }

    th {
      text-align: left;
      font-size: 11.5px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--text-secondary);
      padding: 10px 8px;
      border-bottom: 1px solid var(--divider);
    }

    td {
      padding: 12px 8px;
      border-bottom: 1px solid var(--divider);
      font-size: 14px;
      vertical-align: middle;
    }

    tbody tr.data-row {
      transition: background 120ms ease;
    }

    tbody tr.data-row:hover {
      background-color: var(--row-hover);
    }

    tbody tr:last-child td {
      border-bottom: none;
    }

    .item-name {
      font-weight: 600;
    }

    .item-sku {
      font-size: 12px;
      color: #71717A;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-variant-numeric: tabular-nums;
    }

    .stock-stepper {
      display: inline-flex;
      align-items: center;
      height: 30px;
      border: 1px solid var(--border-control);
      border-radius: 8px;
      background: var(--surface-white);
      overflow: hidden;
    }

    .stepper-btn {
      width: 28px;
      height: 100%;
      border: none;
      background: transparent;
      color: var(--text-primary);
      font-size: 15px;
      font-weight: 600;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: background-color 0.12s ease;
    }

    .stepper-btn:hover {
      background-color: #F4F4F5;
    }

    .stepper-minus {
      border-right: 1px solid var(--border-control);
    }

    .stepper-plus {
      border-left: 1px solid var(--border-control);
    }

    .stepper-count {
      width: 38px;
      text-align: center;
      font-size: 13.5px;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
    }

    .stepper-count.low-stock {
      color: var(--surface-orange);
    }

    .col-price {
      text-align: right;
      padding-right: 32px;
    }

    .price-cell {
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }

    .col-actions {
      text-align: right;
    }

    .action-link {
      border: none;
      background: transparent;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      padding: 4px 8px;
      border-radius: 6px;
      transition: color 0.12s ease, background-color 0.12s ease;
    }

    .edit-link {
      color: #52525B;
    }

    .edit-link:hover {
      background-color: #F4F4F5;
      color: var(--text-primary);
    }

    @media (max-width: 1024px) {
      .categories-layout {
        grid-template-columns: 1fr;
      }
    }
  `,
})
export class CategoriesViewComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly route = inject(ActivatedRoute);
  readonly auth = inject(AuthService);
  readonly state = inject(InventoryStateService);

  readonly loading = signal<boolean>(false);
  readonly allProducts = signal<Product[]>([]);
  readonly selectedCategoryId = signal<number | null>(null);

  readonly filteredProducts = computed(() => {
    const q = this.state.searchQuery().trim().toLowerCase();
    const list = this.allProducts();
    if (!q) {
      return list;
    }
    return list.filter(
      (p) =>
        p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q),
    );
  });

  readonly visibleGroups = computed<CategoryGroup[]>(() => {
    const selectedId = this.selectedCategoryId();
    const categories = this.state.categories();
    const products = this.filteredProducts();

    const targetCategories =
      selectedId === null
        ? categories
        : categories.filter((c) => c.id === selectedId);

    return targetCategories.map((category) => {
      const catProducts = products.filter((p) => p.categoryId === category.id);
      const totalUnits = catProducts.reduce(
        (sum, p) => sum + p.currentStock,
        0,
      );
      return { category, products: catProducts, totalUnits };
    });
  });

  ngOnInit(): void {
    this.route.queryParamMap.subscribe((params) => {
      const raw = params.get('categoryId');
      const parsed = raw ? Number(raw) : NaN;
      this.selectedCategoryId.set(
        Number.isInteger(parsed) && parsed > 0 ? parsed : null,
      );
    });
    void this.loadAllProducts();
  }

  async loadAllProducts(): Promise<void> {
    this.loading.set(true);
    try {
      await this.state.refreshCategories();
      const res = await firstValueFrom(this.api.getProducts('', 100, 0));
      this.allProducts.set(res.items);
    } finally {
      this.loading.set(false);
    }
  }

  selectCategory(categoryId: number | null): void {
    this.selectedCategoryId.set(categoryId);
  }

  countForCategory(categoryId: number): number {
    return this.filteredProducts().filter((p) => p.categoryId === categoryId)
      .length;
  }

  async adjustStock(product: Product, delta: number): Promise<void> {
    const reason = delta > 0 ? 'RESTOCK' : 'ADJUSTMENT';
    const ok = await this.state.adjustStock({
      productId: product.id,
      delta,
      reason,
    });
    if (ok) {
      this.allProducts.update((items) =>
        items.map((item) =>
          item.id === product.id
            ? { ...item, currentStock: item.currentStock + delta }
            : item,
        ),
      );
    }
  }
}
