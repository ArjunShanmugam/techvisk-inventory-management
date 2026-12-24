import {
  Component,
  HostListener,
  Input,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import {
  InventoryForecastItem,
  Product,
} from '../../../core/models/inventory.models';
import { ApiService } from '../../../core/services/api.service';
import { AuthService } from '../../../core/services/auth.service';
import { InventoryStateService } from '../../../core/services/inventory-state.service';
import { InrCurrencyPipe } from '../../../shared/pipes/inr-currency.pipe';

type SortField = 'name' | 'stock' | 'price' | 'value';

@Component({
  selector: 'app-inventory-table',
  standalone: true,
  imports: [InrCurrencyPipe, FormsModule, RouterLink],
  template: `
    <section class="table-card">
      <div class="table-toolbar">
        <div class="filter-tabs" role="tablist" aria-label="Stock status filter">
          <button
            type="button"
            role="tab"
            class="filter-tab"
            [class.active]="state.stockFilter() === 'all'"
            [attr.aria-selected]="state.stockFilter() === 'all'"
            (click)="state.setStockFilter('all')"
          >
            All items
          </button>
          <button
            type="button"
            role="tab"
            class="filter-tab"
            [class.active]="state.stockFilter() === 'low'"
            [attr.aria-selected]="state.stockFilter() === 'low'"
            (click)="state.setStockFilter('low')"
          >
            Low stock
            @if (state.summary().lowStockAlerts > 0) {
              <span class="tab-count warn">{{ state.summary().lowStockAlerts }}</span>
            }
          </button>
          <button
            type="button"
            role="tab"
            class="filter-tab"
            [class.active]="state.stockFilter() === 'out'"
            [attr.aria-selected]="state.stockFilter() === 'out'"
            (click)="state.setStockFilter('out')"
          >
            Out of stock
            @if (state.outOfStockCount() > 0) {
              <span class="tab-count danger">{{ state.outOfStockCount() }}</span>
            }
          </button>
        </div>

        <div class="toolbar-right">
          <select
            class="category-select"
            aria-label="Filter by category"
            [ngModel]="state.categoryFilterId()"
            (ngModelChange)="onCategoryFilterChange($event)"
          >
            <option [ngValue]="null">All categories</option>
            @for (cat of state.categories(); track cat.id) {
              <option [ngValue]="cat.id">{{ cat.name }}</option>
            }
          </select>

          @if (hasActiveFilters()) {
            <button
              type="button"
              class="reset-btn"
              (click)="state.clearAllFilters()"
            >
              Reset filters
            </button>
          }

          @if (showAddButton && auth.canManageCatalog()) {
            <button
              type="button"
              class="header-add-btn"
              (click)="state.openCreateProductModal()"
            >
              Add product
            </button>
          }
        </div>
      </div>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>
                <button type="button" class="sort-btn" (click)="toggleSort('name')">
                  <span>Item</span>
                  <span class="sort-ind" [class.active]="sortField() === 'name'">
                    {{ sortField() === 'name' ? (sortDir() === 'asc' ? '↑' : '↓') : '↕' }}
                  </span>
                </button>
              </th>
              <th>Category</th>
              <th>Status</th>
              <th>
                <button type="button" class="sort-btn" (click)="toggleSort('stock')">
                  <span>Stock on hand</span>
                  <span class="sort-ind" [class.active]="sortField() === 'stock'">
                    {{ sortField() === 'stock' ? (sortDir() === 'asc' ? '↑' : '↓') : '↕' }}
                  </span>
                </button>
              </th>
              <th class="col-num">
                <button type="button" class="sort-btn right" (click)="toggleSort('price')">
                  <span>Unit price</span>
                  <span class="sort-ind" [class.active]="sortField() === 'price'">
                    {{ sortField() === 'price' ? (sortDir() === 'asc' ? '↑' : '↓') : '↕' }}
                  </span>
                </button>
              </th>
              <th class="col-num">
                <button type="button" class="sort-btn right" (click)="toggleSort('value')">
                  <span>Stock value</span>
                  <span class="sort-ind" [class.active]="sortField() === 'value'">
                    {{ sortField() === 'value' ? (sortDir() === 'asc' ? '↑' : '↓') : '↕' }}
                  </span>
                </button>
              </th>
              <th class="col-actions">Actions</th>
            </tr>
          </thead>
          <tbody>
            @if (state.loadingProducts() && state.products().length === 0) {
              @for (row of skeletonRows; track row) {
                <tr class="skeleton-row" aria-hidden="true">
                  <td>
                    <div class="skel skel-title"></div>
                    <div class="skel skel-sub"></div>
                  </td>
                  <td><div class="skel skel-chip"></div></td>
                  <td><div class="skel skel-chip"></div></td>
                  <td><div class="skel skel-stepper"></div></td>
                  <td class="col-num"><div class="skel skel-num"></div></td>
                  <td class="col-num"><div class="skel skel-num"></div></td>
                  <td class="col-actions"><div class="skel skel-act"></div></td>
                </tr>
              }
            } @else if (pagedProducts().length === 0) {
              <tr>
                <td colspan="7" class="empty-cell">
                  <div class="empty-state">
                    <p class="empty-title">
                      {{
                        hasActiveFilters()
                          ? 'No matching inventory items'
                          : 'No products in catalog'
                      }}
                    </p>
                    <p class="empty-desc">
                      {{
                        hasActiveFilters()
                          ? 'Try clearing your search or status filters to see all SKUs.'
                          : 'Create a category and add your first product to start tracking stock.'
                      }}
                    </p>
                    <div class="empty-actions">
                      @if (hasActiveFilters()) {
                        <button
                          type="button"
                          class="empty-btn-secondary"
                          (click)="state.clearAllFilters()"
                        >
                          Reset filters
                        </button>
                      } @else if (auth.canManageCatalog()) {
                        <button
                          type="button"
                          class="empty-btn-primary"
                          (click)="state.openCreateProductModal()"
                        >
                          Add product
                        </button>
                      }
                    </div>
                  </div>
                </td>
              </tr>
            } @else {
              @for (product of pagedProducts(); track product.id) {
                <tr
                  class="data-row"
                  [class.is-active-row]="
                    adjustTarget()?.id === product.id ||
                    overflowTargetId() === product.id
                  "
                >
                  <td>
                    <div class="item-name">{{ product.name }}</div>
                    <div class="item-sku">{{ product.sku }}</div>
                  </td>
                  <td>
                    <span class="category-chip">{{ product.categoryName }}</span>
                  </td>
                  <td>
                    @if (product.currentStock === 0) {
                      <span class="status-badge out">Out of stock</span>
                    } @else if (product.currentStock <= 5) {
                      <span class="status-badge low">Low stock</span>
                    } @else {
                      <span class="status-badge ok">In stock</span>
                    }
                    @if (forecastFor(product.id); as fc) {
                      <a
                        routerLink="/ml"
                        class="ml-pill"
                        style="margin-left: 6px; text-decoration: none;"
                        [class.critical]="fc.riskLevel === 'CRITICAL'"
                        [class.watch]="fc.riskLevel === 'WATCH'"
                        [class.teal]="fc.riskLevel === 'HEALTHY'"
                        title="View ML Stockout Forecast"
                      >
                        {{ fc.riskLevel }}@if (fc.daysUntilStockout !== null) { · ~{{ fc.daysUntilStockout }}d}
                      </a>
                    }
                  </td>
                  <td [class.live-flash]="state.recentlyUpdatedProductIds().has(product.id)">
                    <div class="stock-cell" (click)="$event.stopPropagation()">
                      <span
                        class="qty-text"
                        [class.low-stock]="product.currentStock > 0 && product.currentStock <= 5"
                        [class.out-stock]="product.currentStock === 0"
                      >
                        {{ product.currentStock }}
                      </span>

                      <div class="row-reveal">
                        <div class="stock-stepper">
                          <button
                            type="button"
                            class="stepper-btn stepper-minus"
                            aria-label="Deduct 1 unit"
                            (click)="onQuickAdjust(product, -1)"
                          >
                            &minus;
                          </button>
                          <button
                            type="button"
                            class="stepper-btn stepper-plus"
                            aria-label="Add 1 unit"
                            (click)="onQuickAdjust(product, 1)"
                          >
                            +
                          </button>
                        </div>

                        <button
                          type="button"
                          class="adjust-btn"
                          [class.is-open]="adjustTarget()?.id === product.id"
                          (click)="openAdjustPopover(product, $event)"
                        >
                          Note
                        </button>
                      </div>

                      @if (adjustTarget()?.id === product.id) {
                        <form
                          class="adjust-popover"
                          (ngSubmit)="submitCustomAdjustment()"
                          (click)="$event.stopPropagation()"
                        >
                          <div class="popover-head">
                            <strong>Adjust stock</strong>
                            <span>{{ product.sku }}</span>
                          </div>

                          <div class="popover-row">
                            <label class="popover-field">
                              <span>Delta</span>
                              <input
                                type="number"
                                [(ngModel)]="adjustDelta"
                                name="adjustDelta"
                                step="1"
                                required
                              />
                            </label>
                            <div class="preset-chips">
                              @for (preset of reasonPresets; track preset) {
                                <button
                                  type="button"
                                  class="preset-chip"
                                  [class.active]="adjustReason === preset"
                                  (click)="adjustReason = preset"
                                >
                                  {{ preset }}
                                </button>
                              }
                            </div>
                          </div>

                          <label class="popover-field">
                            <span>Reason</span>
                            <input
                              type="text"
                              [(ngModel)]="adjustReason"
                              name="adjustReason"
                              placeholder="e.g. DAMAGED, SALE, RESTOCK"
                              maxlength="255"
                              required
                            />
                          </label>

                          <div class="popover-actions">
                            <button
                              type="button"
                              class="popover-cancel"
                              (click)="adjustTarget.set(null)"
                            >
                              Cancel
                            </button>
                            <button
                              type="submit"
                              class="popover-save"
                              [disabled]="adjustDelta === 0 || !adjustReason.trim()"
                            >
                              Save adjustment
                            </button>
                          </div>
                        </form>
                      }
                    </div>
                  </td>
                  <td class="price-cell col-num">
                    {{ product.unitPrice | inrCurrency }}
                  </td>
                  <td
                    class="price-cell col-num"
                    [class.live-flash]="state.recentlyUpdatedProductIds().has(product.id)"
                  >
                    {{
                      product.unitPrice * product.currentStock
                        | inrCurrency
                    }}
                  </td>
                  <td class="col-actions">
                    @if (auth.canManageCatalog() || auth.canDeleteCatalog()) {
                      <div class="overflow-wrap row-reveal" (click)="$event.stopPropagation()">
                        <button
                          type="button"
                          class="overflow-btn"
                          [attr.aria-label]="'Actions for ' + product.name"
                          [attr.aria-expanded]="overflowTargetId() === product.id"
                          aria-haspopup="menu"
                          (click)="toggleOverflowMenu(product.id, $event)"
                        >
                          <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                            <circle cx="5" cy="12" r="1.75" />
                            <circle cx="12" cy="12" r="1.75" />
                            <circle cx="19" cy="12" r="1.75" />
                          </svg>
                        </button>

                        @if (overflowTargetId() === product.id) {
                          <div class="overflow-menu" role="menu">
                            @if (auth.canManageCatalog()) {
                              <button
                                type="button"
                                class="overflow-item"
                                role="menuitem"
                                (click)="overflowTargetId.set(null); state.openEditProductModal(product)"
                              >
                                Edit
                              </button>
                            }
                            @if (auth.canDeleteCatalog()) {
                              <button
                                type="button"
                                class="overflow-item danger"
                                role="menuitem"
                                (click)="overflowTargetId.set(null); confirmDeleteTarget.set(product)"
                              >
                                Delete
                              </button>
                            }
                          </div>
                        }
                      </div>
                    }
                  </td>
                </tr>
              }
            }
          </tbody>
        </table>
      </div>

      <div class="table-footer">
        <div class="footer-left">
          <span class="page-info">
            Showing {{ rangeStart() }}&ndash;{{ rangeEnd() }} of
            {{ sortedProducts().length }}
          </span>
          <label class="page-size-label">
            <span>Rows</span>
            <select
              [ngModel]="state.pageSize()"
              (ngModelChange)="onPageSizeChange($event)"
            >
              <option [ngValue]="10">10</option>
              <option [ngValue]="20">20</option>
              <option [ngValue]="50">50</option>
            </select>
          </label>
          <span class="scope-note">
            Sorting and filters cover all {{ state.products().length }} products.
          </span>
        </div>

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
              state.currentOffset() + state.pageSize() >=
              sortedProducts().length
            "
            (click)="nextPage()"
          >
            Next
          </button>
        </div>
      </div>
    </section>

    @if (confirmDeleteTarget(); as target) {
      <div class="confirm-backdrop" (click)="confirmDeleteTarget.set(null)">
        <div
          class="confirm-dialog"
          role="alertdialog"
          aria-modal="true"
          (click)="$event.stopPropagation()"
        >
          <h3>Delete product?</h3>
          <p>
            This will permanently remove <strong>{{ target.name }}</strong>
            (<span class="mono">{{ target.sku }}</span>). Products with existing ledger
            history cannot be deleted.
          </p>
          <div class="confirm-actions">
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
              (click)="executeDelete(target)"
            >
              Delete product
            </button>
          </div>
        </div>
      </div>
    }
  `,
  styles: `
    .table-card {
      background-color: var(--surface-white);
      border: 1px solid var(--border-card);
      border-radius: var(--radius-container);
      display: flex;
      flex-direction: column;
    }

    .table-toolbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 12px;
      padding: 16px 20px;
      border-bottom: 1px solid var(--divider);
    }

    .tab-count {
      font-family: var(--font-mono);
      font-size: 11px;
      padding: 0 5px;
      border-radius: var(--radius-badge);
    }

    .tab-count.warn {
      background-color: var(--status-warn-bg);
      color: var(--status-warn);
    }

    .tab-count.danger {
      background-color: var(--status-danger-bg);
      color: var(--status-danger);
    }

    .toolbar-right {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .category-select {
      height: 38px;
      padding: 0 12px;
      border-radius: var(--radius-control);
      border: 1px solid var(--border-control);
      background-color: var(--surface-white);
      color: var(--text-primary);
      font-size: 13.5px;
      font-weight: 500;
    }

    .reset-btn {
      height: 38px;
      padding: 0 14px;
      border-radius: var(--radius-control);
      border: 1px solid var(--border-control);
      background: var(--surface-white);
      color: var(--text-secondary);
      font-size: 13px;
      font-weight: 500;
      cursor: pointer;
    }

    .reset-btn:hover {
      background-color: var(--surface-subtle);
      color: var(--text-primary);
    }

    .header-add-btn {
      height: 38px;
      padding: 0 16px;
      border-radius: var(--radius-control);
      border: none;
      background-color: var(--surface-dark);
      color: var(--text-inverse);
      font-size: 13.5px;
      font-weight: 600;
      cursor: pointer;
    }

    .header-add-btn:hover {
      background-color: #333333;
    }

    .table-wrap {
      overflow-x: auto;
    }

    table {
      width: 100%;
      border-collapse: collapse;
    }

    thead th {
      position: sticky;
      top: 0;
      z-index: 5;
      background-color: var(--surface-subtle);
      text-align: left;
      font-size: 14px;
      font-weight: 600;
      color: var(--text-secondary);
      padding: 10px 16px;
      border-bottom: 1px solid var(--border-card);
      white-space: nowrap;
    }

    .sort-btn {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 0;
      border: none;
      background: transparent;
      color: inherit;
      font: inherit;
      cursor: pointer;
    }

    .sort-btn.right {
      justify-content: flex-end;
      width: 100%;
    }

    .sort-ind {
      font-size: 11px;
      color: var(--text-muted);
      opacity: 0.6;
    }

    .sort-ind.active {
      color: var(--accent-brand);
      opacity: 1;
    }

    td {
      padding: 6px 16px;
      border-bottom: 1px solid var(--divider);
      font-size: 16px;
      vertical-align: middle;
    }

    tbody tr.data-row {
      height: 52px;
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
      font-size: 14px;
      color: var(--text-secondary);
      font-family: var(--font-mono);
      font-variant-numeric: tabular-nums;
      margin-top: 1px;
    }

    .category-chip {
      display: inline-block;
      padding: 2px 8px;
      border-radius: var(--radius-badge);
      background-color: var(--surface-subtle);
      border: 1px solid var(--border-card);
      font-size: 12px;
      font-weight: 500;
      color: var(--text-primary);
      white-space: nowrap;
    }

    .stock-cell {
      position: relative;
      display: inline-flex;
      align-items: center;
      gap: 10px;
    }

    .qty-text {
      min-width: 28px;
      font-family: var(--font-mono);
      font-size: 13px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      color: var(--text-primary);
    }

    .qty-text.low-stock {
      color: var(--status-warn);
    }

    .qty-text.out-stock {
      color: var(--status-danger);
    }

    .row-reveal {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      opacity: 0;
      pointer-events: none;
      transition: opacity 120ms ease;
    }

    tr.data-row:hover .row-reveal,
    tr.data-row:focus-within .row-reveal,
    tr.data-row.is-active-row .row-reveal {
      opacity: 1;
      pointer-events: auto;
    }

    @media (hover: none), (pointer: coarse) {
      .row-reveal {
        opacity: 1;
        pointer-events: auto;
      }
    }

    .adjust-btn {
      height: 32px;
      padding: 0 10px;
      border: 1px solid transparent;
      border-radius: var(--radius-control);
      background: var(--surface-subtle);
      color: var(--text-secondary);
      font-size: 12px;
      font-weight: 500;
      cursor: pointer;
    }

    .adjust-btn:hover,
    .adjust-btn.is-open {
      background: var(--border-card);
      color: var(--text-primary);
    }

    .adjust-popover {
      position: absolute;
      top: calc(100% + 8px);
      left: 0;
      width: 340px;
      background: var(--surface-white);
      border: 1px solid var(--border-card);
      border-radius: var(--radius-overlay);
      box-shadow: 0 14px 36px rgba(24, 24, 27, 0.14);
      padding: 16px;
      z-index: 25;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .popover-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 14px;
    }

    .popover-head span {
      font-family: var(--font-mono);
      font-size: 12px;
      color: var(--text-muted);
    }

    .popover-row {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .popover-field {
      display: flex;
      flex-direction: column;
      gap: 5px;
    }

    .popover-field span {
      font-size: 12.5px;
      font-weight: 600;
      color: var(--text-secondary);
    }

    .popover-field input {
      height: 38px;
      padding: 0 11px;
      border-radius: var(--radius-control);
      border: 1px solid var(--border-control);
      background: var(--bg-canvas);
      font-size: 14px;
    }

    .popover-field input:focus {
      outline: none;
      border-color: var(--surface-orange);
      background: var(--surface-white);
    }

    .preset-chips {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }

    .preset-chip {
      padding: 4px 9px;
      border-radius: var(--radius-badge);
      border: 1px solid var(--border-control);
      background: var(--surface-white);
      color: var(--text-secondary);
      font-family: var(--font-mono);
      font-size: 11.5px;
      cursor: pointer;
    }

    .preset-chip.active {
      background: var(--ink);
      border-color: var(--ink);
      color: var(--text-inverse);
      font-weight: 600;
    }

    .popover-actions {
      display: flex;
      justify-content: flex-end;
      gap: 8px;
    }

    .popover-cancel {
      height: 36px;
      padding: 0 12px;
      border-radius: var(--radius-control);
      border: 1px solid var(--border-control);
      background: var(--surface-white);
      color: var(--text-secondary);
      font-size: 13px;
      cursor: pointer;
    }

    .popover-save {
      height: 36px;
      padding: 0 14px;
      border-radius: var(--radius-control);
      border: none;
      background: var(--surface-dark);
      color: var(--text-inverse);
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }

    .popover-save:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }

    .col-num {
      text-align: right;
    }

    .price-cell {
      font-family: var(--font-sans);
      font-size: 16px;
      font-weight: 500;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }

    .col-actions {
      text-align: right;
      white-space: nowrap;
      width: 56px;
    }

    .scope-note {
      font-size: 14px;
      line-height: 20px;
      color: var(--text-muted);
    }

    .skel-title { width: 140px; margin-bottom: 6px; }
    .skel-sub { width: 90px; height: 11px; }
    .skel-chip { width: 72px; height: 20px; }
    .skel-stepper { width: 96px; height: 26px; }
    .skel-num { width: 68px; margin-left: auto; }
    .skel-act { width: 76px; margin-left: auto; }

    /* Empty state */
    .empty-cell {
      padding: 48px 16px;
      text-align: center;
    }

    .empty-state {
      max-width: 360px;
      margin: 0 auto;
    }

    .empty-title {
      margin: 0 0 6px;
      font-size: 14.5px;
      font-weight: 600;
      color: var(--text-primary);
    }

    .empty-desc {
      margin: 0 0 14px;
      font-size: 13px;
      color: var(--text-secondary);
    }

    .empty-actions {
      display: flex;
      justify-content: center;
      gap: 8px;
    }

    .empty-btn-secondary,
    .empty-btn-primary {
      height: 32px;
      padding: 0 14px;
      border-radius: var(--radius-control);
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
    }

    .empty-btn-secondary {
      border: 1px solid var(--border-control);
      background: var(--surface-white);
      color: var(--text-primary);
    }

    .empty-btn-primary {
      border: none;
      background: var(--brand-text);
      color: var(--text-inverse);
    }

    .empty-btn-primary:hover {
      background: var(--brand-hover);
    }

    .table-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 12px;
      padding: 14px 20px;
      border-top: 1px solid var(--divider);
    }

    .footer-left {
      display: flex;
      align-items: center;
      gap: 14px;
    }

    .page-info {
      font-family: var(--font-mono);
      font-size: 12px;
      color: var(--text-secondary);
      font-variant-numeric: tabular-nums;
    }

    .page-size-label {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;
      color: var(--text-secondary);
    }

    .page-size-label select {
      height: 28px;
      padding: 0 6px;
      border-radius: var(--radius-badge);
      border: 1px solid var(--border-control);
      background: var(--surface-white);
      font-family: var(--font-mono);
      font-size: 12px;
      color: var(--text-primary);
    }

    .pagination-btns {
      display: flex;
      gap: 8px;
    }

    .page-btn {
      height: 30px;
      padding: 0 12px;
      border-radius: var(--radius-control);
      border: 1px solid var(--border-control);
      background-color: var(--surface-white);
      color: var(--text-primary);
      font-size: 12.5px;
      font-weight: 500;
      cursor: pointer;
    }

    .page-btn:hover:not(:disabled) {
      background-color: var(--surface-subtle);
    }

    .page-btn:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }
  `,
})
export class InventoryTableComponent implements OnInit {
  @Input() showAddButton = false;

  private readonly api = inject(ApiService);
  readonly auth = inject(AuthService);
  readonly state = inject(InventoryStateService);

  readonly forecastMap = signal<Map<number, InventoryForecastItem>>(new Map());

  ngOnInit(): void {
    void this.loadForecasts();
  }

  private async loadForecasts(): Promise<void> {
    try {
      const res = await firstValueFrom(this.api.getMlForecasts());
      const map = new Map<number, InventoryForecastItem>();
      for (const item of res.items) {
        map.set(item.productId, item);
      }
      this.forecastMap.set(map);
    } catch {
      // Non-blocking: table works without ML forecasts
    }
  }

  forecastFor(productId: number): InventoryForecastItem | undefined {
    return this.forecastMap().get(productId);
  }

  readonly skeletonRows = [1, 2, 3, 4, 5];
  readonly reasonPresets = ['RESTOCK', 'SALE', 'DAMAGED', 'AUDIT'];

  readonly sortField = signal<SortField>('name');
  readonly sortDir = signal<'asc' | 'desc'>('asc');

  readonly adjustTarget = signal<Product | null>(null);
  readonly overflowTargetId = signal<number | null>(null);
  readonly confirmDeleteTarget = signal<Product | null>(null);
  adjustDelta = -1;
  adjustReason = 'DAMAGED';
  private lastFocusedEl: HTMLElement | null = null;

  readonly hasActiveFilters = computed(
    () =>
      this.state.stockFilter() !== 'all' ||
      this.state.categoryFilterId() !== null ||
      this.state.searchQuery().trim().length > 0,
  );

  readonly sortedProducts = computed(() => {
    const list = [...this.state.filteredProducts()];
    const field = this.sortField();
    const dir = this.sortDir() === 'asc' ? 1 : -1;

    return list.sort((a, b) => {
      if (field === 'name') {
        return a.name.localeCompare(b.name) * dir;
      }
      if (field === 'stock') {
        return (a.currentStock - b.currentStock) * dir;
      }
      if (field === 'price') {
        return (Number(a.unitPrice) - Number(b.unitPrice)) * dir;
      }
      const valA = Number(a.unitPrice) * a.currentStock;
      const valB = Number(b.unitPrice) * b.currentStock;
      return (valA - valB) * dir;
    });
  });

  readonly pagedProducts = computed(() => {
    const start = this.state.currentOffset();
    const size = this.state.pageSize();
    return this.sortedProducts().slice(start, start + size);
  });

  readonly rangeStart = computed(() =>
    this.sortedProducts().length === 0 ? 0 : this.state.currentOffset() + 1,
  );

  readonly rangeEnd = computed(() =>
    Math.min(
      this.state.currentOffset() + this.state.pageSize(),
      this.sortedProducts().length,
    ),
  );

  @HostListener('document:click')
  onDocumentClick(): void {
    if (this.adjustTarget()) {
      this.adjustTarget.set(null);
    }
    if (this.overflowTargetId() !== null) {
      this.overflowTargetId.set(null);
    }
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    const hadOpen =
      this.adjustTarget() !== null ||
      this.overflowTargetId() !== null ||
      this.confirmDeleteTarget() !== null;
    this.adjustTarget.set(null);
    this.overflowTargetId.set(null);
    this.confirmDeleteTarget.set(null);
    if (hadOpen) {
      this.lastFocusedEl?.focus();
      this.lastFocusedEl = null;
    }
  }

  toggleOverflowMenu(productId: number, event: MouseEvent): void {
    event.stopPropagation();
    this.adjustTarget.set(null);
    this.lastFocusedEl = event.currentTarget as HTMLElement | null;
    this.overflowTargetId.update((id) => (id === productId ? null : productId));
  }

  toggleSort(field: SortField): void {
    if (this.sortField() === field) {
      this.sortDir.update((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      this.sortField.set(field);
      this.sortDir.set('asc');
    }
  }

  onCategoryFilterChange(val: number | null): void {
    this.state.setCategoryFilter(val);
  }

  onPageSizeChange(size: number): void {
    this.state.setPageSize(Number(size));
  }

  onQuickAdjust(product: Product, delta: number): void {
    const reason = delta > 0 ? 'RESTOCK' : 'ADJUSTMENT';
    void this.state.adjustStock({ productId: product.id, delta, reason });
  }

  openAdjustPopover(product: Product, event: MouseEvent): void {
    event.stopPropagation();
    if (this.adjustTarget()?.id === product.id) {
      this.adjustTarget.set(null);
      return;
    }
    this.lastFocusedEl = event.currentTarget as HTMLElement | null;
    this.adjustTarget.set(product);
    this.adjustDelta = -1;
    this.adjustReason = 'DAMAGED';
  }

  async submitCustomAdjustment(): Promise<void> {
    const target = this.adjustTarget();
    const reason = this.adjustReason.trim();
    const delta = Number(this.adjustDelta);
    if (!target || !reason || !delta || Number.isNaN(delta)) {
      return;
    }
    const ok = await this.state.adjustStock({
      productId: target.id,
      delta,
      reason,
    });
    if (ok) {
      this.adjustTarget.set(null);
    }
  }

  async executeDelete(product: Product): Promise<void> {
    this.confirmDeleteTarget.set(null);
    await this.state.deleteProduct(product.id);
  }

  prevPage(): void {
    const nextOffset = Math.max(
      0,
      this.state.currentOffset() - this.state.pageSize(),
    );
    void this.state.goToPage(nextOffset);
  }

  nextPage(): void {
    const nextOffset = this.state.currentOffset() + this.state.pageSize();
    if (nextOffset < this.sortedProducts().length) {
      this.state.goToPage(nextOffset);
    }
  }
}
