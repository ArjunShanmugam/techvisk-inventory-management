import { CurrencyPipe } from '@angular/common';
import { Component, Input, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Product } from '../../../core/models/inventory.models';
import { AuthService } from '../../../core/services/auth.service';
import { InventoryStateService } from '../../../core/services/inventory-state.service';

@Component({
  selector: 'app-inventory-table',
  standalone: true,
  imports: [CurrencyPipe, FormsModule],
  template: `
    <section class="table-card">
      <div class="table-header">
        <div>
          <h2>Inventory Items</h2>
          <span class="table-count">
            {{ state.totalProductsCount() }} total items
          </span>
        </div>

        <div class="header-right">
          @if (reasonTarget()) {
            <form class="reason-bar" (ngSubmit)="submitCustomAdjustment()">
              <span class="reason-label">
                {{ reasonTarget()!.delta > 0 ? '+1' : '-1' }}
                {{ reasonTarget()!.product.name }}:
              </span>
              <input
                type="text"
                [(ngModel)]="customReason"
                name="customReason"
                placeholder="Reason (e.g. DAMAGED, SALE, RESTOCK)"
                maxlength="255"
                required
              />
              <button type="submit" class="reason-save">Apply</button>
              <button
                type="button"
                class="reason-cancel"
                (click)="reasonTarget.set(null)"
              >
                Cancel
              </button>
            </form>
          }

          @if (showAddButton && auth.canManageCatalog()) {
            <button
              type="button"
              class="header-add-btn"
              (click)="state.openCreateProductModal()"
            >
              + Add Product
            </button>
          }
        </div>
      </div>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Item Name</th>
              <th>Category</th>
              <th>Stock</th>
              <th class="col-price">Price</th>
              <th class="col-actions">Actions</th>
            </tr>
          </thead>
          <tbody>
            @if (state.loadingProducts() && state.products().length === 0) {
              <tr>
                <td colspan="5" class="empty-cell">Loading inventory...</td>
              </tr>
            } @else if (state.products().length === 0) {
              <tr>
                <td colspan="5" class="empty-cell">
                  No products found. Add a category and click "+ Add Product" to get started.
                </td>
              </tr>
            } @else {
              @for (product of state.products(); track product.id) {
                <tr class="data-row">
                  <td>
                    <div class="item-name">{{ product.name }}</div>
                    <div class="item-sku">{{ product.sku }}</div>
                  </td>
                  <td>
                    <span class="category-chip">{{ product.categoryName }}</span>
                  </td>
                  <td>
                    <div class="stock-cell">
                      <div class="stock-stepper">
                        <button
                          type="button"
                          class="stepper-btn stepper-minus"
                          title="Deduct 1 (Click) or Shift+Click for custom reason"
                          (click)="onQuickAdjust($event, product, -1)"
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
                          title="Add 1 (Click) or Shift+Click for custom reason"
                          (click)="onQuickAdjust($event, product, 1)"
                        >
                          +
                        </button>
                      </div>
                      <button
                        type="button"
                        class="reason-pill-btn"
                        title="Adjust with custom reason"
                        (click)="openReasonPrompt(product, -1)"
                      >
                        + Note
                      </button>
                    </div>
                  </td>
                  <td class="price-cell col-price">
                    {{ product.unitPrice | currency: 'INR' : 'symbol' : '1.2-2' }}
                  </td>
                  <td class="col-actions">
                    <!-- UI hiding is for UX only; NestJS @Roles() + RolesGuard enforces RBAC on the API. -->
                    @if (auth.canManageCatalog()) {
                      <button
                        type="button"
                        class="action-link edit-link"
                        (click)="state.openEditProductModal(product)"
                      >
                        Edit
                      </button>
                    }
                    @if (auth.canDeleteCatalog()) {
                      <button
                        type="button"
                        class="action-link delete-link"
                        (click)="onDelete(product)"
                      >
                        Delete
                      </button>
                    }
                  </td>
                </tr>
              }
            }
          </tbody>
        </table>
      </div>

      <div class="table-footer">
        <span class="page-info">
          Showing {{ rangeStart() }}&ndash;{{ rangeEnd() }} of
          {{ state.totalProductsCount() }}
        </span>
        <div class="pagination-btns">
          <button
            type="button"
            class="page-btn"
            [disabled]="state.currentOffset() === 0"
            (click)="prevPage()"
          >
            Previous
          </button>
          <button
            type="button"
            class="page-btn"
            [disabled]="
              state.currentOffset() + state.pageSize >=
              state.totalProductsCount()
            "
            (click)="nextPage()"
          >
            Next
          </button>
        </div>
      </div>
    </section>
  `,
  styles: `
    .table-card {
      background-color: var(--surface-white);
      border: 1px solid var(--border-card);
      border-radius: var(--card-radius);
      padding: 22px 24px;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }

    .table-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 12px;
    }

    .table-header h2 {
      margin: 0;
      font-size: 17px;
      font-weight: 700;
      letter-spacing: -0.01em;
    }

    .table-count {
      font-size: 12.5px;
      color: var(--text-secondary);
      font-variant-numeric: tabular-nums;
    }

    .header-right {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }

    .header-add-btn {
      height: 38px;
      padding: 0 16px;
      border-radius: 10px;
      border: none;
      background-color: var(--surface-dark);
      color: var(--text-inverse);
      font-size: 13.5px;
      font-weight: 600;
      cursor: pointer;
      transition: background-color 0.15s ease;
    }

    .header-add-btn:hover {
      background-color: #2E2E32;
    }

    .reason-bar {
      display: flex;
      align-items: center;
      gap: 8px;
      background: var(--bg-canvas);
      border: 1px solid var(--border-control);
      padding: 5px 10px;
      border-radius: 10px;
      flex-wrap: wrap;
    }

    .reason-label {
      font-size: 12.5px;
      font-weight: 600;
    }

    .reason-bar input {
      height: 30px;
      padding: 0 10px;
      border-radius: 8px;
      border: 1px solid var(--border-control);
      background: var(--surface-white);
      font-size: 12.5px;
      min-width: 210px;
      outline: none;
    }

    .reason-save {
      height: 30px;
      padding: 0 12px;
      border-radius: 8px;
      border: none;
      background: var(--surface-dark);
      color: var(--text-inverse);
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }

    .reason-cancel {
      height: 30px;
      padding: 0 10px;
      border-radius: 8px;
      border: none;
      background: transparent;
      color: var(--text-secondary);
      font-size: 12px;
      cursor: pointer;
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
      color: var(--text-primary);
    }

    .item-sku {
      font-size: 12px;
      color: #71717A;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-variant-numeric: tabular-nums;
      margin-top: 2px;
    }

    .category-chip {
      display: inline-block;
      padding: 3px 10px;
      border-radius: 9999px;
      background-color: #F4F4F5;
      font-size: 12.5px;
      font-weight: 500;
      color: var(--text-primary);
    }

    .stock-cell {
      display: inline-flex;
      align-items: center;
      gap: 8px;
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

    .reason-pill-btn {
      border: none;
      background: #F4F4F5;
      color: #71717A;
      font-size: 12px;
      font-weight: 500;
      border-radius: 6px;
      padding: 3px 8px;
      text-decoration: none;
      cursor: pointer;
      transition: background-color 0.12s ease, color 0.12s ease;
    }

    .reason-pill-btn:hover {
      background: #E4E4E7;
      color: var(--text-primary);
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
      white-space: nowrap;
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

    .delete-link {
      color: #A1A1AA;
    }

    tr.data-row:hover .delete-link,
    .delete-link:hover {
      color: #DC2626;
    }

    .delete-link:hover {
      background-color: #FEE2E2;
    }

    .empty-cell {
      text-align: center;
      color: var(--text-secondary);
      padding: 36px 16px;
    }

    .table-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding-top: 4px;
    }

    .page-info {
      font-size: 12.5px;
      color: var(--text-secondary);
      font-variant-numeric: tabular-nums;
    }

    .pagination-btns {
      display: flex;
      gap: 8px;
    }

    .page-btn {
      padding: 7px 14px;
      border-radius: 10px;
      border: 1px solid var(--border-control);
      background-color: var(--surface-white);
      color: var(--text-primary);
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
      transition: background-color 0.12s ease;
    }

    .page-btn:hover:not(:disabled) {
      background-color: #F4F4F5;
    }

    .page-btn:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }
  `,
})
export class InventoryTableComponent {
  @Input() showAddButton = false;

