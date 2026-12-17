import { Component, OnDestroy, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Subject, Subscription, debounceTime, distinctUntilChanged } from 'rxjs';
import { AuthService } from '../../core/services/auth.service';
import { InventoryStateService } from '../../core/services/inventory-state.service';

@Component({
  selector: 'app-top-header',
  standalone: true,
  imports: [FormsModule, RouterLink],
  template: `
    <header class="top-header">
      <div class="title-group">
        <h1>Techvisk Inventory</h1>
      </div>

      <div class="header-actions">
        <div class="search-box">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="11" cy="11" r="8" />
            <path d="m21 21-4.3-4.3" />
          </svg>
          <input
            type="search"
            [ngModel]="searchValue"
            (ngModelChange)="onSearchChange($event)"
            placeholder="Search products by name or SKU..."
            aria-label="Search products"
          />
        </div>

        <a
          routerLink="/profile"
          class="user-pill"
          title="View user profile (/api/auth/me)"
        >
          <span class="profile-badge">{{ auth.initials() }}</span>
          <span class="user-meta">
            <span class="user-name">{{ auth.displayName() }}</span>
            <span class="role-badge" [attr.data-role]="auth.activeRole()">
              {{ auth.activeRole() }}
            </span>
          </span>
        </a>

        <button
          type="button"
          class="logout-btn"
          title="Sign out"
          (click)="auth.logout()"
        >
          Logout
        </button>
      </div>
    </header>
  `,
  styles: `
    .top-header {
      height: 64px;
      min-height: 64px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0;
      background-color: var(--bg-canvas);
      border-bottom: 1px solid #EAEAEA;
      gap: 16px;
    }

    .title-group h1 {
      margin: 0;
      font-size: 19px;
      font-weight: 700;
      letter-spacing: -0.02em;
      color: var(--text-primary);
    }

    .header-actions {
      display: flex;
      align-items: center;
      gap: 12px;
    }

    .search-box {
      position: relative;
      display: flex;
      align-items: center;
    }

    .search-box svg {
      position: absolute;
      left: 12px;
      width: 15px;
      height: 15px;
      color: var(--text-secondary);
      pointer-events: none;
    }

    .search-box input {
      width: 280px;
      height: 38px;
      padding: 0 12px 0 36px;
      border-radius: 12px;
      border: 1px solid var(--border-control);
      background-color: var(--surface-white);
      font-size: 13.5px;
      color: var(--text-primary);
      outline: none;
      transition: border-color 0.15s ease;
    }

    .search-box input:focus {
      border-color: var(--surface-dark);
    }

    .user-pill {
      display: flex;
      align-items: center;
      gap: 9px;
      padding: 4px 10px 4px 4px;
      border-radius: 12px;
      background-color: var(--surface-white);
      border: 1px solid var(--border-card);
      text-decoration: none;
      color: var(--text-primary);
      transition: border-color 0.15s ease;
    }

    .user-pill:hover {
      border-color: var(--surface-dark);
    }

    .profile-badge {
      width: 32px;
      height: 32px;
      border-radius: 9px;
      background-color: var(--surface-dark);
      color: var(--text-inverse);
      font-size: 12px;
      font-weight: 700;
      display: flex;
      align-items: center;
      justify-content: center;
      user-select: none;
    }

    .user-meta {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .user-name {
      font-size: 13px;
      font-weight: 600;
      max-width: 140px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .role-badge {
      font-size: 10.5px;
      font-weight: 700;
      letter-spacing: 0.04em;
      padding: 2px 8px;
      border-radius: 999px;
      background-color: #eef2ff;
      color: #3730a3;
    }

    .role-badge[data-role='ADMIN'] {
      background-color: #fff1ec;
      color: var(--surface-orange);
    }

    .role-badge[data-role='MANAGER'] {
      background-color: #1e1e1e;
      color: #ffffff;
    }

    .logout-btn {
      height: 36px;
      padding: 0 12px;
      border-radius: 10px;
      border: 1px solid var(--border-control);
      background-color: var(--surface-white);
      color: var(--text-primary);
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
      transition: background-color 0.15s ease;
    }

    .logout-btn:hover {
      background-color: #f0f0f2;
    }

    @media (max-width: 720px) {
      .search-box input {
        width: 160px;
      }

      .user-name {
        display: none;
      }
    }
  `,
})
export class TopHeaderComponent implements OnDestroy {
  readonly auth = inject(AuthService);
  private readonly state = inject(InventoryStateService);
  private readonly search$ = new Subject<string>();
  private readonly sub: Subscription;

  searchValue = this.state.searchQuery();

  constructor() {
    this.sub = this.search$
      .pipe(debounceTime(250), distinctUntilChanged())
      .subscribe((term) => {
        void this.state.setSearch(term);
      });
  }

  onSearchChange(value: string): void {
    this.searchValue = value;
    this.search$.next(value);
  }

  ngOnDestroy(): void {
    this.sub.unsubscribe();
  }
}
