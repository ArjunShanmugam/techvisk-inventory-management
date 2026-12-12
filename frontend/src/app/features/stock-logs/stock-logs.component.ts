import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { StockMovement } from '../../core/models/inventory.models';
import { ApiService } from '../../core/services/api.service';

@Component({
  selector: 'app-stock-logs',
  standalone: true,
  imports: [DatePipe],
  template: `
    <section class="logs-card">
      <div class="logs-head">
        <div>
          <h2>Stock Movement Ledger</h2>
          <span class="logs-sub">Append-only audit trail (latest 50 entries)</span>
        </div>
        <button type="button" class="refresh-btn" (click)="loadMovements()">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M21 12a9 9 0 1 1-2.64-6.36" />
            <polyline points="21 3 21 9 15 9" />
          </svg>
          <span>Refresh</span>
        </button>
      </div>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Timestamp</th>
              <th>Product</th>
              <th>Delta</th>
              <th>Reason</th>
            </tr>
          </thead>
          <tbody>
            @if (loading()) {
              <tr>
                <td colspan="4" class="empty-cell">Loading stock logs...</td>
              </tr>
            } @else if (movements().length === 0) {
              <tr>
                <td colspan="4" class="empty-cell">
                  No stock movements recorded yet.
                </td>
              </tr>
            } @else {
              @for (item of movements(); track item.id) {
                <tr class="data-row">
                  <td class="time-cell">
                    {{ item.createdAt | date: 'medium' }}
                  </td>
                  <td>
                    <div class="prod-name">{{ item.productName }}</div>
                    <div class="prod-sku">{{ item.sku }}</div>
                  </td>
                  <td>
                    <span
                      class="delta-badge"
                      [class.positive]="item.delta > 0"
                      [class.negative]="item.delta < 0"
                    >
                      {{ item.delta > 0 ? '+' + item.delta : item.delta }}
                    </span>
                  </td>
                  <td>
                    <span
                      class="reason-pill"
                      [class.reason-initial]="item.reason === 'INITIAL_STOCK'"
                      [class.reason-restock]="item.reason === 'RESTOCK' || (item.delta > 0 && item.reason !== 'INITIAL_STOCK')"
                      [class.reason-deduct]="item.delta < 0"
                    >
                      {{ item.reason }}
                    </span>
                  </td>
                </tr>
              }
            }
          </tbody>
        </table>
      </div>
    </section>
  `,
  styles: `
    .logs-card {
      max-width: 1180px;
      background-color: var(--surface-white);
      border: 1px solid var(--border-card);
      border-radius: var(--card-radius);
      padding: 22px 24px;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }

    .logs-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }

    .logs-head h2 {
      margin: 0;
      font-size: 17px;
      font-weight: 700;
    }

    .logs-sub {
      font-size: 12.5px;
      color: var(--text-secondary);
    }

    .refresh-btn {
      height: 34px;
      padding: 0 12px;
      border-radius: 10px;
      border: 1px solid var(--border-control);
      background: var(--surface-white);
      color: var(--text-primary);
      font-size: 13px;
      font-weight: 600;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      cursor: pointer;
      transition: background-color 0.12s ease;
    }

    .refresh-btn svg {
      width: 14px;
      height: 14px;
      color: var(--text-secondary);
    }

    .refresh-btn:hover {
      background-color: #F4F4F5;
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

    .time-cell {
      color: var(--text-secondary);
      font-size: 13px;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }

    .prod-name {
      font-weight: 600;
    }

    .prod-sku {
      font-size: 12px;
      color: #71717A;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-variant-numeric: tabular-nums;
      margin-top: 2px;
    }

    .delta-badge {
      display: inline-block;
      min-width: 48px;
      text-align: center;
      padding: 3px 10px;
      border-radius: 6px;
      font-weight: 700;
      font-size: 13px;
      font-variant-numeric: tabular-nums;
    }

    .delta-badge.positive {
      background-color: #DCFCE7;
      color: #166534;
    }

    .delta-badge.negative {
      background-color: #FEE2E2;
      color: #991B1B;
    }

    .reason-pill {
      display: inline-block;
      padding: 3px 10px;
      border-radius: 6px;
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.03em;
      background-color: #F4F4F5;
      color: #3F3F46;
    }

    .reason-pill.reason-initial {
      background-color: #F4F4F5;
      color: #3F3F46;
    }

    .reason-pill.reason-restock {
      background-color: #ECFDF5;
      color: #047857;
    }

    .reason-pill.reason-deduct {
      background-color: #FFF7ED;
      color: #C2410C;
    }

    .empty-cell {
      text-align: center;
      color: var(--text-secondary);
      padding: 36px 16px;
    }
  `,
})
export class StockLogsComponent implements OnInit {
  private readonly api = inject(ApiService);
  readonly movements = signal<StockMovement[]>([]);
  readonly loading = signal<boolean>(false);

  ngOnInit(): void {
    void this.loadMovements();
  }

  async loadMovements(): Promise<void> {
    this.loading.set(true);
    try {
      const list = await firstValueFrom(this.api.getStockMovements(50));
      this.movements.set(list);
    } catch {
      // HTTP error banner handled by httpErrorInterceptor
    } finally {
      this.loading.set(false);
    }
  }
}
