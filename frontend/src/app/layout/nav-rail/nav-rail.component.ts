import { Component, HostListener, inject, signal } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { InventoryStateService } from '../../core/services/inventory-state.service';

@Component({
  selector: 'app-nav-rail',
  standalone: true,
  imports: [RouterLink, RouterLinkActive],
  template: `
    <aside class="nav-rail" aria-label="Primary navigation">
      <a routerLink="/" class="brand-lockup" title="Techvisk Inventory">
        <span class="brand-mark">TV</span>
        <span class="brand-text">
          <span class="brand-name">Techvisk</span>
          <span class="brand-sub">Inventory</span>
        </span>
      </a>

      <div class="nav-section">
        <span class="nav-group-label">Workspace</span>
        <nav class="nav-list">
          <a
            routerLink="/"
            routerLinkActive="active"
            [routerLinkActiveOptions]="{ exact: true }"
            class="nav-item"
            title="Overview"
            aria-label="Overview"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
              <rect x="3" y="3" width="7" height="7" rx="1.5" />
              <rect x="14" y="3" width="7" height="7" rx="1.5" />
              <rect x="3" y="14" width="7" height="7" rx="1.5" />
              <rect x="14" y="14" width="7" height="7" rx="1.5" />
            </svg>
            <span class="nav-label">Overview</span>
            @if (state.summary().lowStockAlerts > 0) {
              <span class="nav-badge warn" title="Low stock items">
                {{ state.summary().lowStockAlerts }}
              </span>
            }
          </a>

          <a
            routerLink="/products"
            routerLinkActive="active"
            class="nav-item"
            title="Products"
            aria-label="Products"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
              <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
              <path d="m3.3 7 8.7 5 8.7-5" />
              <path d="M12 22V12" />
            </svg>
            <span class="nav-label">Products</span>
            @if (state.summary().totalProducts > 0) {
              <span class="nav-badge">{{ state.summary().totalProducts }}</span>
            }
          </a>

          <a
            routerLink="/categories"
            routerLinkActive="active"
            class="nav-item"
            title="Categories"
            aria-label="Categories"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
              <path d="M20.59 13.41 13.42 20.58a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82Z" />
              <line x1="7" y1="7" x2="7.01" y2="7" />
            </svg>
            <span class="nav-label">Categories</span>
            @if (state.summary().totalCategories > 0) {
              <span class="nav-badge">{{ state.summary().totalCategories }}</span>
            }
          </a>

          <a
            routerLink="/orders"
            routerLinkActive="active"
            class="nav-item"
            title="Orders"
            aria-label="Orders"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
              <circle cx="9" cy="20" r="1.5" />
              <circle cx="18" cy="20" r="1.5" />
              <path d="M2 3h3l2.4 11.2a2 2 0 0 0 2 1.6h8.7a2 2 0 0 0 1.9-1.5L22 7H6" />
            </svg>
            <span class="nav-label">Orders</span>
          </a>

          <a
            routerLink="/ml"
            routerLinkActive="active"
            class="nav-item"
            title="Intelligence"
            aria-label="Intelligence"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
              <path d="M3 3v18h18" />
              <path d="m19 9-5 5-4-4-3 3" />
            </svg>
            <span class="nav-label">Intelligence</span>
          </a>
        </nav>
      </div>

      <div class="nav-section">
        <span class="nav-group-label">Audit</span>
        <nav class="nav-list">
          <a
            routerLink="/stock-logs"
            routerLinkActive="active"
            class="nav-item"
            title="Stock ledger"
            aria-label="Stock ledger"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
              <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" />
              <rect x="9" y="3" width="6" height="4" rx="1" />
              <path d="M9 12h6" />
              <path d="M9 16h6" />
            </svg>
            <span class="nav-label">Stock ledger</span>
          </a>
        </nav>
      </div>

      <div class="nav-footer">
        <button
          type="button"
          class="utility-btn"
          title="Keyboard shortcuts & guide"
          aria-label="Usage guide"
          (click)="openInfoModal('help')"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
            <circle cx="12" cy="12" r="10" />
            <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
            <line x1="12" y1="17" x2="12.01" y2="17" />
          </svg>
          <span class="nav-label">Shortcuts &amp; guide</span>
        </button>

        <button
          type="button"
          class="utility-btn"
          title="Alert rules"
          aria-label="Alert rules"
          (click)="openInfoModal('settings')"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
          </svg>
          <span class="nav-label">Alert rules</span>
        </button>
      </div>
    </aside>

    @if (infoModal()) {
      <div class="info-backdrop" (click)="closeInfoModal()">
        <div
          class="info-card"
          role="dialog"
          aria-modal="true"
          (click)="$event.stopPropagation()"
        >
          @if (infoModal() === 'help') {
            <h3>Shortcuts &amp; operating guide</h3>
            <ul>
              <li>Press <kbd>/</kbd> anywhere to focus product/SKU search; press <kbd>Esc</kbd> to clear or close dialogs.</li>
              <li>Use the inline <strong>&minus;</strong> and <strong>+</strong> steppers for 1-unit adjustments, or click <strong>Adjust</strong> on any row to enter a custom delta and reason.</li>
              <li>Click any KPI metric in the overview strip to filter the inventory table immediately.</li>
              <li>Categories with assigned products and SKUs with ledger history cannot be deleted.</li>
            </ul>
          } @else {
            <h3>Alert rules</h3>
            <div class="settings-row">
              <span>Low stock threshold</span>
              <strong>&le; 5 units</strong>
            </div>
            <div class="settings-row">
              <span>Out of stock threshold</span>
              <strong>0 units</strong>
            </div>
            <p class="settings-note">
              Low-stock alerts are calculated automatically by the backend across all active SKUs.
            </p>
          }
          <button type="button" class="close-btn" (click)="closeInfoModal()">
            Done
          </button>
        </div>
      </div>
    }
  `,
  styles: `
    .nav-rail {
      width: 224px;
      min-width: 224px;
      height: 100vh;
      position: sticky;
      top: 0;
      display: flex;
      flex-direction: column;
      padding: 14px 12px 18px;
      background-color: var(--surface-white);
      border-right: 1px solid var(--border-card);
    }

    .brand-lockup {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 4px 8px 14px;
      margin-bottom: 12px;
      border-bottom: 1px solid var(--divider);
      text-decoration: none;
      color: var(--text-primary);
    }

    .brand-mark {
      width: 32px;
      height: 32px;
      border-radius: var(--radius-control);
      background-color: var(--surface-orange);
      color: var(--text-inverse);
      display: flex;
      align-items: center;
      justify-content: center;
      font-family: var(--font-mono);
      font-weight: 700;
      font-size: 12px;
      letter-spacing: -0.02em;
      flex-shrink: 0;
    }

    .brand-text {
      display: flex;
      flex-direction: column;
      line-height: 1.2;
    }

    .brand-name {
      font-size: 14px;
      font-weight: 700;
      letter-spacing: -0.01em;
    }

    .brand-sub {
      font-size: 11.5px;
      color: var(--text-secondary);
      font-weight: 500;
    }

    .nav-section {
      display: flex;
      flex-direction: column;
      gap: 4px;
      margin-bottom: 16px;
    }

    .nav-group-label {
      padding: 0 10px;
      font-size: 11.5px;
      font-weight: 500;
      color: var(--text-muted);
    }

    .nav-list {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .nav-item,
    .utility-btn {
      display: flex;
      align-items: center;
      gap: 10px;
      height: 36px;
      padding: 0 10px;
      border-radius: var(--radius-control);
      border: 1px solid transparent;
      background: transparent;
      color: var(--text-secondary);
      font-size: 13.5px;
      font-weight: 500;
      text-decoration: none;
      cursor: pointer;
      width: 100%;
      text-align: left;
      transition: background-color 0.12s ease, color 0.12s ease;
    }

    .nav-item svg,
    .utility-btn svg {
      width: 17px;
      height: 17px;
      flex-shrink: 0;
    }

    .nav-label {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .nav-badge {
      font-family: var(--font-mono);
      font-size: 11px;
      font-weight: 600;
      padding: 1px 6px;
      border-radius: var(--radius-badge);
      background-color: var(--surface-subtle);
      color: var(--text-secondary);
      font-variant-numeric: tabular-nums;
    }

    .nav-badge.warn {
      background-color: var(--status-warn-bg);
      color: var(--status-warn);
    }

    .nav-item:hover,
    .utility-btn:hover {
      background-color: var(--surface-subtle);
      color: var(--text-primary);
    }

    .nav-item.active {
      background-color: var(--brand-soft);
      color: var(--brand-text);
      font-weight: 600;
      box-shadow: inset 3px 0 0 var(--brand);
    }

    .nav-item.active .nav-badge:not(.warn) {
      background-color: rgba(194, 55, 10, 0.12);
      color: var(--brand-text);
    }

    .nav-footer {
      margin-top: auto;
      padding-top: 12px;
      border-top: 1px solid var(--divider);
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .info-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(17, 19, 24, 0.45);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 50;
      padding: 16px;
    }

    .info-card {
      background: var(--surface-white);
      border: 1px solid var(--border-card);
      border-radius: var(--radius-overlay);
      padding: 26px 28px;
      width: 100%;
      max-width: 500px;
      box-shadow: 0 16px 40px rgba(24, 24, 27, 0.14);
    }

    .info-card h3 {
      margin: 0 0 14px;
      font-size: 18px;
      font-weight: 600;
      color: var(--text-primary);
    }

    .info-card ul {
      margin: 0 0 20px;
      padding-left: 20px;
      color: var(--text-secondary);
      font-size: 14.5px;
      line-height: 1.65;
    }

    .info-card li + li {
      margin-top: 6px;
    }

    .info-card kbd {
      display: inline-block;
      padding: 1px 5px;
      border-radius: var(--radius-badge);
      border: 1px solid var(--border-control);
      background: var(--surface-subtle);
      font-family: var(--font-mono);
      font-size: 11.5px;
      color: var(--text-primary);
    }

    .settings-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 10px 12px;
      background: var(--surface-subtle);
      border: 1px solid var(--border-card);
      border-radius: var(--radius-control);
      margin: 0 0 8px;
      font-size: 13.5px;
    }

    .settings-row strong {
      font-family: var(--font-mono);
      font-size: 13px;
    }

    .settings-note {
      font-size: 13px;
      color: var(--text-secondary);
      margin: 4px 0 18px;
      line-height: 1.5;
    }

    .close-btn {
      width: 100%;
      height: 42px;
      padding: 0 18px;
      border-radius: var(--radius-control);
      border: none;
      background: var(--surface-dark);
      color: var(--text-inverse);
      font-size: 14px;
      font-weight: 600;
      cursor: pointer;
    }

    .close-btn:hover {
      background: #232732;
    }

    @media (max-width: 960px) {
      .nav-rail {
        width: 64px;
        min-width: 64px;
        padding: 14px 10px 18px;
        align-items: center;
      }

      .brand-lockup {
        justify-content: center;
        padding: 4px 0 14px;
      }

      .brand-text,
      .nav-label,
      .nav-group-label,
      .nav-badge {
        display: none;
      }

      .nav-item,
      .utility-btn {
        justify-content: center;
        padding: 0;
        width: 40px;
      }
    }

    @media (max-width: 640px) {
      .nav-rail {
        width: 100%;
        min-width: 100%;
        height: auto;
        position: static;
        flex-direction: row;
        justify-content: space-between;
        padding: 10px 16px;
        border-right: none;
        border-bottom: 1px solid var(--border-card);
      }

      .brand-lockup {
        border-bottom: none;
        padding: 0;
        margin: 0;
      }

      .brand-text {
        display: flex;
      }

      .brand-sub,
      .nav-group-label {
        display: none;
      }

      .nav-section {
        margin-bottom: 0;
      }

      .nav-list {
        flex-direction: row;
        gap: 4px;
      }

      .nav-footer {
        margin-top: 0;
        padding-top: 0;
        border-top: none;
        flex-direction: row;
      }
    }
  `,
})
export class NavRailComponent {
  readonly state = inject(InventoryStateService);
  readonly infoModal = signal<'help' | 'settings' | null>(null);
  private lastFocusedEl: HTMLElement | null = null;

  openInfoModal(kind: 'help' | 'settings'): void {
    this.lastFocusedEl = document.activeElement as HTMLElement | null;
    this.infoModal.set(kind);
  }

  closeInfoModal(): void {
    this.infoModal.set(null);
    this.lastFocusedEl?.focus();
    this.lastFocusedEl = null;
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.infoModal()) {
      this.closeInfoModal();
    }
  }
}
