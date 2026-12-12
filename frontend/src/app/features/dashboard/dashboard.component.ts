import { Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { InventoryStateService } from '../../core/services/inventory-state.service';
import { CategorySidebarComponent } from './category-sidebar/category-sidebar.component';
import { InventoryTableComponent } from './inventory-table/inventory-table.component';
import { KpiRowComponent } from './kpi-row/kpi-row.component';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [KpiRowComponent, InventoryTableComponent, CategorySidebarComponent],
  template: `
    <div
      class="bento-grid"
      [class.focus-products]="focusMode === 'products'"
      [class.focus-categories]="focusMode === 'categories'"
    >
      @if (focusMode !== 'categories') {
        <div class="left-column">
          @if (focusMode === 'all') {
            <app-kpi-row />
          }
          <app-inventory-table [showAddButton]="focusMode === 'products'" />
        </div>
      }

      @if (focusMode !== 'products') {
        <div class="right-column">
          <app-category-sidebar />
        </div>
      }
    </div>
  `,
  styles: `
    .bento-grid {
      display: grid;
      grid-template-columns: minmax(0, 72%) minmax(260px, 28%);
      gap: var(--grid-gap);
      align-items: start;
    }

    .bento-grid.focus-products {
      grid-template-columns: 1fr;
      max-width: 1180px;
    }

    .bento-grid.focus-categories {
      grid-template-columns: 1fr;
    }

    .left-column {
      display: flex;
      flex-direction: column;
      gap: var(--grid-gap);
    }

    .right-column {
      display: flex;
      flex-direction: column;
      gap: var(--grid-gap);
    }

    @media (max-width: 1024px) {
      .bento-grid {
        grid-template-columns: 1fr;
      }
    }
  `,
})
export class DashboardComponent implements OnInit {
  private readonly state = inject(InventoryStateService);
  private readonly route = inject(ActivatedRoute);

  focusMode: 'all' | 'products' | 'categories' = 'all';

  ngOnInit(): void {
    const dataMode = this.route.snapshot.data['focusMode'] as
      | 'all'
      | 'products'
      | 'categories'
      | undefined;
    this.focusMode = dataMode ?? 'all';
    void this.state.loadDashboardData();
  }
}
