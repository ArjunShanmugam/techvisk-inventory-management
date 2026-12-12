import { Component, OnDestroy, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Subject, Subscription, debounceTime, distinctUntilChanged } from 'rxjs';
import { InventoryStateService } from '../../core/services/inventory-state.service';

@Component({
  selector: 'app-top-header',
  standalone: true,
  imports: [FormsModule],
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

        <div class="profile-badge" title="Static Profile Placeholder">
          AS
        </div>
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

    .profile-badge {
      width: 36px;
      height: 36px;
      border-radius: 10px;
      background-color: var(--surface-dark);
      color: var(--text-inverse);
      font-size: 12.5px;
      font-weight: 700;
      display: flex;
      align-items: center;
      justify-content: center;
      user-select: none;
    }

    @media (max-width: 720px) {
      .search-box input {
        width: 180px;
      }
    }
  `,
})
export class TopHeaderComponent implements OnDestroy {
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
