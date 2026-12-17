import { Component, inject, signal } from '@angular/core';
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
      @if (auth.canManageCatalog()) {
        <button
          type="button"
          class="add-product-cta"
          (click)="state.openCreateProductModal()"
        >
          + Add Product
        </button>
      }

      <section class="category-card">
        <div class="card-head">
          <h2>Category Manager</h2>
          <span class="cat-count">{{ state.categories().length }}</span>
        </div>

        @if (auth.canManageCatalog()) {
          <form class="add-category-form" (ngSubmit)="onAddCategory()">
            <input
              type="text"
              [(ngModel)]="newCategoryName"
              name="categoryName"
              placeholder="Category Name"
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
      height: 44px;
      border-radius: 12px;
      border: none;
      background-color: var(--surface-dark);
      color: var(--text-inverse);
      font-size: 14px;
      font-weight: 600;
      cursor: pointer;
      transition: background-color 0.15s ease, transform 0.1s ease;
    }

    .add-product-cta:hover {
      background-color: #2E2E32;
    }

    .add-product-cta:active {
      transform: scale(0.99);
    }

    .category-card {
      background-color: var(--surface-white);
      border: 1px solid var(--border-card);
      border-radius: var(--card-radius);
      padding: 20px;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }

    .card-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
    }

    .card-head h2 {
      margin: 0;
      font-size: 15.5px;
      font-weight: 700;
    }

    .cat-count {
      font-size: 12px;
      font-weight: 600;
      padding: 2px 8px;
      border-radius: 9999px;
      background-color: #F4F4F5;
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
      height: 38px;
      padding: 0 12px;
      border-radius: 10px;
      border: 1px solid var(--border-control);
      background-color: var(--bg-canvas);
      font-size: 13.5px;
      color: var(--text-primary);
      outline: none;
      transition: border-color 0.15s ease, background-color 0.15s ease;
    }

    .add-category-form input:focus {
      border-color: var(--surface-dark);
      background-color: var(--surface-white);
    }

    .add-cat-btn {
      width: 38px;
      height: 38px;
      border-radius: 10px;
      border: none;
      background-color: var(--surface-dark);
      color: var(--text-inverse);
      font-size: 18px;
      font-weight: 600;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      transition: background-color 0.15s ease;
    }

    .add-cat-btn:hover:not(:disabled) {
      background-color: #2E2E32;
    }

    .add-cat-btn:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }

    .category-list {
      list-style: none;
      margin: 0;
      padding: 0;
      max-height: 290px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .category-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 8px 10px;
      border-radius: 8px;
      font-size: 13.5px;
      transition: background-color 0.12s ease;
    }

    .category-item:hover {
      background-color: #F6F6F6;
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
      border-radius: 6px;
      border: none;
      background: transparent;
      color: #A1A1AA;
      font-size: 16px;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      transition: color 0.12s ease, background-color 0.12s ease;
    }

    .category-item:hover .cat-del-btn,
    .cat-del-btn:hover {
      color: #DC2626;
    }

    .cat-del-btn:hover {
      background-color: #FEE2E2;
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
