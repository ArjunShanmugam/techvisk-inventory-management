import { Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ErrorBannerService } from './core/services/error-banner.service';
import { ProductModalComponent } from './features/product-modal/product-modal.component';
import { NavRailComponent } from './layout/nav-rail/nav-rail.component';
import { TopHeaderComponent } from './layout/top-header/top-header.component';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    RouterOutlet,
    NavRailComponent,
    TopHeaderComponent,
    ProductModalComponent,
  ],
  template: `
    <div class="app-shell">
      <app-nav-rail />

      <div class="main-area">
        <app-top-header />

        <div class="workspace-frame">
          <main class="content-area">
            @if (errorBanner.message()) {
              <div class="error-banner" role="alert">
                <span>{{ errorBanner.message() }}</span>
                <button
                  type="button"
                  aria-label="Dismiss error"
                  (click)="errorBanner.clear()"
                >
                  &times;
                </button>
              </div>
            }

            <router-outlet />
          </main>
        </div>
      </div>
    </div>

    <app-product-modal />
  `,
  styles: `
    .app-shell {
      display: flex;
      min-height: 100vh;
      background-color: var(--bg-canvas);
    }

    .main-area {
      flex: 1;
      min-width: 0;
    }

    .workspace-frame {
      width: 100%;
      max-width: var(--content-max-width);
      padding: 32px;
      display: flex;
      flex-direction: column;
    }

    .content-area {
      display: flex;
      flex-direction: column;
      gap: var(--grid-gap);
    }

    .error-banner {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      background-color: var(--status-danger-bg);
      color: var(--status-danger);
      border: 1px solid var(--status-danger-border);
      border-radius: var(--radius-control);
      padding: 10px 14px;
      font-size: 13px;
      font-weight: 500;
    }

    .error-banner button {
      border: none;
      background: transparent;
      color: var(--status-danger);
      font-size: 18px;
      font-weight: 600;
      cursor: pointer;
      line-height: 1;
      padding: 2px 6px;
      border-radius: var(--radius-badge);
    }

    @media (max-width: 640px) {
      .app-shell {
        flex-direction: column;
      }

      .workspace-frame {
        padding: 16px 16px 28px;
      }
    }
  `,
})
export class AppComponent {
  readonly errorBanner = inject(ErrorBannerService);
}