  readonly auth = inject(AuthService);
  readonly state = inject(InventoryStateService);

  readonly reasonTarget = signal<{ product: Product; delta: number } | null>(
    null,
  );
  customReason = '';

  readonly rangeStart = computed(() =>
    this.state.totalProductsCount() === 0
      ? 0
      : this.state.currentOffset() + 1,
  );

  readonly rangeEnd = computed(() =>
    Math.min(
      this.state.currentOffset() + this.state.products().length,
      this.state.totalProductsCount(),
    ),
  );

  onQuickAdjust(event: MouseEvent, product: Product, delta: number): void {
    if (event.shiftKey) {
      this.openReasonPrompt(product, delta);
      return;
    }
    const reason = delta > 0 ? 'RESTOCK' : 'ADJUSTMENT';
    void this.state.adjustStock({ productId: product.id, delta, reason });
  }

  openReasonPrompt(product: Product, delta: number): void {
    this.reasonTarget.set({ product, delta });
    this.customReason = delta > 0 ? 'RESTOCK' : 'DAMAGED';
  }

  async submitCustomAdjustment(): Promise<void> {
    const target = this.reasonTarget();
    const reason = this.customReason.trim();
    if (!target || !reason) {
      return;
    }
    const ok = await this.state.adjustStock({
      productId: target.product.id,
      delta: target.delta,
      reason,
    });
    if (ok) {
      this.reasonTarget.set(null);
      this.customReason = '';
    }
  }

  onDelete(product: Product): void {
    void this.state.deleteProduct(product.id);
  }

  prevPage(): void {
    const nextOffset = Math.max(0, this.state.currentOffset() - this.state.pageSize);
    void this.state.goToPage(nextOffset);
  }

  nextPage(): void {
    const nextOffset = this.state.currentOffset() + this.state.pageSize;
    void this.state.goToPage(nextOffset);
  }
}
