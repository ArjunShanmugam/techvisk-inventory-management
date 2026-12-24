import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { StockMovement } from '../../core/models/inventory.models';
import { ApiService } from '../../core/services/api.service';
import { AppDatePipe } from '../../shared/pipes/app-date.pipe';
import { formatMovementReason } from '../../shared/utils/stock-reason';

type MovementFilter = 'all' | 'in' | 'out';
type DateRangeFilter = 'all' | 'today' | '7d' | '30d';

@Component({
  selector: 'app-stock-logs',
  standalone: true,
  imports: [AppDatePipe, FormsModule],
  template: `
    <div class="ledger-page">
      <div class="page-header">
        <div>
          <h1>Stock movement ledger</h1>
          <p class="page-subtitle">
            Append-only audit trail of all stock additions and deductions
          </p>
        </div>

        <div class="page-actions">
          <button
            type="button"
            class="btn-secondary"
            [disabled]="filteredMovements().length === 0"
            (click)="exportCsv()"
          >
            Export CSV
          </button>
          <button type="button" class="btn-secondary" (click)="loadMovements()">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M21 12a9 9 0 1 1-2.64-6.36" />
              <polyline points="21 3 21 9 15 9" />
            </svg>
            <span>Refresh</span>
          </button>
        </div>
      </div>

      <section class="logs-card">
        <div class="logs-toolbar">
          <div class="filter-tabs" role="tablist" aria-label="Movement direction">
            <button
              type="button"
              role="tab"
              class="filter-tab"
              [class.active]="directionFilter() === 'all'"
              (click)="directionFilter.set('all')"
            >
              All movements
            </button>
            <button
              type="button"
              role="tab"
              class="filter-tab"
              [class.active]="directionFilter() === 'in'"
              (click)="directionFilter.set('in')"
            >
              Inbound (+)
            </button>
            <button
              type="button"
              role="tab"
              class="filter-tab"
              [class.active]="directionFilter() === 'out'"
              (click)="directionFilter.set('out')"
            >
              Outbound (&minus;)
            </button>
          </div>

          <div class="filter-controls">
            <select
              class="filter-select"
              aria-label="Filter by date"
              [ngModel]="dateFilter()"
              (ngModelChange)="dateFilter.set($event)"
            >
              <option value="all">All dates</option>
              <option value="today">Today</option>
              <option value="7d">Last 7 days</option>
              <option value="30d">Last 30 days</option>
            </select>

            <select
              class="filter-select"
              aria-label="Filter by product"
              [ngModel]="productFilterId()"
              (ngModelChange)="productFilterId.set($event)"
            >
              <option [ngValue]="null">All products</option>
              @for (p of productOptions(); track p.id) {
                <option [ngValue]="p.id">{{ p.label }}</option>
              }
            </select>

            <select
              class="filter-select"
              aria-label="Filter by reason"
              [ngModel]="reasonFilter()"
              (ngModelChange)="reasonFilter.set($event)"
            >
              <option value="">All reasons</option>
              @for (r of reasonOptions(); track r.raw) {
                <option [value]="r.raw">{{ r.label }}</option>
              }
            </select>

            <input
              type="search"
              class="ledger-search"
              [ngModel]="searchTerm()"
              (ngModelChange)="searchTerm.set($event)"
              placeholder="Search product, SKU, or reason..."
              aria-label="Filter stock movements"
            />

            @if (hasActiveFilters()) {
              <button
                type="button"
                class="reset-btn"
                (click)="resetFilters()"
              >
                Reset
              </button>
            }
          </div>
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
                @for (row of skeletonRows; track row) {
                  <tr aria-hidden="true">
                    <td><div class="skel skel-time"></div></td>
                    <td>
                      <div class="skel skel-name"></div>
                      <div class="skel skel-sku"></div>
                    </td>
                    <td><div class="skel skel-badge"></div></td>
                    <td><div class="skel skel-badge"></div></td>
                  </tr>
                }
              } @else if (filteredMovements().length === 0) {
                <tr>
                  <td colspan="4" class="empty-cell">
                    @if (hasActiveFilters()) {
                      No movements match your current filter.
                    } @else {
                      No stock movements recorded yet.
                    }
                  </td>
                </tr>
              } @else {
                @for (item of filteredMovements(); track item.id) {
                  <tr class="data-row">
                    <td class="time-cell" [title]="item.createdAt | appDate: 'full'">
                      {{ item.createdAt | appDate }}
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
                    <td class="reason-cell">
                      {{ formatReason(item.reason) }}
                    </td>
                  </tr>
                }
              }
            </tbody>
          </table>
        </div>

        <div class="logs-footer">
          <span class="scope-note">
            Filters apply to the latest 50 movements.
          </span>
          <span class="count-note">
            Showing {{ filteredMovements().length }} of {{ movements().length }}
          </span>
        </div>
      </section>
    </div>
  `,
  styles: `
    .ledger-page {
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

    .page-header h1 {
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

    .btn-secondary {
      height: 36px;
      padding: 0 14px;
      border-radius: var(--radius-control);
      border: 1px solid var(--border-control);
      background-color: var(--surface);
      color: var(--ink);
      font-size: 13.5px;
      font-weight: 500;
      display: inline-flex;
      align-items: center;
      gap: 7px;
      cursor: pointer;
    }

    .btn-secondary svg {
      width: 14px;
      height: 14px;
      color: var(--muted);
    }

    .btn-secondary:hover:not(:disabled) {
      background-color: var(--surface-subtle);
    }

    .btn-secondary:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }

    .logs-card {
      background-color: var(--surface);
      border: 1px solid var(--line);
      border-radius: var(--radius-container);
      overflow: hidden;
    }

    .logs-toolbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 12px;
      padding: 16px 20px;
      border-bottom: 1px solid var(--line);
    }

    .filter-controls {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
    }

    .filter-select,
    .ledger-search {
      height: 34px;
      padding: 0 10px;
      border-radius: var(--radius-control);
      border: 1px solid var(--border-control);
      background-color: var(--surface);
      color: var(--ink);
      font-size: 13px;
    }

    .ledger-search {
      width: 220px;
      background-color: var(--canvas);
    }

    .reset-btn {
      height: 34px;
      padding: 0 12px;
      border-radius: var(--radius-control);
      border: 1px solid var(--border-control);
      background-color: var(--surface);
      color: var(--muted);
      font-size: 12.5px;
      font-weight: 500;
      cursor: pointer;
    }

    .reset-btn:hover {
      background-color: var(--surface-subtle);
      color: var(--ink);
    }

    .table-wrap {
      overflow-x: auto;
    }

    table {
      width: 100%;
      border-collapse: collapse;
    }

    th {
      background-color: var(--surface-subtle);
      text-align: left;
      font-size: 14px;
      font-weight: 600;
      color: var(--muted);
      padding: 10px 20px;
      border-bottom: 1px solid var(--line);
      white-space: nowrap;
    }

    td {
      padding: 12px 20px;
      border-bottom: 1px solid var(--line);
      font-size: 16px;
      vertical-align: middle;
    }

    tbody tr.data-row:hover {
      background-color: var(--row-hover);
    }

    tbody tr:last-child td {
      border-bottom: none;
    }

    .time-cell {
      font-family: var(--font-sans);
      font-size: 14px;
      font-variant-numeric: tabular-nums;
      color: var(--muted);
      white-space: nowrap;
    }

    .prod-name {
      font-weight: 500;
      color: var(--ink);
    }

    .prod-sku {
      font-family: var(--font-mono);
      font-size: 14px;
      color: var(--muted);
    }

    .delta-badge {
      display: inline-block;
      min-width: 44px;
      text-align: center;
      padding: 2px 8px;
      border-radius: var(--radius-badge);
      font-family: var(--font-mono);
      font-size: 12.5px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }

    .delta-badge.positive {
      background-color: var(--status-ok-bg);
      color: var(--status-ok);
    }

    .delta-badge.negative {
      background-color: var(--status-danger-bg);
      color: var(--danger);
    }

    .reason-cell {
      font-size: 16px;
      color: var(--ink);
    }

    .empty-cell {
      text-align: center;
      color: var(--muted);
      padding: 40px 16px;
    }

    .logs-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 8px;
      padding: 12px 20px;
      border-top: 1px solid var(--line);
      font-size: 14px;
      line-height: 20px;
      color: var(--muted);
      font-variant-numeric: tabular-nums;
    }

    .skel-time { width: 130px; }
    .skel-name { width: 140px; margin-bottom: 5px; }
    .skel-sku { width: 80px; height: 11px; }
    .skel-badge { width: 64px; height: 20px; }
  `,
})
export class StockLogsComponent implements OnInit {
  private readonly api = inject(ApiService);
  readonly movements = signal<StockMovement[]>([]);
  readonly loading = signal<boolean>(false);
  readonly directionFilter = signal<MovementFilter>('all');
  readonly dateFilter = signal<DateRangeFilter>('all');
  readonly productFilterId = signal<number | null>(null);
  readonly reasonFilter = signal<string>('');
  readonly searchTerm = signal<string>('');
  readonly skeletonRows = [1, 2, 3, 4, 5];

