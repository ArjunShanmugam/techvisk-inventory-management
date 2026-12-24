import { Component, Input, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { InventoryStateService } from '../../../core/services/inventory-state.service';

@Component({
  selector: 'app-category-sidebar',
  standalone: true,
  imports: [FormsModule],
  template: `
    <aside class="sidebar-stack">
      <!-- UI hiding is for UX only; NestJS @Roles() + RolesGuard enforces RBAC on the API. -->
      @if (!compact && auth.canManageCatalog()) {
        <button
          type="button"
          class="add-product-cta"
          (click)="state.openCreateProductModal()"
        >
          Add product
        </button>
      }

      <section class="category-card" [class.is-compact]="compact">
        <div class="card-head">
          <h2>Categories</h2>
          <span class="cat-count">{{ state.categories().length }}</span>
        </div>

        @if (auth.canManageCatalog()) {
          <form class="add-category-form" (ngSubmit)="onAddCategory()">
            <input
              type="text"
              [(ngModel)]="newCategoryName"
              name="categoryName"
              placeholder="New category name"
              maxlength="100"
              required
            />
            <button
              type="submit"
              class="add-cat-btn"
              [disabled]="submitting() || !newCategoryName.trim()"
              title="Add Category"
            >
              +
            </button>
          </form>
        }

        <ul class="category-list">
          @if (state.categories().length === 0) {
            <li class="empty-cat">No categories yet.</li>
          } @else {
            @for (cat of state.categories(); track cat.id) {
              <li class="category-item">
                <button
                  type="button"
                  class="cat-name-btn"
                  title="View products in {{ cat.name }}"
                  (click)="viewCategoryProducts(cat.id)"
                >
                  {{ cat.name }}
                </button>
                @if (auth.canDeleteCatalog()) {
                  <button
                    type="button"
                    class="cat-del-btn"
                    title="Delete category"
                    [attr.aria-label]="'Delete ' + cat.name"
                    (click)="onDeleteCategory(cat.id)"
                  >
                    &times;
                  </button>
                }
              </li>
            }
          }
        </ul>
      </section>
    </aside>
  `,
  styles: `
    .sidebar-stack {
      display: flex;
      flex-direction: column;
      gap: var(--grid-gap);
    }

    .add-product-cta {
      width: 100%;
      height: 40px;
      border-radius: var(--radius-control);
      border: none;
      background-color: var(--accent-brand);
      color: var(--text-inverse);
      font-size: 13.5px;
      font-weight: 600;
      cursor: pointer;
      transition: background-color 0.12s ease;
    }

    .add-product-cta:hover {
      background-color: var(--accent-brand-hover);
    }

    .category-card {
      background-color: var(--surface-white);
      border: 1px solid var(--border-card);
      border-radius: var(--radius-container);
      padding: 18px 20px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .category-card.is-compact {
      border: none;
      padding: 0;
    }

    .card-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
    }

    .card-head h2 {
      margin: 0;
      font-size: 15px;
      font-weight: 600;
    }

    .cat-count {
      font-family: var(--font-mono);
      font-size: 12px;
      font-weight: 600;
      padding: 2px 7px;
      border-radius: var(--radius-badge);
      background-color: var(--surface-subtle);
      color: var(--text-secondary);
      font-variant-numeric: tabular-nums;
    }

    .add-category-form {
      display: flex;
      gap: 8px;
    }

    .add-category-form input {
      flex: 1;
      min-width: 0;
      height: 40px;
      padding: 0 12px;
      border-radius: var(--radius-control);
      border: 1px solid var(--border-control);
      background-color: var(--bg-canvas);
      font-size: 14px;
      color: var(--text-primary);
      transition: border-color 0.12s ease, background-color 0.12s ease;
    }

    .add-category-form input:focus {
      outline: none;
      border-color: var(--surface-orange);
      background-color: var(--surface-white);
    }

    .add-cat-btn {
      width: 40px;
      height: 40px;
      border-radius: var(--radius-control);
      border: 1px solid var(--border-control);
      background-color: var(--surface-white);
      color: var(--text-primary);
      font-size: 17px;
      font-weight: 500;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      transition: background-color 0.12s ease, border-color 0.12s ease;
    }

    .add-cat-btn:hover:not(:disabled) {
      background-color: var(--surface-subtle);
      border-color: var(--text-muted);
    }

    .add-cat-btn:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }

    .category-list {
      list-style: none;
      margin: 0;
      padding: 0;
      max-height: 320px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .category-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 7px 9px;
      border-radius: var(--radius-control);
      font-size: 13.5px;
      transition: background-color 0.12s ease;
    }

    .category-item:hover {
      background-color: var(--surface-subtle);
    }

    .cat-name-btn {
      flex: 1;
      text-align: left;
      border: none;
      background: transparent;
      padding: 0;
      font-weight: 500;
      font-size: 13.5px;
      color: var(--text-primary);
      cursor: pointer;
    }

    .cat-name-btn:hover {
      color: var(--surface-orange);
    }

    .cat-del-btn {
      width: 24px;
      height: 24px;
      border-radius: var(--radius-badge);
      border: none;
      background: transparent;
      color: var(--text-muted);
      font-size: 16px;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      transition: color 0.12s ease, background-color 0.12s ease;
    }

    .category-item:hover .cat-del-btn,
    .cat-del-btn:hover {
      color: var(--status-danger);
    }

    .cat-del-btn:hover {
      background-color: var(--status-danger-bg);
    }

    .empty-cat {
      font-size: 13px;
      color: var(--text-secondary);
      padding: 12px 4px;
      text-align: center;
    }
  `,
})
export class CategorySidebarComponent {
  @Input() compact = false;

  readonly auth = inject(AuthService);
  readonly state = inject(InventoryStateService);
  private readonly router = inject(Router);
  readonly submitting = signal<boolean>(false);
  newCategoryName = '';

  viewCategoryProducts(categoryId: number): void {
    void this.router.navigate(['/categories'], {
      queryParams: { categoryId },
    });
  }

  async onAddCategory(): Promise<void> {
    const trimmed = this.newCategoryName.trim();
    if (!trimmed) {
      return;
    }
    this.submitting.set(true);
    try {
      const ok = await this.state.createCategory(trimmed);
      if (ok) {
        this.newCategoryName = '';
      }
    } finally {
      this.submitting.set(false);
    }
  }

  onDeleteCategory(id: number): void {
    void this.state.deleteCategory(id);
  }
}
