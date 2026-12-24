import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import {
  InventoryForecastItem,
  StockMovement,
} from '../../core/models/inventory.models';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { InventoryStateService } from '../../core/services/inventory-state.service';
import { AppDatePipe } from '../../shared/pipes/app-date.pipe';
import { InrCurrencyPipe } from '../../shared/pipes/inr-currency.pipe';
import {
  TreemapRect,
  computeSquarifiedTreemap,
} from '../../shared/utils/squarify';
import { formatMovementReason } from '../../shared/utils/stock-reason';
import { InventoryTableComponent } from './inventory-table/inventory-table.component';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [RouterLink, InrCurrencyPipe, AppDatePipe, InventoryTableComponent],
  template: `
    <div class="workbench">
      <div class="page-header">
        <div class="page-title-block">
          <h1>{{ focusMode === 'products' ? 'Products' : 'Overview' }}</h1>
          <p class="page-subtitle">
            {{
              focusMode === 'products'
                ? 'Manage SKUs, unit pricing, and real-time stock levels.'
                : 'Stock valuation, low-stock items, and recent ledger activity.'
            }}
          </p>
        </div>

        <div class="page-actions">
          @if (focusMode === 'products' && auth.canManageCatalog()) {
            <button
              type="button"
              class="btn-primary"
              (click)="state.openCreateProductModal()"
            >
              Add product
            </button>
          }
          @if (focusMode === 'all') {
            <button
              type="button"
              class="btn-secondary"
              (click)="refreshOverview()"
              [disabled]="state.loadingProducts() || loadingMovements()"
            >
              Refresh
            </button>
          }
        </div>
      </div>

      @if (focusMode === 'products') {
        <app-inventory-table />
      } @else {
        @if (state.productsLoadError(); as prodErr) {
          <div class="error-card" role="alert">
            <span>{{ prodErr }}</span>
            <button type="button" class="btn-secondary" (click)="refreshOverview()">
              Retry
            </button>
          </div>
        } @else {
          <!-- Dark Hero Band with Value Treemap -->
          <section class="hero-band" aria-label="Inventory summary">
            <div class="hero-top">
              <div class="hero-main">
                <span class="hero-label">Stock value at unit price</span>
                @if (state.loadingProducts() && state.products().length === 0) {
                  <div class="skel-dark skel-hero"></div>
                } @else {
                  <span class="hero-value">{{ state.catalogValue() | inrCurrency: 0 }}</span>
                }
                <span class="hero-meta">Across {{ state.products().length }} products</span>
              </div>

              <div class="hero-side-stats">
                <div class="hero-stat-item">
                  <span class="hero-label">Total units</span>
                  @if (state.loadingProducts() && state.products().length === 0) {
                    <div class="skel-dark skel-kpi"></div>
                  } @else {
                    <span class="hero-stat-value">{{ totalUnits() }}</span>
                  }
                  <span class="hero-meta">On hand</span>
                </div>

                <div class="hero-stat-item">
                  <span class="hero-label">Low-stock count</span>
                  @if (state.loadingProducts() && state.products().length === 0) {
                    <div class="skel-dark skel-kpi"></div>
                  } @else {
                    <span class="hero-stat-value" [class.is-warn]="lowStockCount() > 0">
                      {{ lowStockCount() }}
                    </span>
                  }
                  <span class="hero-meta">&le; 5 units</span>
                </div>
              </div>
            </div>

            @if (state.loadingProducts() && state.products().length === 0) {
              <div class="treemap-skeleton skel-dark" aria-hidden="true"></div>
            } @else if (treemapBlocks().length === 0) {
              <div class="treemap-empty">No stocked value to display by category.</div>
            } @else {
              <div class="treemap-canvas" role="region" aria-label="Value by category treemap">
                @for (block of treemapBlocks(); track block.name) {
                  <div
                    class="treemap-cell"
                    [style.left.%]="block.leftPct"
                    [style.top.%]="block.topPct"
                    [style.width.%]="block.widthPct"
                    [style.height.%]="block.heightPct"
                  >
                    <a
                      class="treemap-block"
                      [class.is-compact]="block.displayMode !== 'full'"
                      [routerLink]="['/categories']"
                      [queryParams]="block.id ? { categoryId: block.id } : null"
                      [style.background-color]="block.bg"
                      [style.color]="block.fg"
                      [attr.title]="block.name + ' — ' + (block.value | inrCurrency: 0) + ' (' + block.percentLabel + ')'"
                    >
                      <span class="sr-only">
                        {{ block.name }}: {{ block.value | inrCurrency: 0 }} ({{ block.percentLabel }})
                      </span>
                      @if (block.displayMode === 'full') {
                        <span class="block-name">{{ block.name }}</span>
                        <span class="block-value">{{ block.value | inrCurrency: 0 }}</span>
                        <span class="block-pct">{{ block.percentLabel }}</span>
                      } @else if (block.displayMode === 'name-pct') {
                        <span class="block-name-compact">{{ block.name }}</span>
                        <span class="block-pct-compact">{{ block.percentLabel }}</span>
                        <span class="block-tooltip" aria-hidden="true">
                          {{ block.name }} &middot; {{ block.value | inrCurrency: 0 }} ({{ block.percentLabel }})
                        </span>
                      } @else {
                        <span class="block-tooltip" aria-hidden="true">
                          {{ block.name }} &middot; {{ block.value | inrCurrency: 0 }} ({{ block.percentLabel }})
                        </span>
                      }
                    </a>
                  </div>
                }
              </div>

              <!-- Simple stacked list for < 640px screens -->
              <ul class="treemap-mobile-list" aria-label="Value by category">
                @for (block of treemapBlocks(); track block.name) {
                  <li>
                    <a
                      class="mobile-cat-row"
                      [routerLink]="['/categories']"
                      [queryParams]="block.id ? { categoryId: block.id } : null"
                    >
                      <span class="legend-dot" [style.background-color]="block.bg"></span>
                      <span class="mobile-cat-name">{{ block.name }}</span>
                      <span class="mobile-cat-val">{{ block.value | inrCurrency: 0 }} ({{ block.percentLabel }})</span>
                    </a>
                  </li>
                }
              </ul>

              @if (hasCompactBlocks()) {
                <div class="treemap-legend" aria-label="Category value legend">
                  @for (block of treemapBlocks(); track block.name) {
                    <a
                      class="legend-item"
                      [routerLink]="['/categories']"
                      [queryParams]="block.id ? { categoryId: block.id } : null"
                    >
                      <span class="legend-dot" [style.background-color]="block.bg"></span>
                      <span class="legend-name">{{ block.name }}</span>
                      <span class="legend-val">{{ block.value | inrCurrency: 0 }} ({{ block.percentLabel }})</span>
                    </a>
                  }
                </div>
              }
            }
          </section>

          <!-- 8/4 Grid -->
          <div class="overview-grid">
            <section class="panel-card lowest-stock-panel">
              <div class="panel-head">
                <div>
                  <h2>Lowest-stock products</h2>
                  <p class="panel-sub">
                    Showing {{ lowestStockProducts().length }} of {{ state.products().length }} products (top 8 lowest, &le; 5 units highlighted)
                  </p>
                </div>
                <a routerLink="/products" class="panel-link">View all</a>
              </div>

              @if (state.loadingProducts() && state.products().length === 0) {
                <div class="panel-loading">
                  @for (row of [1, 2, 3, 4]; track row) {
                    <div class="skel skel-row"></div>
                  }
                </div>
              } @else if (lowestStockProducts().length === 0) {
                <div class="panel-empty">No products in catalog.</div>
              } @else {
                <div class="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Product</th>
                        <th>Category</th>
                        <th class="col-num">Stock</th>
                        <th class="col-num">Unit price</th>
                      </tr>
                    </thead>
                    <tbody>
                      @for (p of lowestStockProducts(); track p.id) {
                        <tr>
                          <td>
                            <div class="item-name">{{ p.name }}</div>
                            <div class="item-sku">{{ p.sku }}</div>
                          </td>
                          <td class="muted-cell">{{ p.categoryName }}</td>
                          <td
                            class="col-num"
                            [class.live-flash]="state.recentlyUpdatedProductIds().has(p.id)"
                          >
                            <span
                              class="stock-num"
                              [class.is-out]="p.currentStock === 0"
                              [class.is-low]="p.currentStock > 0 && p.currentStock <= 5"
                            >
                              {{ p.currentStock }}
                            </span>
                          </td>
                          <td class="col-num mono-cell">{{ p.unitPrice | inrCurrency }}</td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
              }
            </section>

            <section class="panel-card activity-panel">
              <div class="panel-head">
                <div>
                  <h2>Recent stock activity</h2>
                  <p class="panel-sub">Latest 10 ledger movements</p>
                </div>
                <a routerLink="/stock-logs" class="panel-link">View ledger</a>
              </div>

              @if (movementsError(); as movErr) {
                <div class="panel-error" role="alert">{{ movErr }}</div>
              } @else if (loadingMovements() && recentMovements().length === 0) {
                <div class="panel-loading">
                  @for (row of [1, 2, 3, 4]; track row) {
                    <div class="skel skel-row"></div>
                  }
                </div>
              } @else if (recentMovements().length === 0) {
                <div class="panel-empty">No stock movements recorded yet.</div>
              } @else {
                <ul class="activity-list">
                  @for (m of recentMovements(); track m.id) {
                    <li class="activity-item">
                      <div class="activity-main">
                        <span class="item-name">{{ m.productName || ('Product #' + m.productId) }}</span>
                        <span class="activity-reason">{{ formatReason(m.reason) }}</span>
                      </div>
                      <div class="activity-meta">
                        <span
                          class="delta-text"
                          [class.positive]="m.delta > 0"
                          [class.negative]="m.delta < 0"
                        >
                          {{ m.delta > 0 ? '+' + m.delta : m.delta }}
                        </span>
                        <span class="time-text" [title]="m.createdAt | appDate: 'full'">
                          {{ m.createdAt | appDate }}
                        </span>
                      </div>
                    </li>
                  }
                </ul>
              }
            </section>
          </div>

          <!-- ML Stockout Watchlist Strip -->
          <section class="ml-risk-card" aria-label="Stockout Watchlist">
            <div class="ml-risk-header">
              <div class="ml-risk-title-group">
                <h2>Stockout Watchlist</h2>
                <span class="ml-pill teal">LightGBM + Rolling Avg</span>
                @if (forecastsDegraded()) {
                  <span class="ml-pill watch">Cached / DB fallback</span>
                }
              </div>

              @if (auth.canManageCatalog()) {
                <button
                  type="button"
                  class="btn-secondary"
                  (click)="retrainModels()"
                  [disabled]="retraining()"
                >
                  {{ retraining() ? 'Retraining...' : 'Retrain Models' }}
                </button>
              }
            </div>

            @if (retrainToast(); as toast) {
              <div
                class="dlq-toast"
                [class.success]="toast.type === 'success'"
                [class.error]="toast.type === 'error'"
                role="status"
              >
                <span>{{ toast.message }}</span>
                <button
                  type="button"
                  class="toast-close"
                  aria-label="Dismiss"
                  (click)="retrainToast.set(null)"
                >
                  &times;
                </button>
              </div>
            }

            @if (atRiskForecasts().length === 0) {
              <div class="ml-empty">
                All SKUs are projected healthy (&gt; 7 days of stock cover).
              </div>
            } @else {
              <div class="ml-risk-strip">
                @for (f of atRiskForecasts(); track f.productId) {
                  <div class="ml-risk-item">
                    <div class="ml-risk-item-top">
                      <span class="ml-sku">{{ f.sku }}</span>
                      <span
                        class="ml-pill"
                        [class.critical]="f.riskLevel === 'CRITICAL'"
                        [class.watch]="f.riskLevel === 'WATCH'"
                      >
                        {{ f.riskLevel }}
                      </span>
                    </div>
                    <div class="ml-item-name" [title]="f.name">{{ f.name }}</div>
                    <div class="ml-item-meta">
                      @if (f.daysUntilStockout !== null) {
                        ~{{ f.daysUntilStockout }} days
                      } @else {
                        0 stock
                      }
                      &middot; Reorder {{ f.recommendedReorderQty }}
                    </div>
                  </div>
                }
              </div>
            }
          </section>
        }
      }
    </div>
  `,
  styles: `
    .workbench {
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

    .page-title-block h1 {
      margin: 0;
    }

    .page-subtitle {
      margin: 4px 0 0;
      font-size: 14px;
      color: var(--muted);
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

    .error-card {
      padding: 20px 24px;
      border-radius: var(--radius-container);
      border: 1px solid var(--status-danger-border);
      background-color: var(--status-danger-bg);
      color: var(--danger);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      font-weight: 500;
    }

    .hero-band {
      background-color: var(--ink);
      border: 1px solid var(--ink);
      border-radius: var(--radius-container);
      padding: 24px;
      color: var(--text-inverse);
      display: flex;
      flex-direction: column;
      gap: 20px;
    }

    .hero-top {
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      gap: 24px;
      flex-wrap: wrap;
    }

    .hero-main {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .hero-label {
      font-size: 16px;
      line-height: 22px;
      font-weight: 500;
      color: rgba(255, 255, 255, 0.76);
    }

    .hero-value {
      font-family: var(--font-sans);
      font-size: 56px;
      line-height: 60px;
      font-weight: 600;
      letter-spacing: -0.025em;
      color: var(--text-inverse);
      font-variant-numeric: tabular-nums;
    }

    .hero-meta {
      font-size: 14px;
      line-height: 20px;
      color: rgba(255, 255, 255, 0.72);
      font-variant-numeric: tabular-nums;
    }

    .hero-side-stats {
      display: flex;
      align-items: flex-end;
      gap: 32px;
    }

    .hero-stat-item {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .hero-stat-value {
      font-family: var(--font-display);
      font-size: 36px;
      line-height: 40px;
      font-weight: 600;
      letter-spacing: -0.02em;
      color: var(--text-inverse);
      font-variant-numeric: tabular-nums;
    }

    .hero-stat-value.is-warn {
      color: #FCD34D;
    }

    .skel-dark {
      border-radius: 6px;
      background: rgba(255, 255, 255, 0.12);
    }

    .skel-hero {
      width: 160px;
      height: 44px;
    }

    .skel-kpi {
      width: 72px;
      height: 28px;
    }

    .treemap-skeleton {
      width: 100%;
      height: 340px;
    }

    .treemap-empty {
      padding: 28px 16px;
      text-align: center;
      font-size: 14px;
      color: rgba(255, 255, 255, 0.72);
      border: 1px dashed rgba(255, 255, 255, 0.16);
      border-radius: 6px;
    }

    @keyframes treemap-fade {
      from { opacity: 0; }
      to { opacity: 1; }
    }

    .treemap-canvas {
      position: relative;
      width: 100%;
      height: 340px;
      animation: treemap-fade 300ms ease-out both;
    }

    .treemap-cell {
      position: absolute;
      padding: 2px;
      box-sizing: border-box;
    }

    .treemap-block {
      position: relative;
      width: 100%;
      height: 100%;
      border-radius: 6px;
      padding: 16px;
      text-decoration: none;
      display: flex;
      flex-direction: column;
      justify-content: flex-start;
      align-items: flex-start;
      gap: 4px;
      overflow: hidden;
      transition: filter 120ms ease;
    }

    .treemap-block:hover,
    .treemap-block:focus-visible {
      filter: brightness(1.08);
      z-index: 3;
      overflow: visible;
    }

    .block-name {
      font-size: 20px;
      line-height: 24px;
      font-weight: 600;
      max-width: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .block-value {
      font-family: var(--font-sans);
      font-size: 24px;
      line-height: 28px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      max-width: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .block-pct {
      font-family: var(--font-sans);
      font-size: 16px;
      line-height: 20px;
      font-variant-numeric: tabular-nums;
      opacity: 0.92;
    }

    .block-name-compact {
      font-size: 14px;
      line-height: 18px;
      font-weight: 600;
      max-width: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .block-pct-compact {
      font-family: var(--font-sans);
      font-size: 14px;
      line-height: 18px;
      font-variant-numeric: tabular-nums;
      opacity: 0.9;
    }

    .block-tooltip {
      display: none;
      position: absolute;
      left: 50%;
      bottom: calc(100% + 6px);
      transform: translateX(-50%);
      padding: 4px 8px;
      border-radius: 6px;
      background-color: #09090B;
      color: #FFFFFF;
      font-size: 12px;
      white-space: nowrap;
      pointer-events: none;
      z-index: 10;
    }

    .treemap-block.is-compact:hover .block-tooltip,
    .treemap-block.is-compact:focus-visible .block-tooltip {
      display: block;
    }

    .sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      padding: 0;
      margin: -1px;
      overflow: hidden;
      clip: rect(0, 0, 0, 0);
      white-space: nowrap;
      border: 0;
    }

    .treemap-legend {
      display: flex;
      flex-wrap: wrap;
      gap: 10px 18px;
      padding-top: 8px;
      border-top: 1px solid rgba(255, 255, 255, 0.12);
    }

    .legend-item {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 14px;
      color: rgba(255, 255, 255, 0.88);
      text-decoration: none;
    }

    .legend-item:hover {
      color: #FFFFFF;
      text-decoration: underline;
    }

    .legend-dot {
      width: 8px;
      height: 8px;
      border-radius: 2px;
      flex-shrink: 0;
    }

    .legend-val {
      font-family: var(--font-sans);
      font-variant-numeric: tabular-nums;
      color: rgba(255, 255, 255, 0.78);
    }

    .treemap-mobile-list {
      display: none;
      list-style: none;
      margin: 0;
      padding: 0;
      border-top: 1px solid rgba(255, 255, 255, 0.12);
    }

    .mobile-cat-row {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 10px 0;
      border-bottom: 1px solid rgba(255, 255, 255, 0.08);
      color: #FFFFFF;
      text-decoration: none;
      font-size: 16px;
    }

    .mobile-cat-name {
      flex: 1;
      font-weight: 500;
    }

    .mobile-cat-val {
      font-family: var(--font-sans);
      font-size: 15px;
      font-variant-numeric: tabular-nums;
      color: rgba(255, 255, 255, 0.85);
    }

    .overview-grid {
      display: grid;
      grid-template-columns: minmax(0, 8fr) minmax(0, 4fr);
      gap: var(--grid-gap);
      align-items: start;
    }

    .panel-card {
      background-color: var(--surface);
      border: 1px solid var(--line);
      border-radius: var(--radius-container);
      overflow: hidden;
    }

    .panel-head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
      padding: 16px 20px;
      border-bottom: 1px solid var(--line);
    }

    .panel-head h2 {
      margin: 0;
    }

    .panel-sub {
      margin: 2px 0 0;
      font-size: 14px;
      line-height: 20px;
      color: var(--muted);
    }

    .panel-link {
      font-size: 14px;
      font-weight: 600;
      color: var(--brand-text);
      text-decoration: none;
      white-space: nowrap;
    }

    .panel-link:hover {
      text-decoration: underline;
    }

    .panel-loading {
      padding: 16px 20px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .panel-empty,
    .panel-error {
      padding: 28px 20px;
      text-align: center;
      font-size: 13.5px;
      color: var(--muted);
    }

    .panel-error {
      color: var(--danger);
    }

    .table-wrap {
      overflow-x: auto;
    }

    table {
      width: 100%;
      border-collapse: collapse;
    }

    th {
      padding: 10px 20px;
      text-align: left;
      font-size: 14px;
      font-weight: 600;
      color: var(--muted);
      background-color: var(--surface-subtle);
      border-bottom: 1px solid var(--line);
    }

    td {
      padding: 12px 20px;
      border-bottom: 1px solid var(--line);
      font-size: 16px;
      vertical-align: middle;
    }

    tbody tr:last-child td {
      border-bottom: none;
    }

    .col-num {
      text-align: right;
    }

    .item-name {
      font-weight: 500;
      color: var(--ink);
    }

    .item-sku {
      font-family: var(--font-mono);
      font-size: 14px;
      color: var(--muted);
    }

    .muted-cell {
      font-size: 15px;
      color: var(--muted);
    }

    .mono-cell {
      font-family: var(--font-sans);
      font-size: 16px;
      font-variant-numeric: tabular-nums;
    }

    .stock-num {
      font-family: var(--font-sans);
      font-size: 16px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      color: var(--ink);
    }

    .stock-num.is-low {
      color: var(--status-warn);
    }

    .stock-num.is-out {
      color: var(--danger);
    }

    .activity-list {
      list-style: none;
      margin: 0;
      padding: 0;
    }

    .activity-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 20px;
      border-bottom: 1px solid var(--line);
    }

    .activity-item:last-child {
      border-bottom: none;
    }

    .activity-main {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }

    .activity-main .item-name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .activity-reason {
      font-size: 14px;
      color: var(--muted);
    }

    .activity-meta {
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      flex-shrink: 0;
    }

    .delta-text {
      font-family: var(--font-sans);
      font-size: 16px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }

    .delta-text.positive {
      color: var(--status-ok);
    }

    .delta-text.negative {
      color: var(--danger);
    }

    .time-text {
      font-family: var(--font-sans);
      font-size: 14px;
      font-variant-numeric: tabular-nums;
      color: var(--muted);
    }

    .skel-kpi {
      width: 110px;
      height: 32px;
      margin: 2px 0;
    }

    .skel-row {
      width: 100%;
      height: 20px;
    }

    @media (max-width: 960px) {
      .hero-top {
        flex-direction: column;
        align-items: flex-start;
      }

      .hero-side-stats {
        gap: 24px;
      }

      .overview-grid {
        grid-template-columns: 1fr;
      }
    }

    @media (max-width: 640px) {
      .treemap-canvas,
      .treemap-legend {
        display: none;
      }

      .treemap-mobile-list {
        display: block;
      }
    }
  `,
})
export class DashboardComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly route = inject(ActivatedRoute);
  readonly auth = inject(AuthService);
  readonly state = inject(InventoryStateService);

  focusMode: 'all' | 'products' = 'all';

  readonly recentMovements = signal<StockMovement[]>([]);
  readonly loadingMovements = signal(false);
  readonly movementsError = signal<string | null>(null);
  readonly forecasts = signal<InventoryForecastItem[]>([]);
  readonly forecastsDegraded = signal(false);
  readonly retraining = signal(false);
  readonly retrainToast = signal<{ type: 'success' | 'error'; message: string } | null>(null);

  readonly atRiskForecasts = computed(() =>
    this.forecasts()
      .filter(
        (f) =>
          f.riskLevel === 'CRITICAL' ||
          f.riskLevel === 'WATCH' ||
          (f.daysUntilStockout !== null && f.daysUntilStockout <= 7),
      )
      .slice(0, 6),
  );

  readonly totalUnits = computed(() =>
    this.state.products().reduce((sum, p) => sum + Number(p.currentStock), 0),
  );

  // Matches backend SummaryService threshold: current_stock <= 5
  readonly lowStockCount = computed(
    () => this.state.products().filter((p) => p.currentStock <= 5).length,
  );

  readonly lowestStockProducts = computed(() =>
    [...this.state.products()]
      .sort((a, b) => a.currentStock - b.currentStock || a.name.localeCompare(b.name))
      .slice(0, 8),
  );

  readonly treemapBlocks = computed<TreemapRect[]>(() => {
    const totals = new Map<string, { id: number | null; value: number }>();

    for (const p of this.state.products()) {
      const value = Number(p.unitPrice) * Number(p.currentStock);
      const name = p.categoryName || 'Uncategorized';
      const existing = totals.get(name);
      if (existing) {
        existing.value += value;
      } else {
        totals.set(name, { id: p.categoryId ?? null, value });
      }
    }

    const input = Array.from(totals.entries()).map(([name, info]) => ({
      id: info.id,
      name,
      value: info.value,
    }));

    return computeSquarifiedTreemap(input, 1000, 340);
  });

  readonly hasCompactBlocks = computed(() =>
    this.treemapBlocks().some((b) => b.displayMode !== 'full'),
  );

  ngOnInit(): void {
    const dataMode = this.route.snapshot.data['focusMode'] as
      | 'all'
      | 'products'
      | undefined;
    this.focusMode = dataMode ?? 'all';
    void this.refreshOverview();
  }

  formatReason(reason: string): string {
    return formatMovementReason(reason);
  }

  async refreshOverview(): Promise<void> {
    if (this.focusMode === 'products') {
      await this.state.loadDashboardData();
      return;
    }

    await Promise.all([
      this.state.loadDashboardData(),
      this.loadRecentMovements(),
      this.loadForecasts(),
    ]);
  }

  private async loadForecasts(): Promise<void> {
    try {
      const res = await firstValueFrom(this.api.getMlForecasts());
      this.forecasts.set(res.items);
      this.forecastsDegraded.set(res.degraded);
    } catch {
      // Non-blocking: overview remains usable even if ML endpoint is unavailable
    }
  }

  async retrainModels(): Promise<void> {
    if (this.retraining()) {
      return;
    }
    this.retraining.set(true);
    this.retrainToast.set(null);
    try {
      const res = await firstValueFrom(this.api.retrainMlModels());
      this.retrainToast.set({
        type: 'success',
        message: `Retrained ${res.productsForecasted} SKU forecasts (${res.lgbmUsed ? 'LightGBM' : 'Rolling Avg'}).`,
      });
      await this.loadForecasts();
    } catch (err) {
      this.retrainToast.set({
        type: 'error',
        message:
          err instanceof Error ? err.message : 'Failed to retrain ML models.',
      });
    } finally {
      this.retraining.set(false);
    }
  }

  private async loadRecentMovements(): Promise<void> {
    this.loadingMovements.set(true);
    this.movementsError.set(null);
    try {
      const list = await firstValueFrom(this.api.getStockMovements(10));
      this.recentMovements.set(list);
    } catch {
      this.movementsError.set('Failed to load recent stock activity.');
    } finally {
      this.loadingMovements.set(false);
    }
  }
}
