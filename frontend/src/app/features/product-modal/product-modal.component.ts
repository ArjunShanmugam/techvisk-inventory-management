import { Component, HostListener, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ErrorBannerService } from '../../core/services/error-banner.service';
import { InventoryStateService } from '../../core/services/inventory-state.service';

@Component({
  selector: 'app-product-modal',
  standalone: true,
  imports: [FormsModule],
  template: `
    @if (state.productModalOpen()) {
      <div class="modal-backdrop" (mousedown)="onBackdropMouseDown($event)">
        <div
          class="modal-card"
          role="dialog"
          aria-modal="true"
          (mousedown)="$event.stopPropagation()"
        >
          <div class="modal-head">
            <h2>{{ isEdit() ? 'Edit Product' : 'Add Product' }}</h2>
            <button
              type="button"
              class="close-icon"
              aria-label="Close"
              (click)="state.closeProductModal()"
            >
              &times;
            </button>
          </div>

          @if (errorBanner.message()) {
            <div class="modal-error" role="alert">
              <span>{{ errorBanner.message() }}</span>
              <button
                type="button"
                aria-label="Dismiss error"
                (click)="errorBanner.clear()"
              >
                &times;
              </button>
            </div>
          }

          <form class="modal-form" (ngSubmit)="onSubmit()">
            <label class="field">
              <span>SKU</span>
              <input
                type="text"
                [(ngModel)]="sku"
                name="sku"
                placeholder="e.g. GRO-RICE-5KG"
                maxlength="50"
                required
              />
            </label>

            <label class="field">
              <span>Product Name</span>
              <input
                type="text"
                [(ngModel)]="name"
                name="name"
                placeholder="e.g. Basmati Rice 5kg"
                maxlength="150"
                required
              />
            </label>

            <label class="field">
              <span>Category</span>
              @if (state.categories().length === 0) {
                <div class="empty-cat-notice">
                  No categories available. Create a category first before adding a product.
                </div>
              } @else {
                <select [(ngModel)]="categoryId" name="categoryId" required>
                  <option [ngValue]="null" disabled>Select a category</option>
                  @for (cat of state.categories(); track cat.id) {
                    <option [ngValue]="cat.id">{{ cat.name }}</option>
                  }
                </select>
              }
            </label>

            <div class="field-row">
              <label class="field">
                <span>Unit Price</span>
                <input
                  type="number"
                  [(ngModel)]="unitPrice"
                  name="unitPrice"
                  min="0"
                  step="0.01"
                  required
                />
              </label>

              @if (!isEdit()) {
                <label class="field">
                  <span>Initial Stock</span>
                  <input
                    type="number"
                    [(ngModel)]="initialStock"
                    name="initialStock"
                    min="0"
                    step="1"
                  />
                </label>
              }
            </div>

            <div class="modal-actions">
              <button
                type="button"
                class="btn-secondary"
                (click)="state.closeProductModal()"
              >
                Cancel
              </button>
              <button
                type="submit"
                class="btn-primary"
                [disabled]="saving() || !sku.trim() || !name.trim() || !categoryId"
              >
                {{ saving() ? 'Saving...' : isEdit() ? 'Save Changes' : 'Create Product' }}
              </button>
            </div>
          </form>
        </div>
      </div>
    }
  `,
  styles: `
    .modal-backdrop {
      position: fixed;
      inset: 0;
      background-color: rgba(17, 19, 24, 0.45);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 16px;
      z-index: 40;
    }

    .modal-card {
      width: 100%;
      max-width: 540px;
      background-color: var(--surface-white);
      border: 1px solid var(--border-card);
      border-radius: var(--radius-container);
      padding: 26px 28px;
      box-shadow: 0 20px 50px rgba(30, 30, 30, 0.18);
    }

    .modal-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 18px;
    }

    .modal-head h2 {
      margin: 0;
      font-size: 19px;
      font-weight: 600;
    }

    .close-icon {
      width: 30px;
      height: 30px;
      border-radius: var(--radius-control);
      border: none;
      background: var(--surface-subtle);
      color: var(--text-secondary);
      font-size: 18px;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .close-icon:hover {
      color: var(--text-primary);
    }

    .modal-error {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      background-color: var(--status-danger-bg);
      color: var(--status-danger);
      border: 1px solid var(--status-danger-border);
      border-radius: var(--radius-control);
      padding: 10px 12px;
      font-size: 13px;
      font-weight: 500;
      margin-bottom: 14px;
    }

    .modal-error button {
      border: none;
      background: transparent;
      color: var(--status-danger);
      font-size: 16px;
      font-weight: 600;
      cursor: pointer;
      line-height: 1;
    }

    .modal-form {
      display: flex;
      flex-direction: column;
      gap: 14px;
    }

    .field-row {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
    }

    .field {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .field span {
      font-size: 13.5px;
      font-weight: 600;
      color: var(--text-secondary);
    }

    .field input,
    .field select {
      height: 44px;
      padding: 0 13px;
      border-radius: var(--radius-control);
      border: 1px solid var(--border-control);
      background-color: var(--bg-canvas);
      font-size: 14.5px;
      color: var(--text-primary);
    }

    .field input:focus,
    .field select:focus {
      outline: none;
      border-color: var(--surface-orange);
      background-color: var(--surface-white);
    }

    .empty-cat-notice {
      padding: 10px 12px;
      border-radius: var(--radius-control);
      background-color: var(--status-warn-bg);
      border: 1px solid var(--status-warn-border);
      color: var(--status-warn);
      font-size: 12.5px;
      line-height: 1.45;
    }

    .modal-actions {
      display: flex;
      justify-content: flex-end;
      gap: 10px;
      margin-top: 8px;
    }

    .btn-secondary {
      height: 42px;
      padding: 0 18px;
      border-radius: var(--radius-control);
      border: 1px solid var(--border-control);
      background: var(--surface-white);
      color: var(--text-primary);
      font-size: 14px;
      font-weight: 500;
      cursor: pointer;
    }

    .btn-secondary:hover {
      background: var(--surface-subtle);
    }

    .btn-primary {
      height: 42px;
      padding: 0 20px;
      border-radius: var(--radius-control);
      border: none;
      background: var(--brand-text);
      color: var(--text-inverse);
      font-size: 14px;
      font-weight: 600;
      cursor: pointer;
    }

    .btn-primary:hover:not(:disabled) {
      background: var(--brand-hover);
    }

    .btn-primary:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }
  `,
})
export class ProductModalComponent {
  readonly state = inject(InventoryStateService);
  readonly errorBanner = inject(ErrorBannerService);
  readonly saving = signal<boolean>(false);

