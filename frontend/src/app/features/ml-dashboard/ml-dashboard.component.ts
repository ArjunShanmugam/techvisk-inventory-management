import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import {
  InventoryForecastItem,
  StockAnomalyRecord,
} from '../../core/models/inventory.models';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { AppDatePipe } from '../../shared/pipes/app-date.pipe';

@Component({
  selector: 'app-ml-dashboard',
  standalone: true,
  imports: [FormsModule, AppDatePipe],
  template: `
    <div class="ml-page">
      <!-- Top Header Bar -->
      <header class="ml-header">
        <div>
          <div class="ml-title-row">
            <h1>ML Intelligence</h1>
            @if (degraded()) {
              <span class="ml-pill watch">DEGRADED — PG Fallback</span>
            } @else {
              <span class="ml-pill teal">ONLINE</span>
            }
            <span class="ml-pill">LightGBM</span>
            <span class="ml-pill">IsolationForest</span>
          </div>
          <p class="ml-subtitle">
            Per-SKU stockout forecasting &amp; asynchronous stock movement anomaly detection.
            @if (lastTrainedAt(); as trainedAt) {
              <span> &middot; Last trained: <strong [title]="trainedAt | appDate: 'full'">{{ trainedAt | appDate }}</strong></span>
            }
          </p>
        </div>

        <div class="ml-actions">
          <button
            type="button"
            class="btn-secondary"
            (click)="loadAll()"
            [disabled]="loading() || retraining()"
          >
            {{ loading() ? 'Refreshing...' : 'Refresh' }}
          </button>

          @if (auth.canManageCatalog()) {
            <button
              type="button"
              class="btn-ml-retrain"
              (click)="retrain()"
              [disabled]="retraining()"
            >
              {{ retraining() ? 'Retraining...' : 'Retrain Models' }}
            </button>
          }
        </div>
      </header>

      @if (toast(); as t) {
        <div
          class="dlq-toast"
          [class.success]="t.type === 'success'"
          [class.error]="t.type === 'error'"
          role="status"
        >
          <span>{{ t.message }}</span>
          <button type="button" class="toast-close" aria-label="Dismiss" (click)="toast.set(null)">
            &times;
          </button>
        </div>
      }

      <!-- 4-Card KPI Strip -->
      <section class="ml-kpi-grid" aria-label="ML Summary KPIs">
        <div class="ml-kpi-card">
          <span class="ml-kpi-label">Critical SKUs</span>
          <span class="ml-kpi-value is-critical">{{ criticalCount() }}</span>
          <span class="ml-kpi-sub">&le; 3 days cover or 0 stock</span>
        </div>

        <div class="ml-kpi-card">
          <span class="ml-kpi-label">Watchlist SKUs</span>
          <span class="ml-kpi-value is-watch">{{ watchCount() }}</span>
          <span class="ml-kpi-sub">3 &ndash; 7 days stock cover</span>
        </div>

        <div class="ml-kpi-card">
          <span class="ml-kpi-label">Stock Anomalies</span>
          <span class="ml-kpi-value">{{ anomalies().length }}</span>
          <span class="ml-kpi-sub">Flagged by IsolationForest / Z-score</span>
        </div>

        <div class="ml-kpi-card">
          <span class="ml-kpi-label">Models Active</span>
          <span class="ml-kpi-value is-teal">{{ lgbmCount() }} / {{ forecasts().length }}</span>
          <span class="ml-kpi-sub">LightGBM ({{ fallbackCount() }} rolling-avg fallback)</span>
        </div>
      </section>

      <!-- Full Stockout Forecast Table -->
      <section class="ml-section-card">
        <div class="ml-section-head">
          <div>
            <h2>Stockout Forecast</h2>
            <p class="ml-section-sub">Sorted by urgency (days until stockout ascending)</p>
          </div>
          <span class="ml-pill">{{ forecasts().length }} SKUs</span>
        </div>

        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>SKU / Product</th>
                <th class="col-num">Current Stock</th>
                <th class="col-num">Avg Daily Demand</th>
                <th class="col-num">Predicted 7d</th>
                <th class="col-num">Days Until Stockout</th>
                <th class="col-num">Recommended Reorder</th>
                <th>Risk</th>
                <th>Model</th>
              </tr>
            </thead>
            <tbody>
              @for (f of sortedForecasts(); track f.productId) {
                <tr>
                  <td>
                    <div class="ml-sku">{{ f.sku }}</div>
                    <div class="ml-prod-name">{{ f.name }}</div>
                  </td>
                  <td class="col-num mono-cell">{{ f.currentStock }}</td>
                  <td class="col-num mono-cell">{{ f.avgDailyDemand.toFixed(2) }}</td>
                  <td class="col-num mono-cell">{{ f.predicted7dDemand.toFixed(2) }}</td>
                  <td class="col-num mono-cell">
                    @if (f.daysUntilStockout !== null) {
                      ~{{ f.daysUntilStockout }}d
                    } @else {
                      &mdash;
                    }
                  </td>
                  <td class="col-num mono-cell">
                    @if (f.recommendedReorderQty > 0) {
                      <strong>+{{ f.recommendedReorderQty }}</strong>
                    } @else {
                      0
                    }
                  </td>
                  <td>
                    <span
                      class="ml-pill"
                      [class.critical]="f.riskLevel === 'CRITICAL'"
                      [class.watch]="f.riskLevel === 'WATCH'"
                      [class.teal]="f.riskLevel === 'HEALTHY'"
                    >
                      {{ f.riskLevel }}
                    </span>
                  </td>
                  <td>
                    <span class="ml-pill">{{ f.modelUsed }}</span>
                  </td>
                </tr>
              } @empty {
                <tr>
                  <td colspan="8" class="empty-cell">
                    {{ loading() ? 'Loading forecasts...' : 'No forecast rows available.' }}
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </section>

      <!-- Stock Anomalies Table -->
      <section class="ml-section-card">
        <div class="ml-section-head">
          <div>
            <h2>Stock Anomalies</h2>
            <p class="ml-section-sub">Unusual per-SKU stock deductions detected asynchronously via RabbitMQ</p>
          </div>
          <input
            type="search"
            class="ml-search-input"
            placeholder="Filter by SKU, product, or reason..."
            [ngModel]="anomalySearch()"
            (ngModelChange)="anomalySearch.set($event)"
            aria-label="Filter stock anomalies"
          />
        </div>

        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>SKU / Product</th>
                <th class="col-num">Movement Delta</th>
                <th class="col-num">Baseline Avg/Day</th>
                <th class="col-num">Anomaly Score</th>
                <th>Reason</th>
                <th>Detected At</th>
              </tr>
            </thead>
            <tbody>
              @for (a of filteredAnomalies(); track a.id) {
                <tr>
                  <td>
                    <div class="ml-sku">{{ a.sku }}</div>
                    <div class="ml-prod-name">{{ a.name }}</div>
                  </td>
                  <td class="col-num mono-cell is-critical">{{ a.movementDelta }}</td>
                  <td class="col-num mono-cell">{{ a.baselineDailyAvg.toFixed(2) }}</td>
                  <td class="col-num">
                    <span class="ml-pill critical">{{ a.anomalyScore.toFixed(2) }}</span>
                  </td>
                  <td>{{ a.reason }}</td>
                  <td class="mono-cell" [title]="a.detectedAt | appDate: 'full'">{{ a.detectedAt | appDate }}</td>
                </tr>
              } @empty {
                <tr>
                  <td colspan="6" class="empty-cell">
                    {{ anomalySearch().trim() ? 'No anomalies match your filter.' : 'No stock anomalies detected yet.' }}
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    </div>
  `,
  styles: `
    .ml-page { display: flex; flex-direction: column; gap: 18px; }
    .ml-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
    .ml-title-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .ml-title-row h1 { margin: 0; font-size: 22px; font-weight: 700; color: #1E1E1E; }
    .ml-subtitle { margin: 4px 0 0; font-size: 13.5px; color: #63636B; }
    .ml-actions { display: flex; align-items: center; gap: 8px; }
    .btn-secondary {
      height: 36px; padding: 0 14px; border-radius: var(--radius-control);
      border: 1px solid var(--border-control); background: #FFF; color: #1E1E1E;
      font-size: 13px; font-weight: 500; cursor: pointer;
    }
    .btn-ml-retrain {
      height: 36px; padding: 0 16px; border-radius: var(--radius-control);
      border: none; background: #FF4D15; color: #FFF;
      font-size: 13px; font-weight: 600; cursor: pointer;
    }
    .btn-secondary:disabled, .btn-ml-retrain:disabled { opacity: 0.5; cursor: not-allowed; }
    .ml-kpi-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px; }
    .ml-kpi-card {
      background: #FFF; border: 1px solid var(--border-card); border-radius: var(--radius-container);
      padding: 16px 18px; display: flex; flex-direction: column; gap: 4px;
    }
    .ml-kpi-label { font-size: 12.5px; font-weight: 600; color: #63636B; }
    .ml-kpi-value { font-family: var(--font-mono); font-size: 24px; font-weight: 700; color: #1E1E1E; }
    .ml-kpi-value.is-critical, .is-critical { color: #FF4D15; }
    .ml-kpi-value.is-watch { color: #D97706; }
    .ml-kpi-value.is-teal { color: #0D9488; }
    .ml-kpi-sub { font-size: 12px; color: #63636B; }
    .ml-section-card {
      background: #FFF; border: 1px solid var(--border-card); border-radius: var(--radius-container);
      padding: 18px 20px;
    }
    .ml-section-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-bottom: 14px; }
    .ml-section-head h2 { margin: 0; font-size: 16px; font-weight: 600; color: #1E1E1E; }
    .ml-section-sub { margin: 2px 0 0; font-size: 12.5px; color: #63636B; }
    .ml-search-input {
      height: 34px; width: 260px; max-width: 100%; padding: 0 10px;
      border-radius: var(--radius-control); border: 1px solid var(--border-control);
      background: #F6F6F6; color: #1E1E1E; font-size: 13px;
    }
    .table-wrap { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; font-size: 14px; }
    th { text-align: left; padding: 10px 12px; font-size: 12.5px; font-weight: 600; color: #63636B; border-bottom: 1px solid var(--border-card); }
    td { padding: 10px 12px; border-bottom: 1px solid var(--divider); vertical-align: middle; color: #1E1E1E; }
    .col-num { text-align: right; }
    .mono-cell { font-family: var(--font-mono); font-size: 13px; }
    .ml-prod-name { font-size: 13px; color: #63636B; }
    .empty-cell { text-align: center; color: #63636B; padding: 24px 12px; }
    @media (max-width: 900px) { .ml-kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  `,
})
export class MlDashboardComponent implements OnInit {
  private readonly api = inject(ApiService);
  readonly auth = inject(AuthService);

