import { Component, effect, inject, signal } from '@angular/core';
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
              <select [(ngModel)]="categoryId" name="categoryId" required>
                <option [ngValue]="null" disabled>Select a category</option>
                @for (cat of state.categories(); track cat.id) {
                  <option [ngValue]="cat.id">{{ cat.name }}</option>
                }
              </select>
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
      background-color: rgba(30, 30, 30, 0.45);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 16px;
      z-index: 40;
    }

    .modal-card {
      width: 100%;
      max-width: 460px;
      background-color: var(--surface-white);
      border-radius: var(--card-radius);
      padding: 24px;
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.2);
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
      font-weight: 700;
    }

    .close-icon {
      width: 32px;
      height: 32px;
      border-radius: 9999px;
      border: none;
      background: var(--bg-canvas);
      font-size: 20px;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .modal-error {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      background-color: #fef2f2;
      color: #991b1b;
      border: 1px solid #fecaca;
      border-radius: 12px;
      padding: 10px 12px;
      font-size: 13px;
      font-weight: 500;
      margin-bottom: 14px;
    }

    .modal-error button {
      border: none;
      background: transparent;
      color: #991b1b;
      font-size: 16px;
      font-weight: 700;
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
      font-size: 12.5px;
      font-weight: 600;
      color: var(--text-secondary);
    }

    .field input,
    .field select {
      height: 40px;
      padding: 0 12px;
      border-radius: 12px;
      border: 1px solid var(--divider);
      background-color: var(--bg-canvas);
      font-size: 14px;
      outline: none;
    }

    .field input:focus,
    .field select:focus {
      border-color: var(--surface-dark);
      background-color: var(--surface-white);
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
      border-radius: 9999px;
      border: 1px solid var(--divider);
      background: var(--surface-white);
      font-weight: 600;
      cursor: pointer;
    }

    .btn-primary {
      height: 42px;
      padding: 0 22px;
      border-radius: 9999px;
      border: none;
      background: var(--surface-dark);
      color: var(--text-inverse);
      font-weight: 600;
      cursor: pointer;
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

  constructor() {
    effect(() => {
      const open = this.state.productModalOpen();
      const target = this.state.editingProduct();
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
