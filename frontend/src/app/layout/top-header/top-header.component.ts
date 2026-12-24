import {
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  ViewChild,
  effect,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Subject, Subscription, debounceTime, distinctUntilChanged } from 'rxjs';
import { AuthService } from '../../core/services/auth.service';
import { InventoryStateService } from '../../core/services/inventory-state.service';
import { RealtimeInventoryService } from '../../core/services/realtime-inventory.service';

@Component({
  selector: 'app-top-header',
  standalone: true,
  imports: [FormsModule, RouterLink],
  template: `
    <header class="top-header">
      <div class="search-box">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
          <circle cx="11" cy="11" r="8" />
          <path d="m21 21-4.3-4.3" />
        </svg>
        <input
          #searchInput
          type="search"
          [ngModel]="searchValue"
          (ngModelChange)="onSearchChange($event)"
          placeholder="Search products by name or SKU..."
          aria-label="Search products"
        />
        <kbd class="search-kbd" aria-hidden="true">/</kbd>
      </div>

      <div class="header-actions">
        <span
          class="realtime-pill"
          [class.is-live]="realtime.status() === 'live'"
          [title]="
            realtime.status() === 'live'
              ? 'Firebase Realtime Sync connected'
              : 'Firebase Realtime Sync offline (HTTP mode)'
          "
        >
          <span class="realtime-dot"></span>
          {{ realtime.status() === 'live' ? 'Live sync' : 'Offline' }}
        </span>

        <div class="account-menu-wrap">
          <button
            #userMenuTrigger
            type="button"
            class="user-pill"
            [attr.aria-expanded]="menuOpen()"
            aria-haspopup="menu"
            aria-controls="user-account-menu"
            (click)="toggleMenu($event)"
            (keydown)="onTriggerKeydown($event)"
          >
            <span class="profile-badge">{{ auth.initials() }}</span>
            <span class="user-meta">
              <span class="user-name">{{ auth.displayName() }}</span>
              <span class="role-badge" [attr.data-role]="auth.activeRole()">
                {{ formatRole(auth.activeRole()) }}
              </span>
            </span>
            <svg class="chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </button>

          @if (menuOpen()) {
            <div
              #accountMenu
              id="user-account-menu"
              class="account-dropdown"
              role="menu"
              (keydown)="onMenuKeydown($event)"
            >
              <div class="dropdown-header">
                <div class="dropdown-name">{{ auth.displayName() }}</div>
                <div class="dropdown-email">{{ auth.email() ?? auth.username() }}</div>
              </div>
              <a
                routerLink="/profile"
                class="dropdown-item"
                role="menuitem"
                (click)="menuOpen.set(false)"
              >
                Profile &amp; session
              </a>
              <button
                type="button"
                class="dropdown-item danger"
                role="menuitem"
                (click)="signOut()"
              >
                Sign out
              </button>
            </div>
          }
        </div>
      </div>
    </header>
  `,
  styles: `
    .top-header {
      height: 56px;
      min-height: 56px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0 32px;
      background-color: var(--surface-white);
      border-bottom: 1px solid var(--border-card);
      gap: 16px;
      position: sticky;
      top: 0;
      z-index: 20;
    }

    .search-box {
      position: relative;
      display: flex;
      align-items: center;
      flex: 1;
      max-width: 460px;
    }

    .search-box svg {
      position: absolute;
      left: 12px;
      width: 16px;
      height: 16px;
      color: var(--text-muted);
      pointer-events: none;
    }

    .search-box input {
      width: 100%;
      height: 36px;
      padding: 0 36px 0 38px;
      border-radius: var(--radius-control);
      border: 1px solid var(--border-control);
      background-color: var(--bg-canvas);
      font-size: 14px;
      color: var(--text-primary);
      transition: border-color 0.12s ease, background-color 0.12s ease;
    }

    .search-box input::placeholder {
      color: var(--text-muted);
    }

    .search-box input:focus {
      border-color: var(--accent-brand);
      background-color: var(--surface-white);
    }

    .search-kbd {
      position: absolute;
      right: 8px;
      padding: 1px 6px;
      border-radius: var(--radius-badge);
      border: 1px solid var(--border-control);
      background-color: var(--surface-white);
      color: var(--text-muted);
      font-family: var(--font-mono);
      font-size: 11px;
      line-height: 1.4;
      pointer-events: none;
    }

    .search-box input:focus + .search-kbd {
      opacity: 0;
    }

    .header-actions {
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .realtime-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      height: 28px;
      padding: 0 10px;
      border-radius: var(--radius-badge);
      border: 1px solid var(--border-card);
      background-color: var(--bg-canvas);
      font-size: 12px;
      font-weight: 500;
      color: var(--text-secondary);
      user-select: none;
    }

    .realtime-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background-color: var(--text-muted);
    }

    .realtime-pill.is-live {
      color: var(--status-ok);
      border-color: var(--status-ok-border);
      background-color: var(--status-ok-bg);
    }

    .realtime-pill.is-live .realtime-dot {
      background-color: #10B981;
    }

    .account-menu-wrap {
      position: relative;
    }

    .user-pill {
      display: flex;
      align-items: center;
      gap: 8px;
      height: 34px;
      padding: 0 8px 0 4px;
      border-radius: var(--radius-control);
      background-color: var(--surface-white);
      border: 1px solid var(--border-card);
      color: var(--text-primary);
      cursor: pointer;
      transition: border-color 0.12s ease, background-color 0.12s ease;
    }

    .user-pill:hover {
      border-color: var(--border-control);
      background-color: var(--bg-canvas);
    }

    .profile-badge {
      width: 26px;
      height: 26px;
      border-radius: var(--radius-badge);
      background-color: var(--surface-dark);
      color: var(--text-inverse);
      font-family: var(--font-mono);
      font-size: 11px;
      font-weight: 600;
      display: flex;
      align-items: center;
      justify-content: center;
      user-select: none;
    }

    .user-meta {
      display: flex;
      align-items: center;
      gap: 7px;
    }

    .user-name {
      font-size: 13px;
      font-weight: 500;
      max-width: 140px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .role-badge {
      font-size: 11.5px;
      font-weight: 600;
      padding: 1px 7px;
      border-radius: var(--radius-badge);
      background-color: var(--surface-subtle);
      color: var(--text-secondary);
    }

    .role-badge[data-role='ADMIN'] {
      background-color: var(--surface-dark);
      color: var(--text-inverse);
    }

    .role-badge[data-role='MANAGER'] {
      background-color: var(--surface-subtle);
      color: var(--text-primary);
    }

    .chevron {
      width: 14px;
      height: 14px;
      color: var(--text-muted);
    }

    .account-dropdown {
      position: absolute;
      top: calc(100% + 6px);
      right: 0;
      min-width: 220px;
      background-color: var(--surface-white);
      border: 1px solid var(--border-card);
      border-radius: var(--radius-overlay);
      box-shadow: 0 12px 28px rgba(24, 24, 27, 0.12);
      padding: 6px;
      z-index: 30;
    }

    .dropdown-header {
      padding: 8px 10px 10px;
      border-bottom: 1px solid var(--divider);
      margin-bottom: 4px;
    }

    .dropdown-name {
      font-size: 13px;
      font-weight: 600;
      color: var(--text-primary);
    }

    .dropdown-email {
      font-size: 12px;
      color: var(--text-secondary);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .dropdown-item {
      display: block;
      width: 100%;
      text-align: left;
      padding: 8px 10px;
      border-radius: var(--radius-control);
      border: none;
      background: transparent;
      color: var(--text-primary);
      font-size: 13px;
      font-weight: 500;
      text-decoration: none;
      cursor: pointer;
    }

    .dropdown-item:hover {
      background-color: var(--surface-subtle);
    }

    .dropdown-item.danger {
      color: var(--status-danger);
    }

    .dropdown-item.danger:hover {
      background-color: var(--status-danger-bg);
    }

    @media (max-width: 720px) {
      .top-header {
        padding: 0 16px;
      }

      .user-name,
      .realtime-pill,
      .search-kbd {
        display: none;
      }
    }
  `,
})
export class TopHeaderComponent implements OnDestroy {
  readonly auth = inject(AuthService);
  readonly realtime = inject(RealtimeInventoryService);
  private readonly state = inject(InventoryStateService);
  private readonly search$ = new Subject<string>();
  private readonly sub: Subscription;