  readonly forecasts = signal<InventoryForecastItem[]>([]);
  readonly anomalies = signal<StockAnomalyRecord[]>([]);
  readonly degraded = signal(false);
  readonly loading = signal(false);
  readonly retraining = signal(false);
  readonly anomalySearch = signal('');
  readonly toast = signal<{ type: 'success' | 'error'; message: string } | null>(null);

  readonly criticalCount = computed(
    () => this.forecasts().filter((f) => f.riskLevel === 'CRITICAL').length,
  );
  readonly watchCount = computed(
    () => this.forecasts().filter((f) => f.riskLevel === 'WATCH').length,
  );
  readonly lgbmCount = computed(
    () => this.forecasts().filter((f) => f.modelUsed === 'lightgbm').length,
  );
  readonly fallbackCount = computed(
    () => this.forecasts().length - this.lgbmCount(),
  );

  readonly lastTrainedAt = computed(() => {
    const timestamps = this.forecasts()
      .map((f) => f.updatedAt)
      .filter((t): t is string => Boolean(t))
      .sort();
    return timestamps.length > 0 ? timestamps[timestamps.length - 1] : null;
  });

  readonly sortedForecasts = computed(() => {
    return [...this.forecasts()].sort((a, b) => {
      const aDays = a.daysUntilStockout ?? Number.POSITIVE_INFINITY;
      const bDays = b.daysUntilStockout ?? Number.POSITIVE_INFINITY;
      if (aDays !== bDays) {
        return aDays - bDays;
      }
      return a.currentStock - b.currentStock;
    });
  });