  readonly productOptions = computed(() => {
    const map = new Map<number, string>();
    for (const m of this.movements()) {
      if (!map.has(m.productId)) {
        const label = m.productName
          ? `${m.productName}${m.sku ? ` (${m.sku})` : ''}`
          : `Product #${m.productId}`;
        map.set(m.productId, label);
      }
    }
    return Array.from(map.entries())
      .map(([id, label]) => ({ id, label }))
      .sort((a, b) => a.label.localeCompare(b.label));
  });

  readonly reasonOptions = computed(() => {
    const seen = new Set<string>();
    const list: Array<{ raw: string; label: string }> = [];
    for (const m of this.movements()) {
      if (!seen.has(m.reason)) {
        seen.add(m.reason);
        list.push({ raw: m.reason, label: formatMovementReason(m.reason) });
      }
    }
    return list.sort((a, b) => a.label.localeCompare(b.label));
  });

  readonly hasActiveFilters = computed(
    () =>
      this.directionFilter() !== 'all' ||
      this.dateFilter() !== 'all' ||
      this.productFilterId() !== null ||
      this.reasonFilter() !== '' ||
      this.searchTerm().trim().length > 0,
  );

  readonly filteredMovements = computed(() => {
    const dir = this.directionFilter();
    const df = this.dateFilter();
    const prodId = this.productFilterId();
    const reasonVal = this.reasonFilter();
    const q = this.searchTerm().trim().toLowerCase();

    const now = new Date();
    const startOfToday = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
    ).getTime();
    const dayMs = 24 * 60 * 60 * 1000;

    return this.movements().filter((m) => {
      if (dir === 'in' && m.delta <= 0) return false;
      if (dir === 'out' && m.delta >= 0) return false;
      if (prodId !== null && m.productId !== prodId) return false;
      if (reasonVal !== '' && m.reason !== reasonVal) return false;

      if (df !== 'all') {
        const ts = new Date(m.createdAt).getTime();
        if (Number.isNaN(ts)) return false;
        if (df === 'today' && ts < startOfToday) return false;
        if (df === '7d' && ts < now.getTime() - 7 * dayMs) return false;
        if (df === '30d' && ts < now.getTime() - 30 * dayMs) return false;
      }

      if (!q) return true;
      const friendlyReason = formatMovementReason(m.reason).toLowerCase();
      return (
        (m.productName ?? '').toLowerCase().includes(q) ||
        (m.sku ?? '').toLowerCase().includes(q) ||
        m.reason.toLowerCase().includes(q) ||
        friendlyReason.includes(q)
      );
    });
  });

  ngOnInit(): void {
    void this.loadMovements();
  }

  formatReason(reason: string): string {
    return formatMovementReason(reason);
  }

  resetFilters(): void {
    this.directionFilter.set('all');
    this.dateFilter.set('all');
    this.productFilterId.set(null);
    this.reasonFilter.set('');
    this.searchTerm.set('');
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

  exportCsv(): void {
    const rows = this.filteredMovements();
    if (rows.length === 0) return;

    const escape = (val: string | number | undefined): string => {
      const str = String(val ?? '');
      return `"${str.replace(/"/g, '""')}"`;
    };

    const header = ['Timestamp', 'Product', 'SKU', 'Delta', 'Reason'].join(',');
    const lines = rows.map((r) =>
      [
        escape(r.createdAt),
        escape(r.productName),
        escape(r.sku),
        r.delta,
        escape(this.formatReason(r.reason)),
      ].join(','),
    );
    const csv = [header, ...lines].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `stock-ledger-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }
}
