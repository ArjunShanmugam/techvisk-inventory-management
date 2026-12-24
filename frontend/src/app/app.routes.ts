import { Routes } from '@angular/router';
import { authGuard } from './core/guards/auth.guard';
import { CategoriesViewComponent } from './features/categories-view/categories-view.component';
import { DashboardComponent } from './features/dashboard/dashboard.component';
import { MlDashboardComponent } from './features/ml-dashboard/ml-dashboard.component';
import { OrdersComponent } from './features/orders/orders.component';
import { ProfileComponent } from './features/profile/profile.component';
import { StockLogsComponent } from './features/stock-logs/stock-logs.component';

export const routes: Routes = [
  {
    path: '',
    component: DashboardComponent,
    canActivate: [authGuard],
    data: { focusMode: 'all' },
  },
  {
    path: 'products',
    component: DashboardComponent,
    canActivate: [authGuard],
    data: { focusMode: 'products' },
  },
  {
    path: 'categories',
    component: CategoriesViewComponent,
    canActivate: [authGuard],
  },
  {
    path: 'orders',
    component: OrdersComponent,
    canActivate: [authGuard],
  },
  {
    path: 'ml',
    component: MlDashboardComponent,
    canActivate: [authGuard],
  },
  {
    path: 'stock-logs',
    component: StockLogsComponent,
    canActivate: [authGuard],
  },
  {
    path: 'profile',
    component: ProfileComponent,
    canActivate: [authGuard],
  },
  { path: '**', redirectTo: '' },
];
