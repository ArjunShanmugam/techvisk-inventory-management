import { Routes } from '@angular/router';
import { CategoriesViewComponent } from './features/categories-view/categories-view.component';
import { DashboardComponent } from './features/dashboard/dashboard.component';
import { StockLogsComponent } from './features/stock-logs/stock-logs.component';

export const routes: Routes = [
  { path: '', component: DashboardComponent, data: { focusMode: 'all' } },
  {
    path: 'products',
    component: DashboardComponent,
    data: { focusMode: 'products' },
  },
  {
    path: 'categories',
    component: CategoriesViewComponent,
  },
  { path: 'stock-logs', component: StockLogsComponent },
  { path: '**', redirectTo: '' },
];
