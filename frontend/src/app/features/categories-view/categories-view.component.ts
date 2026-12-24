import {
  Component,
  HostListener,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { Category, Product } from '../../core/models/inventory.models';
import { AuthService } from '../../core/services/auth.service';
import { InventoryStateService } from '../../core/services/inventory-state.service';
import { InrCurrencyPipe } from '../../shared/pipes/inr-currency.pipe';

interface CategoryGroup {
  category: Category;
  products: Product[];
  totalUnits: number;
}

interface DeleteCategoryConfirmation {
  category: Category;
  affectedCount: number;
}

@Component({
  selector: 'app-categories-view',
  standalone: true,
  imports: [FormsModule, InrCurrencyPipe],
  template: `
    <div class="categories-page">
      <div class="page-header">
        <div>
          <h1>Categories</h1>
          <p class="page-subtitle">
            Group products by category, inspect full stock totals, and manage catalog groups.
          </p>
        </div>

        <div class="page-actions">
          <button
            type="button"
            class="btn-secondary"
            (click)="loadAllProducts()"
            [disabled]="loading()"
          >
            Refresh
          </button>

          @if (auth.canManageCatalog()) {
            <button
              type="button"
              class="btn-primary"
              (click)="state.openCreateProductModal()"
            >
              Add product
            </button>
          }
        </div>
      </div>

      @if (loadError(); as err) {
        <div class="error-card" role="alert">
          <p>{{ err }}</p>
          <button type="button" class="btn-secondary" (click)="loadAllProducts()">
            Retry
          </button>
        </div>
      } @else {
        <section class="table-card">
          <div class="toolbar">
            <div class="category-pills">
              <button
                type="button"
                class="pill"
                [class.active]="selectedCategoryId() === null"
                (click)="selectCategory(null)"
              >
                <span>All categories</span>
                @if (!loading()) {
                  <span class="pill-count">{{ filteredProducts().length }}</span>
                }
              </button>

              @for (cat of state.categories(); track cat.id) {
                <button
                  type="button"
                  class="pill"
                  [class.active]="selectedCategoryId() === cat.id"
                  (click)="selectCategory(cat.id)"
                >
                  <span>{{ cat.name }}</span>
                  @if (!loading()) {
                    <span class="pill-count">{{ countForCategory(cat.id) }}</span>
                  }
                </button>
              }
            </div>

            @if (auth.canManageCatalog()) {
              <form class="add-category-form" (ngSubmit)="onAddCategory()">
                <input
                  type="text"
                  [(ngModel)]="newCategoryName"
                  name="categoryName"
                  placeholder="New category name"
                  aria-label="New category name"
                  maxlength="100"
                  required
                />
                <button
                  type="submit"
                  class="btn-primary"
                  [disabled]="submittingCategory() || !newCategoryName.trim()"
                >
                  Add category
                </button>
              </form>
            }
          </div>

          @if (loading()) {
            <div class="empty-state">Loading categories and products...</div>
          } @else if (visibleGroups().length === 0) {
            <div class="empty-state">
              No categories found. Add a category above to organize products.
            </div>
          } @else {
            <div class="table-wrap">
              <table>
                <colgroup>
                  <col class="col-w-item" />
                  <col class="col-w-sku" />
                  <col class="col-w-stock" />
                  <col class="col-w-price" />
                  <col class="col-w-actions" />
                </colgroup>
                <thead>
                  <tr>
                    <th>Item</th>
                    <th>SKU</th>
                    <th>Stock on hand</th>
                    <th class="col-price">Unit price</th>
                    <th class="col-actions">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  @for (group of visibleGroups(); track group.category.id) {
                    <tr class="group-row">
                      <td colspan="4">
                        <div class="group-row-meta">
                          <span class="group-name">{{ group.category.name }}</span>
                          <span class="group-badge">
                            {{ group.products.length }}
                            {{ group.products.length === 1 ? 'item' : 'items' }}
                          </span>
                          <span class="group-units">
                            {{ group.totalUnits }}
                            {{ group.totalUnits === 1 ? 'unit' : 'units' }} in stock
                          </span>
                        </div>
                      </td>
                      <td class="col-actions">
                        @if (auth.canDeleteCatalog()) {
                          <div
                            class="overflow-wrap"
                            (click)="$event.stopPropagation()"
                          >
                            <button
                              type="button"
                              class="overflow-btn"
                              [attr.aria-label]="'Actions for category ' + group.category.name"
                              [attr.aria-expanded]="overflowCategoryId() === group.category.id"
                              aria-haspopup="menu"
                              (click)="toggleCategoryOverflow(group.category.id, $event)"
                            >
                              <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                                <circle cx="5" cy="12" r="1.75" />
                                <circle cx="12" cy="12" r="1.75" />
                                <circle cx="19" cy="12" r="1.75" />
                              </svg>
                            </button>

                            @if (overflowCategoryId() === group.category.id) {
                              <div class="overflow-menu" role="menu">
                                <button
                                  type="button"
                                  class="overflow-item danger"
                                  role="menuitem"
                                  (click)="requestDeleteCategory(group.category)"
                                >
                                  Delete
                                </button>
                              </div>
                            }
                          </div>
                        }
                      </td>
                    </tr>

                    @if (group.products.length === 0) {
                      <tr class="group-empty-row">
                        <td colspan="5" class="group-empty-cell">
                          No products in this category{{ state.searchQuery() ? ' matching your search' : '' }}.
                        </td>
                      </tr>
                    } @else {
                      @for (product of group.products; track product.id) {
                        <tr class="data-row">
                          <td class="item-name">{{ product.name }}</td>
                          <td class="item-sku">{{ product.sku }}</td>
                          <td [class.live-flash]="state.recentlyUpdatedProductIds().has(product.id)">
                            <div class="stock-stepper">
                              <button
                                type="button"
                                class="stepper-btn stepper-minus"
                                [attr.aria-label]="'Deduct 1 from ' + product.name"
                                (click)="adjustStock(product, -1)"
                              >
                                &minus;
                              </button>
                              <span
                                class="stepper-count"
                                [class.low-stock]="product.currentStock > 0 && product.currentStock <= 5"
                                [class.out-stock]="product.currentStock === 0"
                              >
                                {{ product.currentStock }}
                              </span>
                              <button
                                type="button"
                                class="stepper-btn stepper-plus"
                                [attr.aria-label]="'Add 1 to ' + product.name"
                                (click)="adjustStock(product, 1)"
                              >
                                +
                              </button>
                            </div>
                          </td>
                          <td class="price-cell col-price">
                            {{ product.unitPrice | inrCurrency }}
                          </td>
                          <td class="col-actions">
                            @if (auth.canManageCatalog()) {
                              <button
                                type="button"
                                class="action-link"
                                (click)="state.openEditProductModal(product)"
                              >
                                Edit
                              </button>
                            }
                          </td>
                        </tr>
                      }
                    }
                  }
                </tbody>
              </table>
            </div>
          }
        </section>
      }
    </div>

    @if (confirmDeleteTarget(); as target) {
      <div class="confirm-backdrop" (click)="confirmDeleteTarget.set(null)">
        <div
          class="confirm-dialog"
          role="alertdialog"
          aria-modal="true"
          (click)="$event.stopPropagation()"
        >
          <h3>{{ target.affectedCount > 0 ? 'Cannot delete category' : 'Delete category?' }}</h3>
          <p>
            @if (target.affectedCount > 0) {
              This category has {{ target.affectedCount }}
              {{ target.affectedCount === 1 ? 'product' : 'products' }}. Move them to another category before deleting.
            } @else {
              <strong>{{ target.category.name }}</strong> has 0 products and will be permanently deleted.
            }
          </p>
          <div class="confirm-actions">
            @if (target.affectedCount > 0) {
              <button
                type="button"
                class="confirm-cancel"
                (click)="confirmDeleteTarget.set(null)"
              >
                Close
              </button>
            } @else {
              <button
                type="button"
                class="confirm-cancel"
                (click)="confirmDeleteTarget.set(null)"
              >
                Cancel
              </button>
              <button
                type="button"
                class="confirm-delete"
                (click)="executeDeleteCategory(target.category.id)"
              >
                Delete category
              </button>
            }
          </div>
        </div>
      </div>
    }
  `,
  styles: `
    .categories-page {
      display: flex;
      flex-direction: column;
      gap: var(--grid-gap);
    }

    .page-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 16px;
    }

    .page-header h1 {
      margin: 0;
    }

    .page-subtitle {
      margin: 4px 0 0;
      font-size: 14px;
      color: var(--text-secondary);
    }

    .page-actions {
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .btn-primary,
    .btn-secondary {
      height: 36px;
      padding: 0 14px;
      border-radius: var(--radius-control);
      font-size: 13.5px;
      font-weight: 500;
      cursor: pointer;
    }

    .btn-primary {
      border: none;
      background-color: var(--brand-text);
      color: var(--text-inverse);
      font-weight: 600;
    }

    .btn-primary:hover:not(:disabled) {
      background-color: var(--brand-hover);
    }

    .btn-primary:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }

    .btn-secondary {
      border: 1px solid var(--border-control);
      background-color: var(--surface);
      color: var(--ink);
    }

    .btn-secondary:hover:not(:disabled) {
      background-color: var(--surface-subtle);
    }

    .btn-secondary:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }

    .table-card,
    .error-card {
      background-color: var(--surface);
      border: 1px solid var(--line);
      border-radius: var(--radius-container);
    }

    .error-card {
      padding: 24px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      color: var(--danger);
      background-color: var(--status-danger-bg);
      border-color: var(--status-danger-border);
    }

    .error-card p {
      margin: 0;
      font-weight: 500;
    }

    .toolbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 12px;
      padding: 16px 20px;
      border-bottom: 1px solid var(--line);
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
      height: 32px;
      padding: 0 12px;
      border-radius: var(--radius-control);
      border: 1px solid var(--border-control);
      background-color: var(--surface);
      color: var(--ink);
      font-size: 13px;
      font-weight: 500;
      cursor: pointer;
    }

    .pill:hover:not(.active) {
      background-color: var(--surface-subtle);
    }

    .pill.active {
      background-color: var(--ink);
      color: var(--text-inverse);
      border-color: var(--ink);
    }

    .pill-count {
      padding: 1px 6px;
      border-radius: var(--radius-badge);
      font-family: var(--font-mono);
      font-size: 11.5px;
      font-variant-numeric: tabular-nums;
      background-color: var(--surface-subtle);
      color: var(--muted);
    }

    .pill.active .pill-count {
      background-color: rgba(255, 255, 255, 0.2);
      color: var(--text-inverse);
    }

    .add-category-form {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .add-category-form input {
      height: 36px;
      width: 210px;
      padding: 0 12px;
      border-radius: var(--radius-control);
      border: 1px solid var(--border-control);
      background-color: var(--canvas);
      color: var(--ink);
      font-size: 13.5px;
    }

    .table-wrap {
      overflow-x: auto;
    }

    table {
      width: 100%;
      border-collapse: collapse;
      table-layout: fixed;
    }

    .col-w-item { width: 34%; }
    .col-w-sku { width: 20%; }
    .col-w-stock { width: 20%; }
    .col-w-price { width: 16%; }
    .col-w-actions { width: 10%; }

    th {
      padding: 10px 16px;
      background-color: var(--surface-subtle);
      border-bottom: 1px solid var(--line);
      text-align: left;
      font-size: 14px;
      font-weight: 600;
      color: var(--muted);
      white-space: nowrap;
    }

    td {
      padding: 10px 16px;
      border-bottom: 1px solid var(--line);
      font-size: 16px;
      vertical-align: middle;
    }

    tr.group-row td {
      background-color: var(--canvas);
      padding: 10px 16px;
    }

    .group-row-meta {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 10px;
    }

    .group-name {
      font-size: 14px;
      font-weight: 600;
      color: var(--ink);
    }

    .group-badge {
      padding: 1px 7px;
      border-radius: var(--radius-badge);
      background-color: var(--surface);
      border: 1px solid var(--line);
      font-family: var(--font-mono);
      font-size: 11.5px;
      color: var(--muted);
    }

    .group-units {
      font-size: 12.5px;
      color: var(--muted);
      font-variant-numeric: tabular-nums;
    }

    .group-empty-cell,
    .empty-state {
      padding: 24px 16px;
      text-align: center;
      font-size: 13.5px;
      color: var(--muted);
    }

    .item-name {
      font-weight: 500;
      color: var(--ink);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .item-sku {
      font-family: var(--font-mono);
      font-size: 14px;
      color: var(--muted);
    }

    .col-price {
      text-align: right;
    }

    .price-cell {
      font-family: var(--font-sans);
      font-size: 16px;
      font-weight: 500;
      font-variant-numeric: tabular-nums;
    }

    .col-actions {
      text-align: right;
    }

    .action-link {
      border: none;
      background: transparent;
      color: var(--muted);
      font-size: 13px;
      font-weight: 500;
      padding: 4px 8px;
      border-radius: var(--radius-badge);
      cursor: pointer;
    }

    .action-link:hover {
      background-color: var(--surface-subtle);
      color: var(--ink);
    }
  `,
})
export class CategoriesViewComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  readonly auth = inject(AuthService);
  readonly state = inject(InventoryStateService);

  readonly loading = signal<boolean>(false);
  readonly submittingCategory = signal<boolean>(false);
  readonly selectedCategoryId = signal<number | null>(null);
  readonly overflowCategoryId = signal<number | null>(null);
  readonly confirmDeleteTarget = signal<DeleteCategoryConfirmation | null>(null);
  private lastFocusedEl: HTMLElement | null = null;

  newCategoryName = '';

  readonly loadError = computed(() => this.state.productsLoadError());

  readonly filteredProducts = computed(() => {
    const q = this.state.searchQuery().trim().toLowerCase();
    const list = this.state.products();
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

  @HostListener('document:click')
  onDocumentClick(): void {
    if (this.overflowCategoryId() !== null) {
      this.overflowCategoryId.set(null);
    }
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    const hadOpen =
      this.overflowCategoryId() !== null ||
      this.confirmDeleteTarget() !== null;
    this.overflowCategoryId.set(null);
    this.confirmDeleteTarget.set(null);
    if (hadOpen) {
      this.lastFocusedEl?.focus();
      this.lastFocusedEl = null;
    }
  }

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
      await Promise.all([
        this.state.refreshCategories(),
        this.state.refreshProducts(),
      ]);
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

  toggleCategoryOverflow(categoryId: number, event: MouseEvent): void {
    event.stopPropagation();
    this.lastFocusedEl = event.currentTarget as HTMLElement | null;
    this.overflowCategoryId.update((id) =>
      id === categoryId ? null : categoryId,
    );
  }

  requestDeleteCategory(category: Category): void {
    this.overflowCategoryId.set(null);
    const affectedCount = this.state
      .products()
      .filter((p) => p.categoryId === category.id).length;
    this.confirmDeleteTarget.set({ category, affectedCount });
  }

  async executeDeleteCategory(categoryId: number): Promise<void> {
    this.confirmDeleteTarget.set(null);
    await this.state.deleteCategory(categoryId);
  }

  async onAddCategory(): Promise<void> {
    const trimmed = this.newCategoryName.trim();
    if (!trimmed || this.submittingCategory()) {
      return;
    }
    this.submittingCategory.set(true);
    try {
      const ok = await this.state.createCategory(trimmed);
      if (ok) {
        this.newCategoryName = '';
      }
    } finally {
      this.submittingCategory.set(false);
    }
  }

  async adjustStock(product: Product, delta: number): Promise<void> {
    const reason = delta > 0 ? 'RESTOCK' : 'ADJUSTMENT';
    await this.state.adjustStock({
      productId: product.id,
      delta,
      reason,
    });
  }
}
