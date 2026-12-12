import { Component, signal } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';

@Component({
  selector: 'app-nav-rail',
  standalone: true,
  imports: [RouterLink, RouterLinkActive],
  template: `
    <aside class="nav-rail" aria-label="Primary navigation">
      <!-- Top Brand Badge -->
      <a routerLink="/" class="brand-badge" title="Techvisk Inventory">
        <span>TV</span>
      </a>

      <!-- Top-Anchored Navigation Pill (aligned at top: 84px with main content cards) -->
      <nav class="nav-pill">
        <a
          routerLink="/"
          routerLinkActive="active"
          [routerLinkActiveOptions]="{ exact: true }"
          class="nav-item"
          title="Dashboard"
          aria-label="Dashboard"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <rect x="3" y="3" width="7" height="7" rx="1.5" />
            <rect x="14" y="3" width="7" height="7" rx="1.5" />
            <rect x="3" y="14" width="7" height="7" rx="1.5" />
            <rect x="14" y="14" width="7" height="7" rx="1.5" />
          </svg>
        </a>

        <a
          routerLink="/products"
          routerLinkActive="active"
          class="nav-item"
          title="Products"
          aria-label="Products"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
            <path d="m3.3 7 8.7 5 8.7-5" />
            <path d="M12 22V12" />
          </svg>
        </a>

        <a
          routerLink="/categories"
          routerLinkActive="active"
          class="nav-item"
          title="Categories"
          aria-label="Categories"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M20.59 13.41 13.42 20.58a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82Z" />
            <line x1="7" y1="7" x2="7.01" y2="7" />
          </svg>
        </a>

        <a
          routerLink="/stock-logs"
          routerLinkActive="active"
          class="nav-item"
          title="Audit Ledger"
          aria-label="Audit Ledger"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" />
            <rect x="9" y="3" width="6" height="4" rx="1" />
            <path d="M9 12h6" />
            <path d="M9 16h6" />
          </svg>
        </a>
      </nav>

      <!-- Bottom Utility Icons -->
      <div class="nav-footer">
        <button
          type="button"
          class="utility-btn"
          title="Help"
          aria-label="Help"
          (click)="infoModal.set('help')"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="12" cy="12" r="10" />
            <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
            <line x1="12" y1="17" x2="12.01" y2="17" />
          </svg>
        </button>

        <button
          type="button"
          class="utility-btn"
          title="Settings"
          aria-label="Settings"
          (click)="infoModal.set('settings')"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
          </svg>
        </button>
      </div>
    </aside>

    @if (infoModal()) {
      <div class="info-backdrop" (click)="infoModal.set(null)">
        <div class="info-card" (click)="$event.stopPropagation()">
          @if (infoModal() === 'help') {
            <h3>Quick Usage Tips</h3>
            <ul>
              <li>Create at least one category before adding products.</li>
              <li>Use inline <strong>-</strong> and <strong>+</strong> buttons on any product row to adjust stock with an immutable ledger entry.</li>
              <li>Click the <strong>Audit Ledger</strong> icon in the left rail to review all stock movements.</li>
              <li>Categories with products and products with stock history cannot be deleted (enforced by PostgreSQL).</li>
            </ul>
          } @else {
            <h3>Inventory Settings</h3>
            <p class="settings-row">
              <span>Low Stock Alert Threshold</span>
              <strong>&le; 5 units</strong>
            </p>
            <p class="settings-note">
              Products with 5 or fewer units in stock are automatically counted in the Low Stock Alerts KPI card.
            </p>
          }
          <button type="button" class="close-btn" (click)="infoModal.set(null)">
            Close
          </button>
        </div>
      </div>
    }
  `,
  styles: `
    .nav-rail {
      width: 72px;
      min-width: 72px;
      height: 100vh;
      position: sticky;
      top: 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      padding: 12px 0 24px;
      background-color: var(--bg-canvas);
      border-right: 1px solid #EAEAEA;
    }

    .brand-badge {
      width: 40px;
      height: 40px;
      border-radius: 12px;
      background-color: var(--surface-orange);
      color: var(--text-inverse);
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: 800;
      font-size: 14px;
      letter-spacing: -0.02em;
      text-decoration: none;
    }

    .nav-pill {
      margin-top: 32px;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 6px;
      background-color: var(--surface-white);
      border: 1px solid var(--border-card);
      padding: 6px;
      border-radius: 16px;
    }

    .nav-item {
      width: 40px;
      height: 40px;
      border-radius: 12px;
      display: flex;
      align-items: center;
      justify-content: center;
      color: var(--text-secondary);
      text-decoration: none;
      transition: background-color 0.15s ease, color 0.15s ease;
    }

    .nav-item svg {
      width: 19px;
      height: 19px;
    }

    .nav-item:hover {
      background-color: #EFEFEF;
      color: var(--text-primary);
    }

    .nav-item.active {
      background-color: var(--surface-dark);
      color: var(--text-inverse);
    }

    .nav-footer {
      margin-top: auto;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 8px;
    }

    .utility-btn {
      width: 40px;
      height: 40px;
      border-radius: 12px;
      border: 1px solid var(--border-card);
      background: var(--surface-white);
      color: var(--text-secondary);
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: background-color 0.15s ease, color 0.15s ease;
    }

    .utility-btn:hover {
      color: var(--text-primary);
      background-color: #EFEFEF;
    }

    .utility-btn svg {
      width: 18px;
      height: 18px;
    }

    .info-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(30, 30, 30, 0.45);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 50;
      padding: 16px;
    }

    .info-card {
      background: var(--surface-white);
      border: 1px solid var(--border-card);
      border-radius: var(--card-radius);
      padding: 24px;
      width: 100%;
      max-width: 420px;
      box-shadow: 0 20px 50px rgba(0, 0, 0, 0.16);
    }

    .info-card h3 {
      margin: 0 0 12px;
      font-size: 18px;
    }

    .info-card ul {
      margin: 0 0 18px;
      padding-left: 18px;
      color: var(--text-secondary);
      font-size: 14px;
      line-height: 1.6;
    }

    .settings-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 12px 14px;
      background: var(--bg-canvas);
      border-radius: 12px;
      margin: 0 0 10px;
      font-size: 14px;
    }

    .settings-note {
      font-size: 13px;
      color: var(--text-secondary);
      margin: 0 0 18px;
      line-height: 1.5;
    }

    .close-btn {
      width: 100%;
      height: 40px;
      padding: 0 16px;
      border-radius: 10px;
      border: none;
      background: var(--surface-dark);
      color: var(--text-inverse);
      font-weight: 600;
      cursor: pointer;
    }
  `,
})
export class NavRailComponent {
  readonly infoModal = signal<'help' | 'settings' | null>(null);
}