  sku = '';
  name = '';
  categoryId: number | null = null;
  unitPrice = 0;
  initialStock = 0;
  private lastFocusedEl: HTMLElement | null = null;
  private wasOpen = false;

  constructor() {
    effect(() => {
      const open = this.state.productModalOpen();
      const target = this.state.editingProduct();
      if (open && !this.wasOpen) {
        this.lastFocusedEl = document.activeElement as HTMLElement | null;
      } else if (!open && this.wasOpen) {
        this.lastFocusedEl?.focus();
        this.lastFocusedEl = null;
      }
      this.wasOpen = open;
      if (!open) {
        return;
      }
      if (target) {
        this.sku = target.sku;
        this.name = target.name;
        this.categoryId = target.categoryId;
        this.unitPrice = target.unitPrice;
        this.initialStock = 0;
      } else {
        this.sku = '';
        this.name = '';
        this.categoryId = this.state.categories()[0]?.id ?? null;
        this.unitPrice = 0;
        this.initialStock = 0;
      }
    });
  }

  isEdit(): boolean {
    return this.state.editingProduct() !== null;
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.state.productModalOpen()) {
      this.state.closeProductModal();
    }
  }

  onBackdropMouseDown(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.state.closeProductModal();
    }
  }

  async onSubmit(): Promise<void> {
    if (!this.categoryId || !this.sku.trim() || !this.name.trim()) {
      return;
    }
    this.saving.set(true);
    try {
      const editing = this.state.editingProduct();
      if (editing) {
        await this.state.updateProduct(editing.id, {
          sku: this.sku.trim(),
          name: this.name.trim(),
          categoryId: Number(this.categoryId),
          unitPrice: Number(this.unitPrice),
        });
      } else {
        await this.state.createProduct({
          sku: this.sku.trim(),
          name: this.name.trim(),
          categoryId: Number(this.categoryId),
          unitPrice: Number(this.unitPrice),
          initialStock: Number(this.initialStock ?? 0),
        });
      }
    } finally {
      this.saving.set(false);
    }
  }
}
