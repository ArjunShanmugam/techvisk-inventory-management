import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import {
  AdjustStockPayload,
  AdjustStockResponse,
  Category,
  CreateOrderPayload,
  CreateProductPayload,
  DashboardSummary,
  DlqDiscardResult,
  DlqPeekResult,
  DlqReplayResult,
  EventFlowStatus,
  ForecastsResponse,
  Order,
  Product,
  ProductsPage,
  RetrainResponse,
  StockAnomalyRecord,
  StockMovement,
  UpdateProductPayload,
} from '../models/inventory.models';
import { UserProfile } from './auth.service';

@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = 'http://localhost:3000/api';

  getAuthMe(): Observable<UserProfile> {
    return this.http.get<UserProfile>(`${this.baseUrl}/auth/me`);
  }

  getDashboardSummary(): Observable<DashboardSummary> {
    return this.http.get<DashboardSummary>(`${this.baseUrl}/dashboard/summary`);
  }

  getCategories(): Observable<Category[]> {
    return this.http.get<Category[]>(`${this.baseUrl}/categories`);
  }

  createCategory(name: string, description?: string): Observable<Category> {
    return this.http.post<Category>(`${this.baseUrl}/categories`, {
      name,
      ...(description ? { description } : {}),
    });
  }

  deleteCategory(id: number): Observable<{ deleted: true; id: number }> {
    return this.http.delete<{ deleted: true; id: number }>(
      `${this.baseUrl}/categories/${id}`,
    );
  }

  getProducts(
    search = '',
    limit = 20,
    offset = 0,
    categoryId?: number | null,
  ): Observable<ProductsPage> {
    let params = new HttpParams()
      .set('search', search)
      .set('limit', String(limit))
      .set('offset', String(offset));

    if (categoryId !== undefined && categoryId !== null) {
      params = params.set('categoryId', String(categoryId));
    }

    return this.http.get<ProductsPage>(`${this.baseUrl}/products`, { params });
  }

  createProduct(payload: CreateProductPayload): Observable<Product> {
    return this.http.post<Product>(`${this.baseUrl}/products`, payload);
  }

  updateProduct(
    id: number,
    payload: UpdateProductPayload,
  ): Observable<Product> {
    return this.http.patch<Product>(`${this.baseUrl}/products/${id}`, payload);
  }

  deleteProduct(id: number): Observable<{ deleted: true; id: number }> {
    return this.http.delete<{ deleted: true; id: number }>(
      `${this.baseUrl}/products/${id}`,
    );
  }

  adjustStock(payload: AdjustStockPayload): Observable<AdjustStockResponse> {
    return this.http.post<AdjustStockResponse>(
      `${this.baseUrl}/stock/adjust`,
      payload,
    );
  }

  getStockMovements(limit = 50): Observable<StockMovement[]> {
    const params = new HttpParams().set('limit', String(limit));
    return this.http.get<StockMovement[]>(`${this.baseUrl}/stock/movements`, {
      params,
    });
  }

  getOrders(limit = 50): Observable<Order[]> {
    const params = new HttpParams().set('limit', String(limit));
    return this.http.get<Order[]>(`${this.baseUrl}/orders`, { params });
  }

  createOrder(payload: CreateOrderPayload): Observable<Order> {
    return this.http.post<Order>(`${this.baseUrl}/orders`, payload);
  }

  getOrderEventFlowStatus(limit = 20): Observable<EventFlowStatus> {
    const params = new HttpParams().set('limit', String(limit));
    return this.http.get<EventFlowStatus>(
      `${this.baseUrl}/orders/events/status`,
      { params },
    );
  }

  getDlqMessages(limit = 50): Observable<DlqPeekResult> {
    const params = new HttpParams().set('limit', String(limit));
    return this.http.get<DlqPeekResult>(`${this.baseUrl}/orders/dlq`, {
      params,
    });
  }

  replayDlq(payload: {
    eventId?: string;
    replayAll?: boolean;
  }): Observable<DlqReplayResult> {
    return this.http.post<DlqReplayResult>(
      `${this.baseUrl}/orders/dlq/replay`,
      payload,
    );
  }

  discardDlq(payload: {
    eventId?: string;
    discardAll?: boolean;
  }): Observable<DlqDiscardResult> {
    return this.http.delete<DlqDiscardResult>(
      `${this.baseUrl}/orders/dlq/discard`,
      { body: payload },
    );
  }

  getMlForecasts(): Observable<ForecastsResponse> {
    return this.http.get<ForecastsResponse>(`${this.baseUrl}/ml/forecasts`);
  }

  getMlAnomalies(limit = 50): Observable<StockAnomalyRecord[]> {
    const params = new HttpParams().set('limit', String(limit));
    return this.http.get<StockAnomalyRecord[]>(
      `${this.baseUrl}/ml/anomalies`,
      { params },
    );
  }

  retrainMlModels(): Observable<RetrainResponse> {
    return this.http.post<RetrainResponse>(`${this.baseUrl}/ml/retrain`, {});
  }
}
