import {
  Component,
  OnDestroy,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import {
  DlqMessageItem,
  DlqPeekResult,
  EventFlowStatus,
  Order,
  OrderPriority,
  Product,
  StockAnomalyRecord,
} from '../../core/models/inventory.models';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { InventoryStateService } from '../../core/services/inventory-state.service';
import { AppDatePipe } from '../../shared/pipes/app-date.pipe';
import { InrCurrencyPipe } from '../../shared/pipes/inr-currency.pipe';

interface DraftOrderLine {
  productId: number;
  quantity: number | null;
}

@Component({
  selector: 'app-orders',
  standalone: true,
  imports: [AppDatePipe, InrCurrencyPipe, FormsModule, RouterLink],
  template: `
    <div class="orders-page">
      <div class="page-header">
        <div>
          <h1>Orders</h1>
          <p class="page-subtitle">
            Place customer orders and monitor fulfillment status.
          </p>
        </div>

        <div class="page-actions">
          <div class="filter-tabs" role="tablist" aria-label="Orders view">
            <button
              type="button"
              role="tab"
              class="filter-tab"
              [class.active]="pageTab() === 'orders'"
              [attr.aria-selected]="pageTab() === 'orders'"
              (click)="pageTab.set('orders')"
            >
              Orders
            </button>
            <button
              type="button"
              role="tab"
              class="filter-tab"
              [class.active]="pageTab() === 'system'"
              [attr.aria-selected]="pageTab() === 'system'"
              (click)="pageTab.set('system')"
            >
              System activity
            </button>
          </div>

          <button
            type="button"
            class="btn-secondary"
            (click)="refreshAll()"
            [disabled]="loading()"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M21 12a9 9 0 1 1-2.64-6.36" />
              <polyline points="21 3 21 9 15 9" />
            </svg>
            <span>Refresh</span>
          </button>
        </div>
      </div>

      @if (pageTab() === 'orders') {
      <div class="bento-grid">
        <!-- Left card: Place Order -->
        <section class="bento-card place-order-card">
          <div class="card-header">
            <h2>Place order</h2>
          </div>

          <form (ngSubmit)="submitOrder()" class="order-form">
            <label class="field">
              <span class="field-label">Customer name</span>
              <input
                type="text"
                name="customerName"
                [ngModel]="customerName()"
                (ngModelChange)="customerName.set($event)"
                placeholder="e.g. Acme Robotics Ltd."
                maxlength="150"
                required
              />
            </label>

            <label class="field">
              <span class="field-label">Priority</span>
              <select
                name="priority"
                [ngModel]="priority()"
                (ngModelChange)="priority.set($event)"
              >
                <option value="NORMAL">NORMAL (Standard queue priority)</option>
                <option value="HIGH">HIGH (Expedited fulfillment)</option>
                <option value="URGENT">URGENT (Top priority = 10)</option>
              </select>
            </label>

            <div class="lines-header">
              <span class="field-label">Line items</span>
              <button
                type="button"
                class="btn-ghost"
                (click)="addLine()"
                [disabled]="products().length === 0"
              >
                + Add item
              </button>
            </div>

            <div class="lines-list">
              @for (line of draftLines(); track $index; let idx = $index) {
                <div class="line-item">
                  <div class="line-row">
                    <select
                      [name]="'product-' + idx"
                      [ngModel]="line.productId"
                      (ngModelChange)="updateLineProduct(idx, +$event)"
                      aria-label="Product"
                    >
                      @for (p of products(); track p.id) {
                        <option [value]="p.id">
                          {{ p.name }} ({{ p.sku }})
                        </option>
                      }
                    </select>

                    <input
                      type="number"
                      class="qty-input"
                      [class.invalid]="!isValidQuantity(line.quantity)"
                      min="1"
                      step="1"
                      [name]="'qty-' + idx"
                      [ngModel]="line.quantity"
                      (ngModelChange)="updateLineQuantity(idx, $event)"
                      aria-label="Quantity"
                    />

                    <button
                      type="button"
                      class="remove-btn"
                      title="Remove line"
                      aria-label="Remove line"
                      [disabled]="draftLines().length <= 1"
                      (click)="removeLine(idx)"
                    >
                      &times;
                    </button>
                  </div>
                  @if (productForLine(line.productId); as selectedProduct) {
                    <div class="line-meta">
                      <span>{{ selectedProduct.currentStock }} in stock</span>
                      <span aria-hidden="true">&middot;</span>
                      <span>{{ selectedProduct.unitPrice | inrCurrency }}</span>
                    </div>
                  }
                  @if (!isValidQuantity(line.quantity)) {
                    <p class="line-error" role="alert">Quantity must be at least 1</p>
                  }
                </div>
              }
            </div>

            <div class="order-footer">
              <div class="total-preview">
                <span>Estimated total</span>
                <strong>{{ estimatedTotal() | inrCurrency }}</strong>
              </div>

              <button
                type="submit"
                class="btn-primary"
                [disabled]="submitting() || !canSubmit()"
              >
                {{ submitting() ? 'Submitting...' : 'Place order' }}
              </button>
            </div>

            @if (submitFeedback()) {
              <p class="feedback-msg">{{ submitFeedback() }}</p>
            }
          </form>
        </section>

        <!-- Right card: Recent Orders -->
        <section class="bento-card orders-list-card">
          <div class="card-header">
            <h2>Recent orders</h2>
            <span class="card-tag">{{ orders().length }} shown (latest 50)</span>
          </div>

          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Customer</th>
                  <th>Items</th>
                  <th>Total</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                @if (loading() && orders().length === 0) {
                  <tr>
                    <td colspan="5" class="empty-cell">Loading orders...</td>
                  </tr>
                } @else if (orders().length === 0) {
                  <tr>
                    <td colspan="5" class="empty-cell">
                      No orders placed yet. Submit an order to trigger the RabbitMQ outbox pipeline.
                    </td>
                  </tr>
                } @else {
                  @for (order of orders(); track order.id) {
                    <tr>
                      <td>
                        <div class="order-id-row">
                          <span class="mono-primary">{{ order.orderNumber }}</span>
                          <span
                            class="priority-badge"
                            [class.urgent]="order.priority === 'URGENT'"
                            [class.high]="order.priority === 'HIGH'"
                            [class.normal]="!order.priority || order.priority === 'NORMAL' || order.priority === 'LOW'"
                          >
                            {{ order.priority || 'NORMAL' }}
                          </span>
                        </div>
                        <div class="sub-meta" [title]="order.createdAt | appDate: 'full'">{{ order.createdAt | appDate }}</div>
                      </td>
                      <td>{{ order.customerName }}</td>
                      <td>
                        @for (item of order.items; track item.id) {
                          <div class="item-chip">
                            {{ item.quantity }}&times; {{ item.productName || ('Product #' + item.productId) }}
                          </div>
                        }
                      </td>
                      <td class="amount-cell">{{ order.totalAmount | inrCurrency }}</td>
                      <td>
                        <span
                          class="status-indicator"
                          [class.confirmed]="order.status === 'CONFIRMED'"
                          [class.failed]="order.status === 'FAILED'"
                          [class.pending]="order.status === 'PENDING'"
                        >
                          <span class="status-dot" aria-hidden="true"></span>
                          <span>{{ formatStatus(order.status) }}</span>
                        </span>
                      </td>
                    </tr>
                  }
                }
              </tbody>
            </table>
          </div>
        </section>
      </div>
      } @else {
      <!-- System Activity Tab: Architecture & Event Pipeline Observability -->
      <section class="bento-card pipeline-card">
        <div class="card-header">
          <div>
            <div class="system-title-row">
              <h2>System activity</h2>
              <span class="card-tag">POST /api/orders</span>
            </div>
            <p class="pipeline-sub">
              Transactional Outbox &rarr; RabbitMQ (<code>orders.exchange</code>) &rarr; Inventory &amp; Notification consumers
            </p>
          </div>
          <div class="pipeline-tabs" role="tablist" aria-label="Pipeline streams">
            <button
              type="button"
              role="tab"
              class="filter-tab"
              [class.active]="activeTab() === 'outbox'"
              (click)="activeTab.set('outbox')"
            >
              Outbox ({{ eventFlow().outboxEvents.length }})
            </button>
            <button
              type="button"
              role="tab"
              class="filter-tab"
              [class.active]="activeTab() === 'processed'"
              (click)="activeTab.set('processed')"
            >
              Processed ({{ eventFlow().processedEvents.length }})
            </button>
            <button
              type="button"
              role="tab"
              class="filter-tab"
              [class.active]="activeTab() === 'notifications'"
              (click)="activeTab.set('notifications')"
            >
              Notifications ({{ eventFlow().notifications.length }})
            </button>
            <button
              type="button"
              role="tab"
              class="filter-tab"
              [class.active]="activeTab() === 'anomalies'"
              (click)="activeTab.set('anomalies')"
            >
              Anomalies ({{ anomalies().length }})
            </button>
            @if (isAdmin()) {
              <button
                type="button"
                role="tab"
                class="filter-tab dlq-tab"
                [class.active]="activeTab() === 'dlq'"
                (click)="activeTab.set('dlq')"
              >
                Dead Letter Queue ({{ dlqState().totalCount }})
              </button>
            }
          </div>
        </div>

        <p class="stream-explanation">
          @if (activeTab() === 'outbox') {
            Outbox: rows written transactionally with each order and published to RabbitMQ by OutboxPublisherService (latest 20).
          } @else if (activeTab() === 'processed') {
            Processed: consumer idempotency records written by InventoryConsumer and NotificationConsumer to skip duplicate deliveries (latest 20).
          } @else if (activeTab() === 'notifications') {
            Notifications: order confirmation notifications logged by NotificationConsumer after event processing (latest 20).
          } @else if (activeTab() === 'anomalies') {
            Stock Anomalies: unusual SKU deductions flagged asynchronously by the ML IsolationForest / Z-score consumer on <code>orders.fanout</code>.
            <a routerLink="/ml" style="color: #FF4D15; font-weight: 600; margin-left: 6px;">Open ML Intelligence &rarr;</a>
          } @else {
            Dead Letter Queue: poison or expired messages sitting in <code>orders.dlq</code>. Admins can inspect payloads, replay back to <code>orders.exchange</code>, or discard.
          }
        </p>

        @if (activeTab() === 'dlq' && isAdmin()) {
          <div class="dlq-toolbar">
            <div class="dlq-toolbar-meta">
              <span class="card-tag">Queue: orders.dlq</span>
              <span class="sub-meta">{{ dlqState().totalCount }} message(s) in queue</span>
            </div>
            <div class="dlq-toolbar-actions">
              <button
                type="button"
                class="btn-secondary"
                (click)="refreshDlq()"
                [disabled]="dlqLoading() || dlqBusy()"
              >
                {{ dlqLoading() ? 'Refreshing...' : 'Refresh' }}
              </button>
              <button
                type="button"
                class="btn-primary"
                (click)="replayAllDlq()"
                [disabled]="dlqState().totalCount === 0 || dlqBusy()"
              >
                {{ dlqBusy() ? 'Working...' : 'Replay All' }}
              </button>
            </div>
          </div>

          @if (dlqToast(); as toast) {
            <div
              class="dlq-toast"
              [class.error]="toast.type === 'error'"
              [class.success]="toast.type === 'success'"
              role="status"
            >
              <span>{{ toast.message }}</span>
              <button
                type="button"
                class="toast-close"
                aria-label="Dismiss message"
                (click)="dlqToast.set(null)"
              >
                &times;
              </button>
            </div>
          }
        }

        <div class="table-wrap">
          @if (activeTab() === 'outbox') {
            <table>
              <thead>
                <tr>
                  <th>Event ID</th>
                  <th>Type / Routing</th>
                  <th>Status</th>
                  <th>Attempts</th>
                  <th>Published / Created at</th>
                </tr>
              </thead>
              <tbody>
                @for (ev of eventFlow().outboxEvents; track ev.id) {
                  <tr>
                    <td class="mono-primary">{{ ev.eventId.slice(0, 8) }}&hellip;</td>
                    <td>
                      <span class="mono-primary">{{ ev.eventType }}</span>
                      <span class="sub-meta"> ({{ ev.routingKey }})</span>
                    </td>
                    <td>
                      <span
                        class="status-indicator"
                        [class.confirmed]="ev.status === 'PUBLISHED'"
                        [class.failed]="ev.status === 'FAILED'"
                        [class.pending]="ev.status === 'PENDING'"
                      >
                        <span class="status-dot" aria-hidden="true"></span>
                        <span>{{ formatStatus(ev.status) }}</span>
                      </span>
                    </td>
                    <td class="mono-primary">{{ ev.attempts }}</td>
                    <td class="sub-meta" [title]="(ev.publishedAt || ev.createdAt) | appDate: 'full'">{{ (ev.publishedAt || ev.createdAt) | appDate }}</td>
                  </tr>
                } @empty {
                  <tr>
                    <td colspan="5" class="empty-cell">No outbox events recorded yet.</td>
                  </tr>
                }
              </tbody>
            </table>
          } @else if (activeTab() === 'processed') {
            <table>
              <thead>
                <tr>
                  <th>Consumer</th>
                  <th>Event ID</th>
                  <th>Processed at</th>
                </tr>
              </thead>
              <tbody>
                @for (pe of eventFlow().processedEvents; track pe.id) {
                  <tr>
                    <td class="mono-primary">{{ pe.consumerName }}</td>
                    <td class="mono-primary">{{ pe.eventId }}</td>
                    <td class="sub-meta" [title]="pe.processedAt | appDate: 'full'">{{ pe.processedAt | appDate }}</td>
                  </tr>
                } @empty {
                  <tr>
                    <td colspan="3" class="empty-cell">No processed consumer events yet.</td>
                  </tr>
                }
              </tbody>
            </table>
          } @else if (activeTab() === 'notifications') {
            <table>
              <thead>
                <tr>
                  <th>Order ID</th>
                  <th>Channel</th>
                  <th>Message</th>
                  <th>Status</th>
                  <th>Sent at</th>
                </tr>
              </thead>
              <tbody>
                @for (n of eventFlow().notifications; track n.id) {
                  <tr>
                    <td class="mono-primary">#{{ n.orderId }}</td>
                    <td>{{ n.channel }}</td>
                    <td>{{ n.message }}</td>
                    <td>
                      <span class="status-indicator confirmed">
                        <span class="status-dot" aria-hidden="true"></span>
                        <span>{{ formatStatus(n.status) }}</span>
                      </span>
                    </td>
                    <td class="sub-meta" [title]="n.createdAt | appDate: 'full'">{{ n.createdAt | appDate }}</td>
                  </tr>
                } @empty {
                  <tr>
                    <td colspan="5" class="empty-cell">No notifications logged yet.</td>
                  </tr>
                }
              </tbody>
            </table>
          } @else if (activeTab() === 'anomalies') {
            <table>
              <thead>
                <tr>
                  <th>SKU / Product</th>
                  <th>Delta</th>
                  <th>Baseline Avg</th>
                  <th>Score</th>
                  <th>Reason</th>
                  <th>Detected at</th>
                </tr>
              </thead>
              <tbody>
                @for (a of anomalies(); track a.id) {
                  <tr>
                    <td>
                      <div class="mono-primary">{{ a.sku }}</div>
                      <div class="sub-meta">{{ a.name }}</div>
                    </td>
                    <td class="mono-primary">{{ a.movementDelta }}</td>
                    <td class="mono-primary">{{ a.baselineDailyAvg }} / day</td>
                    <td>
                      <span class="reason-badge rejected">{{ a.anomalyScore.toFixed(2) }}</span>
                    </td>
                    <td>{{ a.reason }}</td>
                    <td class="sub-meta" [title]="a.detectedAt | appDate: 'full'">{{ a.detectedAt | appDate }}</td>
                  </tr>
                } @empty {
                  <tr>
                    <td colspan="6" class="empty-cell">No stock anomalies detected yet.</td>
                  </tr>
                }
              </tbody>
            </table>
          } @else if (activeTab() === 'dlq' && isAdmin()) {
            <table>
              <thead>
                <tr>
                  <th>Event ID / Order #</th>
                  <th>Routing Key</th>
                  <th>Retries</th>
                  <th>Reason</th>
                  <th>Payload</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                @for (msg of dlqState().items; track msg.index + '-' + (msg.eventId || msg.messageId || 'msg')) {
                  <tr>
                    <td>
                      <div class="mono-primary">
                        {{ (msg.eventId || msg.messageId || 'N/A').slice(0, 12) }}@if ((msg.eventId || msg.messageId || '').length > 12) {&hellip;}
                      </div>
                      @if (dlqOrderNumber(msg); as orderNo) {
                        <div class="sub-meta">
                          {{ orderNo }}
                          @if (dlqOrderTotal(msg) !== null) {
                            <span> &middot; {{ dlqOrderTotal(msg)! | inrCurrency }}</span>
                          }
                        </div>
                      }
                      @if (msg.enqueuedAt) {
                        <div class="sub-meta" [title]="msg.enqueuedAt | appDate: 'full'">
                          {{ msg.enqueuedAt | appDate }}
                        </div>
                      }
                    </td>
                    <td>
                      <span class="mono-primary">{{ msg.originalRoutingKey }}</span>
                      @if (msg.lastError) {
                        <div class="dlq-last-error" [title]="msg.lastError">
                          {{ msg.lastError }}
                        </div>
                      }
                    </td>
                    <td>
                      <span class="retry-pill">{{ msg.retryCount }} / 3</span>
                    </td>
                    <td>
                      <span
                        class="reason-badge"
                        [class.expired]="msg.reason === 'expired'"
                        [class.rejected]="msg.reason === 'rejected'"
                      >
                        {{ msg.reason || 'unknown' }}
                      </span>
                    </td>
                    <td>
                      <button
                        type="button"
                        class="btn-ghost"
                        (click)="togglePayload(msg.index)"
                      >
                        {{ isPayloadExpanded(msg.index) ? 'Hide JSON' : 'View JSON' }}
                      </button>
                    </td>
                    <td>
                      <div class="dlq-row-actions">
                        <button
                          type="button"
                          class="btn-dlq-replay"
                          (click)="replayDlqMessage(msg)"
                          [disabled]="dlqBusy() || !(msg.eventId || msg.messageId)"
                        >
                          Replay
                        </button>
                        <button
                          type="button"
                          class="btn-dlq-discard"
                          (click)="discardDlqMessage(msg)"
                          [disabled]="dlqBusy() || !(msg.eventId || msg.messageId)"
                        >
                          Discard
                        </button>
                      </div>
                    </td>
                  </tr>
                  @if (isPayloadExpanded(msg.index)) {
                    <tr class="payload-row">
                      <td colspan="6">
                        <pre class="json-viewer">{{ formatJson(msg.payload) }}</pre>
                      </td>
                    </tr>
                  }
                } @empty {
                  <tr>
                    <td colspan="6" class="empty-cell">
                      Dead Letter Queue (orders.dlq) is empty.
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          }
        </div>
      </section>
      }
    </div>
  `,
  styles: `
    .orders-page {
      display: flex;
      flex-direction: column;
      gap: 18px;
    }

    .page-header {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 16px;
      flex-wrap: wrap;
    }

    .page-header h1 {
      margin: 0;
      font-size: 22px;
      font-weight: 700;
      color: var(--text-primary);
      letter-spacing: -0.02em;
    }

    .page-subtitle {
      margin: 4px 0 0;
      font-size: 13.5px;
      color: var(--text-secondary);
    }

    .page-subtitle code {
      font-family: var(--font-mono);
      font-size: 12px;
      background: var(--surface-white);
      border: 1px solid var(--border-card);
      padding: 1px 6px;
      border-radius: var(--radius-badge);
    }

    .page-actions {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }

    .system-title-row {
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .stream-explanation {
      margin: 0 0 12px;
      font-size: 13px;
      color: var(--muted);
    }

    .bento-grid {
      display: grid;
      grid-template-columns: minmax(320px, 420px) minmax(0, 1fr);
      gap: 16px;
      align-items: start;
    }

    .bento-card {
      background: var(--surface-white);
      border: 1px solid var(--border-card);
      border-radius: var(--radius-container);
      padding: 18px 20px;
      min-width: 0;
    }

    .card-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 14px;
      flex-wrap: wrap;
    }

    .card-header h2 {
      margin: 0;
      font-size: 16px;
      font-weight: 600;
      color: var(--text-primary);
    }

    .pipeline-sub {
      margin: 2px 0 0;
      font-size: 12.5px;
      color: var(--text-secondary);
    }

    .card-tag {
      font-family: var(--font-mono);
      font-size: 11.5px;
      color: var(--text-secondary);
      background: var(--surface-subtle);
      border: 1px solid var(--border-card);
      border-radius: var(--radius-badge);
      padding: 2px 8px;
    }

    .order-form {
      display: flex;
      flex-direction: column;
      gap: 12px;
      min-width: 0;
    }

    .field {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .field-label {
      font-size: 12.5px;
      font-weight: 600;
      color: var(--text-secondary);
    }

    .field input,
    .field select,
    .line-row select,
    .qty-input {
      height: 38px;
      padding: 0 10px;
      border-radius: var(--radius-control);
      border: 1px solid var(--border-control);
      background: var(--surface-white);
      color: var(--text-primary);
      font-size: 13.5px;
    }

    .lines-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
    }

    .lines-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .line-item {
      display: flex;
      flex-direction: column;
      gap: 4px;
      min-width: 0;
    }

    .line-row {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 72px 32px;
      gap: 8px;
      align-items: center;
      width: 100%;
      min-width: 0;
    }

    .line-row select {
      width: 100%;
      min-width: 0;
      max-width: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .line-meta {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 14px;
      color: var(--text-secondary);
      font-variant-numeric: tabular-nums;
    }

    .qty-input {
      width: 100%;
      min-width: 0;
    }

    .qty-input.invalid {
      border-color: #dc2626;
      background: #fef2f2;
    }

    .line-error {
      margin: -2px 0 4px;
      font-size: 12px;
      font-weight: 500;
      color: #dc2626;
    }

    .remove-btn {
      height: 38px;
      border-radius: var(--radius-control);
      border: 1px solid var(--border-control);
      background: var(--surface-subtle);
      color: var(--text-secondary);
      font-size: 16px;
      cursor: pointer;
    }

    .remove-btn:disabled {
      opacity: 0.4;
      cursor: not-allowed;
    }

    .order-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding-top: 10px;
      border-top: 1px solid var(--divider);
    }

    .total-preview {
      display: flex;
      flex-direction: column;
      font-size: 12px;
      color: var(--text-secondary);
    }

    .total-preview strong {
      font-family: var(--font-mono);
      font-size: 17px;
      color: var(--text-primary);
    }

    .btn-primary {
      height: 38px;
      padding: 0 18px;
      border-radius: var(--radius-control);
      border: none;
      background: var(--brand-text);
      color: var(--text-inverse);
      font-size: 13.5px;
      font-weight: 600;
      cursor: pointer;
    }

    .btn-primary:hover:not(:disabled) {
      background: var(--brand-hover);
    }

    .btn-primary:disabled {
      opacity: 0.55;
      cursor: not-allowed;
    }

    .btn-secondary {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      height: 36px;
      padding: 0 12px;
      border-radius: var(--radius-control);
      border: 1px solid var(--border-control);
      background: var(--surface-white);
      color: var(--text-primary);
      font-size: 13px;
      font-weight: 500;
      cursor: pointer;
    }

    .btn-secondary svg {
      width: 15px;
      height: 15px;
    }

    .btn-ghost {
      background: transparent;
      border: none;
      color: var(--brand-text);
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
      padding: 2px 4px;
    }

    .feedback-msg {
      margin: 0;
      padding: 8px 10px;
      border-radius: var(--radius-control);
      background: var(--surface-subtle);
      border: 1px solid var(--border-card);
      font-size: 12.5px;
      color: var(--text-primary);
    }

    .pipeline-tabs {
      display: flex;
      gap: 6px;
      flex-wrap: wrap;
    }

    .filter-tab {
      height: 32px;
      padding: 0 12px;
      border-radius: var(--radius-control);
      border: 1px solid var(--border-card);
      background: var(--surface-subtle);
      color: var(--text-secondary);
      font-size: 12.5px;
      font-weight: 500;
      cursor: pointer;
    }

    .filter-tab.active {
      background: var(--surface-white);
      color: var(--brand-text);
      border-color: var(--border-card);
      font-weight: 600;
      box-shadow: inset 0 -2px 0 var(--brand);
    }

    .table-wrap {
      overflow-x: auto;
    }

    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 16px;
    }

    th {
      text-align: left;
      padding: 10px 12px;
      font-size: 14px;
      font-weight: 600;
      color: var(--text-secondary);
      border-bottom: 1px solid var(--border-card);
    }

    td {
      padding: 12px;
      border-bottom: 1px solid var(--divider);
      vertical-align: top;
      color: var(--text-primary);
    }

    .mono-primary {
      font-family: var(--font-mono);
      font-size: 14px;
      font-weight: 600;
    }

    .amount-cell {
      font-family: var(--font-sans);
      font-size: 16px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }

    .sub-meta {
      font-size: 14px;
      color: var(--text-secondary);
    }

    .item-chip {
      font-size: 15px;
      line-height: 1.4;
    }

    .order-id-row {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }

    .priority-badge {
      display: inline-block;
      padding: 1px 6px;
      border-radius: var(--radius-badge);
      font-family: var(--font-mono);
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.02em;
    }

    .priority-badge.normal {
      background: #F6F6F6;
      color: #1E1E1E;
      border: 1px solid #E5E7EB;
    }

    .priority-badge.high {
      background: #1E1E1E;
      color: #FFFFFF;
    }

    .priority-badge.urgent {
      background: var(--danger);
      color: #FFFFFF;
    }

    .status-indicator {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 13px;
      font-weight: 500;
      white-space: nowrap;
    }

    .status-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      flex-shrink: 0;
    }

    .status-indicator.pending {
      color: var(--status-warn);
    }

    .status-indicator.pending .status-dot {
      background-color: #D97706;
    }

    .status-indicator.confirmed {
      color: var(--status-ok);
    }

    .status-indicator.confirmed .status-dot {
      background-color: #047857;
    }

    .status-indicator.failed {
      color: var(--danger);
      font-weight: 600;
    }

    .status-indicator.failed .status-dot {
      background-color: var(--danger);
    }

    .empty-cell {
      text-align: center;
      color: var(--text-secondary);
      padding: 28px 12px;
    }

    @media (max-width: 960px) {
      .bento-grid {
        grid-template-columns: 1fr;
      }
    }
  `,
})
export class OrdersComponent implements OnInit, OnDestroy {
  private readonly api = inject(ApiService);
  private readonly authService = inject(AuthService);
  private readonly state = inject(InventoryStateService);

  readonly isAdmin = computed(() =>
    this.authService.roles().includes('admin'),
  );

  readonly products = signal<Product[]>([]);
  readonly orders = signal<Order[]>([]);
  readonly eventFlow = signal<EventFlowStatus>({
    outboxEvents: [],
    processedEvents: [],
    notifications: [],
  });
  readonly dlqState = signal<DlqPeekResult>({
    items: [],
    totalCount: 0,
  });
  readonly anomalies = signal<StockAnomalyRecord[]>([]);

  readonly customerName = signal('');
  readonly priority = signal<OrderPriority>('NORMAL');
  readonly draftLines = signal<DraftOrderLine[]>([]);
  readonly loading = signal(false);
  readonly submitting = signal(false);
  readonly submitFeedback = signal<string | null>(null);
  readonly pageTab = signal<'orders' | 'system'>('orders');
  readonly activeTab = signal<'outbox' | 'processed' | 'notifications' | 'anomalies' | 'dlq'>('outbox');
  readonly dlqLoading = signal(false);
  readonly dlqBusy = signal(false);
  readonly dlqToast = signal<{ type: 'success' | 'error'; message: string } | null>(null);
  readonly expandedPayloadIndices = signal<Set<number>>(new Set());

  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private submitInFlight = false;

  readonly estimatedTotal = computed(() => {
    const productMap = new Map(this.products().map((p) => [p.id, p]));
    return this.draftLines().reduce((sum, line) => {
      const product = productMap.get(line.productId);
      const price = product ? Number(product.unitPrice) : 0;
      const qty = this.isValidQuantity(line.quantity) ? Number(line.quantity) : 0;
      return sum + price * qty;
    }, 0);
  });

  readonly canSubmit = computed(() => {
    return (
      this.customerName().trim().length > 0 &&
      this.draftLines().length > 0 &&
      this.draftLines().every(
        (l) => l.productId > 0 && this.isValidQuantity(l.quantity),
      )
    );
  });

  isValidQuantity(quantity: number | null): boolean {
    return quantity !== null && Number.isInteger(quantity) && quantity >= 1;
  }

  productForLine(productId: number): Product | undefined {
    return this.products().find((p) => p.id === Number(productId));
  }

  formatStatus(status: string): string {
    if (!status) return '';
    return status.charAt(0).toUpperCase() + status.slice(1).toLowerCase();
  }

  async ngOnInit(): Promise<void> {
    await this.loadProducts();
    await this.refreshAll();
    this.pollTimer = setInterval(() => {
      void this.refreshAll(true);
    }, 3000);
  }

  ngOnDestroy(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  private async loadProducts(): Promise<void> {
    const page = await firstValueFrom(this.api.getProducts('', 100, 0));
    this.products.set(page.items);
    if (page.items.length > 0 && this.draftLines().length === 0) {
      this.draftLines.set([{ productId: page.items[0].id, quantity: 1 }]);
    }
  }

  async refreshAll(silent = false): Promise<void> {
    if (!silent) {
      this.loading.set(true);
    }
    try {
      const [ordersList, flow, anomalyList] = await Promise.all([
        firstValueFrom(this.api.getOrders(50)),
        firstValueFrom(this.api.getOrderEventFlowStatus(20)),
        firstValueFrom(this.api.getMlAnomalies(50)).catch(() => [] as StockAnomalyRecord[]),
      ]);
      this.orders.set(ordersList);
      this.eventFlow.set(flow);
      this.anomalies.set(anomalyList);

      if (this.isAdmin()) {
        await this.refreshDlq(true);
      }
    } finally {
      if (!silent) {
        this.loading.set(false);
      }
    }
  }

  async refreshDlq(silent = false): Promise<void> {
    if (!this.isAdmin()) {
      return;
    }
    if (!silent) {
      this.dlqLoading.set(true);
    }
    try {
      const res = await firstValueFrom(this.api.getDlqMessages(50));
      this.dlqState.set(res);
    } catch (err) {
      if (!silent) {
        this.dlqToast.set({
          type: 'error',
          message:
            err instanceof Error
              ? err.message
              : 'Failed to inspect Dead Letter Queue.',
        });
      }
    } finally {
      if (!silent) {
        this.dlqLoading.set(false);
      }
    }
  }

  togglePayload(index: number): void {
    this.expandedPayloadIndices.update((prev) => {
      const next = new Set(prev);
      if (next.has(index)) {
        next.delete(index);
      } else {
        next.add(index);
      }
      return next;
    });
  }

  isPayloadExpanded(index: number): boolean {
    return this.expandedPayloadIndices().has(index);
  }

  formatJson(payload: unknown): string {
    try {
      return JSON.stringify(payload, null, 2);
    } catch {
      return String(payload);
    }
  }

  dlqOrderNumber(msg: DlqMessageItem): string | null {
    if (
      msg.payload &&
      typeof msg.payload === 'object' &&
      'data' in msg.payload
    ) {
      const data = (msg.payload as { data?: { orderNumber?: unknown } }).data;
      if (data && typeof data.orderNumber === 'string') {
        return data.orderNumber;
      }
    }
    return null;
  }

  dlqOrderTotal(msg: DlqMessageItem): number | null {
    if (
      msg.payload &&
      typeof msg.payload === 'object' &&
      'data' in msg.payload
    ) {
      const data = (msg.payload as { data?: { totalAmount?: unknown } }).data;
      if (data && typeof data.totalAmount === 'number') {
        return data.totalAmount;
      }
    }
    return null;
  }

  async replayDlqMessage(msg: DlqMessageItem): Promise<void> {
    const eventId = msg.eventId ?? msg.messageId;
    if (!eventId || this.dlqBusy()) {
      return;
    }
    this.dlqBusy.set(true);
    this.dlqToast.set(null);
    try {
      const res = await firstValueFrom(this.api.replayDlq({ eventId }));
      this.expandedPayloadIndices.set(new Set());
      this.dlqToast.set({
        type: 'success',
        message: `Replayed ${res.replayed} message(s) to orders.exchange. ${res.remaining} remaining in DLQ.`,
      });
      await this.refreshAll(true);
    } catch (err) {
      this.dlqToast.set({
        type: 'error',
        message:
          err instanceof Error ? err.message : 'Failed to replay DLQ message.',
      });
    } finally {
      this.dlqBusy.set(false);
    }
  }

  async replayAllDlq(): Promise<void> {
    if (this.dlqBusy() || this.dlqState().totalCount === 0) {
      return;
    }
    this.dlqBusy.set(true);
    this.dlqToast.set(null);
    try {
      const res = await firstValueFrom(
        this.api.replayDlq({ replayAll: true }),
      );
      this.expandedPayloadIndices.set(new Set());
      this.dlqToast.set({
        type: 'success',
        message: `Replayed ${res.replayed} message(s) back to orders.exchange. ${res.remaining} remaining in DLQ.`,
      });
      await this.refreshAll(true);
    } catch (err) {
      this.dlqToast.set({
        type: 'error',
        message:
          err instanceof Error ? err.message : 'Failed to replay DLQ messages.',
      });
    } finally {
      this.dlqBusy.set(false);
    }
  }

  async discardDlqMessage(msg: DlqMessageItem): Promise<void> {
    const eventId = msg.eventId ?? msg.messageId;
    if (!eventId || this.dlqBusy()) {
      return;
    }
    this.dlqBusy.set(true);
    this.dlqToast.set(null);
    try {
      const res = await firstValueFrom(this.api.discardDlq({ eventId }));
      this.expandedPayloadIndices.set(new Set());
      this.dlqToast.set({
        type: 'success',
        message: `Discarded ${res.discarded} message(s) from orders.dlq. ${res.remaining} remaining.`,
      });
      await this.refreshAll(true);
    } catch (err) {
      this.dlqToast.set({
        type: 'error',
        message:
          err instanceof Error ? err.message : 'Failed to discard DLQ message.',
      });
    } finally {
      this.dlqBusy.set(false);
    }
  }

  addLine(): void {
    const firstId = this.products()[0]?.id ?? 0;
    if (!firstId) {
      return;
    }
    this.draftLines.update((lines) => [
      ...lines,
      { productId: firstId, quantity: 1 },
    ]);
  }

  removeLine(index: number): void {
    if (this.draftLines().length <= 1) {
      return;
    }
    this.draftLines.update((lines) => lines.filter((_, i) => i !== index));
  }

  updateLineProduct(index: number, productId: number): void {
    this.draftLines.update((lines) =>
      lines.map((l, i) => (i === index ? { ...l, productId } : l)),
    );
  }

  updateLineQuantity(index: number, raw: number | string | null): void {
    const parsed =
      raw === '' || raw === null || raw === undefined ? null : Number(raw);
    const nextQty = parsed !== null && Number.isNaN(parsed) ? null : parsed;
    this.draftLines.update((lines) =>
      lines.map((l, i) => (i === index ? { ...l, quantity: nextQty } : l)),
    );
  }

  async submitOrder(): Promise<void> {
    if (this.submitInFlight || !this.canSubmit() || this.submitting()) {
      return;
    }
    this.submitInFlight = true;
    this.submitting.set(true);
    this.submitFeedback.set(null);

    try {
      const created = await firstValueFrom(
        this.api.createOrder({
          customerName: this.customerName().trim(),
          priority: this.priority(),
          items: this.draftLines().map((l) => ({
            productId: l.productId,
            quantity: Number(l.quantity),
          })),
        }),
      );
      this.customerName.set('');
      this.priority.set('NORMAL');
      this.submitFeedback.set(
        `Order ${created.orderNumber} (${created.priority ?? 'NORMAL'}) created (PENDING). OutboxPublisher will dispatch to RabbitMQ.`,
      );
      await this.refreshAll(true);
      await this.state.loadDashboardData();
    } finally {
      this.submitInFlight = false;
      this.submitting.set(false);
    }
  }
}