  readonly filteredAnomalies = computed(() => {
    const q = this.anomalySearch().trim().toLowerCase();
    if (!q) {
      return this.anomalies();
    }
    return this.anomalies().filter(
      (a) =>
        a.sku.toLowerCase().includes(q) ||
        a.name.toLowerCase().includes(q) ||
        a.reason.toLowerCase().includes(q),
    );
  });

  ngOnInit(): void {
    void this.loadAll();
  }

  async loadAll(): Promise<void> {
    this.loading.set(true);
    try {
      const [fcRes, anomList] = await Promise.all([
        firstValueFrom(this.api.getMlForecasts()),
        firstValueFrom(this.api.getMlAnomalies(100)),
      ]);
      this.forecasts.set(fcRes.items);
      this.degraded.set(fcRes.degraded);
      this.anomalies.set(anomList);
    } catch (err) {
      this.toast.set({
        type: 'error',
        message:
          err instanceof Error ? err.message : 'Failed to load ML telemetry.',
      });
    } finally {
      this.loading.set(false);
    }
  }

  async retrain(): Promise<void> {
    if (this.retraining()) {
      return;
    }
    this.retraining.set(true);
    this.toast.set(null);
    try {
      const res = await firstValueFrom(this.api.retrainMlModels());
      this.toast.set({
        type: 'success',
        message: `Retrained ${res.productsForecasted} SKU forecasts (${res.lgbmUsed ? 'LightGBM' : 'Rolling Avg'}).`,
      });
      await this.loadAll();
    } catch (err) {
      this.toast.set({
        type: 'error',
        message:
          err instanceof Error ? err.message : 'Failed to retrain ML models.',
      });
    } finally {
      this.retraining.set(false);
    }
  }
}