  @ViewChild('searchInput') searchInput?: ElementRef<HTMLInputElement>;
  @ViewChild('userMenuTrigger') userMenuTrigger?: ElementRef<HTMLButtonElement>;
  @ViewChild('accountMenu') accountMenu?: ElementRef<HTMLDivElement>;

  readonly menuOpen = signal(false);
  searchValue = this.state.searchQuery();

  constructor() {
    this.sub = this.search$
      .pipe(debounceTime(250), distinctUntilChanged())
      .subscribe((term) => {
        void this.state.setSearch(term);
      });

    effect(() => {
      const stateQuery = this.state.searchQuery();
      if (stateQuery !== this.searchValue) {
        this.searchValue = stateQuery;
      }
    });
  }

  @HostListener('document:keydown', ['$event'])
  onDocumentKeydown(event: KeyboardEvent): void {
    if (
      event.key === '/' &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey
    ) {
      const tag = (event.target as HTMLElement | null)?.tagName;
      if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') {
        event.preventDefault();
        this.searchInput?.nativeElement.focus();
      }
    } else if (event.key === 'Escape' && this.menuOpen()) {
      this.menuOpen.set(false);
      this.userMenuTrigger?.nativeElement.focus();
    }
  }

  @HostListener('document:click')
  onDocumentClick(): void {
    if (this.menuOpen()) {
      this.menuOpen.set(false);
    }
  }

  toggleMenu(event: MouseEvent): void {
    event.stopPropagation();
    const next = !this.menuOpen();
    this.menuOpen.set(next);
    if (next) {
      queueMicrotask(() => {
        const firstItem =
          this.accountMenu?.nativeElement.querySelector<HTMLElement>(
            '[role="menuitem"]',
          );
        firstItem?.focus();
      });
    }
  }

  onTriggerKeydown(event: KeyboardEvent): void {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (!this.menuOpen()) {
        this.menuOpen.set(true);
      }
      queueMicrotask(() => {
        const firstItem =
          this.accountMenu?.nativeElement.querySelector<HTMLElement>(
            '[role="menuitem"]',
          );
        firstItem?.focus();
      });
    }
  }

  onMenuKeydown(event: KeyboardEvent): void {
    const items = Array.from(
      this.accountMenu?.nativeElement.querySelectorAll<HTMLElement>(
        '[role="menuitem"]',
      ) ?? [],
    );
    if (items.length === 0) return;

    const currentIndex = items.indexOf(document.activeElement as HTMLElement);
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      items[(currentIndex + 1) % items.length]?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      items[(currentIndex - 1 + items.length) % items.length]?.focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      items[0]?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      items[items.length - 1]?.focus();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      this.menuOpen.set(false);
      this.userMenuTrigger?.nativeElement.focus();
    }
  }

  signOut(): void {
    this.menuOpen.set(false);
    void this.auth.logout();
  }

  onSearchChange(value: string): void {
    this.searchValue = value;
    this.search$.next(value);
  }

  formatRole(role: string): string {
    if (!role) return 'Staff';
    return role.charAt(0).toUpperCase() + role.slice(1).toLowerCase();
  }

  ngOnDestroy(): void {
    this.sub.unsubscribe();
  }
}
