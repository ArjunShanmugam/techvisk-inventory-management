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
        <div class="workspace-frame">
          <app-top-header />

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
      max-width: 1440px;
      margin: 0 auto;
      padding: 0 28px 32px;
      display: flex;
      flex-direction: column;
    }

    .content-area {
      padding-top: 20px;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }

    .error-banner {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      background-color: #fef2f2;
      color: #991b1b;
      border: 1px solid #fecaca;
      border-radius: 14px;
      padding: 12px 16px;
      font-size: 13.5px;
      font-weight: 500;
    }

    .error-banner button {
      border: none;
      background: transparent;
      color: #991b1b;
      font-size: 18px;
      font-weight: 700;
      cursor: pointer;
      line-height: 1;
    }
  `,
})
export class AppComponent {
  readonly errorBanner = inject(ErrorBannerService);
}
