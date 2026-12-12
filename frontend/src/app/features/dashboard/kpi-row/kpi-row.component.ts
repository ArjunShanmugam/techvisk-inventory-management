import { Component, inject } from '@angular/core';
import { InventoryStateService } from '../../../core/services/inventory-state.service';

@Component({
  selector: 'app-kpi-row',
  standalone: true,
  template: `
    <section class="kpi-row" aria-label="Inventory summary">
      <div class="kpi-card kpi-dark">
        <div class="kpi-top">
          <span class="kpi-label">Total Products</span>
          <span class="kpi-icon-badge dark-badge" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
              <path d="m3.3 7 8.7 5 8.7-5" />
              <path d="M12 22V12" />
            </svg>
          </span>
        </div>
        <span class="kpi-value">{{ state.summary().totalProducts }}</span>
      </div>

      <div class="kpi-card kpi-orange">
        <div class="kpi-top">
          <span class="kpi-label">Total Categories</span>
          <span class="kpi-icon-badge orange-badge" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M20.59 13.41 13.42 20.58a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82Z" />
              <line x1="7" y1="7" x2="7.01" y2="7" />
            </svg>
          </span>
        </div>
        <span class="kpi-value">{{ state.summary().totalCategories }}</span>
      </div>

      <div class="kpi-card kpi-white">
        <div class="kpi-top">
          <span class="kpi-label">Low Stock Alerts</span>
          <span class="kpi-icon-badge light-badge" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
              <line x1="12" y1="9" x2="12" y2="13" />
              <line x1="12" y1="17" x2="12.01" y2="17" />
            </svg>
          </span>
        </div>
        <div class="kpi-value-row">
          <span class="kpi-value">{{ state.summary().lowStockAlerts }}</span>
          <span class="kpi-threshold-pill">threshold &le; 5</span>
        </div>
      </div>
    </section>
  `,
  styles: `
    .kpi-row {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: var(--grid-gap);
    }

    .kpi-card {
      border-radius: var(--card-radius);
      padding: 20px 24px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 12px;
      min-height: 112px;
    }

    .kpi-dark {
      background-color: var(--surface-dark);
      color: var(--text-inverse);
    }

    .kpi-orange {
      background-color: var(--surface-orange);
      color: var(--text-inverse);
    }

    .kpi-white {
      background-color: var(--surface-white);
      color: var(--text-primary);
      border: 1px solid var(--border-card);
    }

    .kpi-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }

    .kpi-label {
      font-size: 13.5px;
      font-weight: 500;
      opacity: 0.88;
    }

    .kpi-icon-badge {
      width: 32px;
      height: 32px;
      border-radius: 10px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .kpi-icon-badge svg {
      width: 16px;
      height: 16px;
    }

    .dark-badge {
      background-color: rgba(255, 255, 255, 0.1);
      color: #FFFFFF;
    }

    .orange-badge {
      background-color: rgba(255, 255, 255, 0.18);
      color: #FFFFFF;
    }

    .light-badge {
      background-color: #F4F4F5;
      color: var(--text-primary);
    }

    .kpi-value-row {
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .kpi-value {
      font-size: 34px;
      font-weight: 700;
      letter-spacing: -0.03em;
      line-height: 1.05;
      font-variant-numeric: tabular-nums;
    }

    .kpi-threshold-pill {
      display: inline-flex;
      align-items: center;
      padding: 3px 9px;
      border-radius: 9999px;
      background-color: #F4F4F5;
      color: var(--text-secondary);
      font-size: 11.5px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }

    @media (max-width: 900px) {
      .kpi-row {
        grid-template-columns: 1fr;
      }
    }
  `,
})
export class KpiRowComponent {
  readonly state = inject(InventoryStateService);
}
