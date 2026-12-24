import { Component, inject } from '@angular/core';
import { InventoryStateService } from '../../../core/services/inventory-state.service';
import { InrCurrencyPipe } from '../../../shared/pipes/inr-currency.pipe';

@Component({
  selector: 'app-kpi-row',
  standalone: true,
  imports: [InrCurrencyPipe],
  template: `
    <section class="kpi-grid" aria-label="Inventory summary">
      <button
        type="button"
        class="kpi-card kpi-dark"
        [class.is-active]="state.stockFilter() === 'all'"
        (click)="state.setStockFilter('all')"
      >
        <span class="kpi-label">Total SKUs</span>
        <div class="kpi-value-row">
          <span class="kpi-value">{{ state.summary().totalProducts }}</span>
          <span class="kpi-meta">{{ state.summary().totalCategories }} categories</span>
        </div>
      </button>

      <button
        type="button"
        class="kpi-card kpi-orange"
        [class.is-active]="state.stockFilter() === 'low'"
        (click)="toggleFilter('low')"
      >
        <span class="kpi-label">Low stock alerts</span>
        <div class="kpi-value-row">
          <span class="kpi-value">{{ state.summary().lowStockAlerts }}</span>
          <span class="kpi-threshold-on-orange">&le; 5 units</span>
        </div>
      </button>

      <div class="kpi-card kpi-white kpi-static">
        <span class="kpi-label">Loaded stock value</span>
        <div class="kpi-value-row">
          <span class="kpi-value">
            {{ state.catalogValue() | inrCurrency: 0 }}
          </span>
          <span class="kpi-meta">on current page</span>
        </div>
      </div>

      <button
        type="button"
        class="kpi-card kpi-white"
        [class.is-active]="state.stockFilter() === 'out'"
        (click)="toggleFilter('out')"
      >
        <span class="kpi-label">Out of stock</span>
        <div class="kpi-value-row">
          <span
            class="kpi-value"
            [class.is-danger]="state.outOfStockCount() > 0"
          >
            {{ state.outOfStockCount() }}
          </span>
          <span class="kpi-meta">0 units on hand</span>
        </div>
      </button>
    </section>
  `,
  styles: `
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: var(--grid-gap);
    }

    .kpi-card {
      padding: 20px;
      border-radius: var(--radius-container);
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 10px;
      min-height: 104px;
      border: 1px solid transparent;
      text-align: left;
      cursor: pointer;
      transition: transform 0.12s ease, box-shadow 0.12s ease, border-color 0.12s ease;
    }

    .kpi-card.kpi-static {
      cursor: default;
    }

    .kpi-card:not(.kpi-static):hover {
      transform: translateY(-1px);
      box-shadow: 0 6px 18px rgba(30, 30, 30, 0.08);
    }

    .kpi-dark {
      background-color: var(--surface-dark);
      color: var(--text-inverse);
    }

    .kpi-dark.is-active {
      box-shadow: 0 0 0 2px var(--bg-canvas), 0 0 0 4px var(--surface-dark);
    }

    .kpi-orange {
      background-color: var(--surface-orange);
      color: var(--text-inverse);
    }

    .kpi-orange.is-active {
      box-shadow: 0 0 0 2px var(--bg-canvas), 0 0 0 4px var(--surface-orange);
    }

    .kpi-white {
      background-color: var(--surface-white);
      color: var(--text-primary);
      border-color: var(--border-card);
    }

    .kpi-white.is-active {
      border-color: var(--surface-orange);
      box-shadow: 0 0 0 1px var(--surface-orange);
    }

    .kpi-label {
      font-size: 13px;
      font-weight: 500;
      opacity: 0.85;
    }

    .kpi-value-row {
      display: flex;
      align-items: baseline;
      gap: 8px;
      flex-wrap: wrap;
    }

    .kpi-value {
      font-family: var(--font-mono);
      font-size: 28px;
      font-weight: 600;
      letter-spacing: -0.03em;
      line-height: 1.1;
      font-variant-numeric: tabular-nums;
    }

    .kpi-value.is-danger {
      color: var(--status-danger);
    }

    .kpi-meta {
      font-size: 12px;
      opacity: 0.75;
    }

    .kpi-threshold-on-orange {
      display: inline-flex;
      align-items: center;
      padding: 2px 7px;
      border-radius: var(--radius-badge);
      background-color: rgba(255, 255, 255, 0.2);
      color: #FFFFFF;
      font-family: var(--font-mono);
      font-size: 11.5px;
      font-weight: 500;
      font-variant-numeric: tabular-nums;
    }

    @media (max-width: 960px) {
      .kpi-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }

    @media (max-width: 560px) {
      .kpi-grid {
        grid-template-columns: 1fr;
      }
    }
  `,
})
export class KpiRowComponent {
  readonly state = inject(InventoryStateService);

  toggleFilter(target: 'low' | 'out'): void {
    this.state.setStockFilter(
      this.state.stockFilter() === target ? 'all' : target,
    );
  }
}
