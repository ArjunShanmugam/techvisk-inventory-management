export interface DashboardSummary {
  totalProducts: number;
  totalCategories: number;
  lowStockAlerts: number;
}

export interface Category {
  id: number;
  name: string;
  description: string | null;
  createdAt: string;
}

export interface Product {
  id: number;
  sku: string;
  name: string;
  categoryId: number;
  categoryName: string;
  unitPrice: number;
  currentStock: number;
  createdAt: string;
  updatedAt: string;
}

export interface ProductsPage {
  items: Product[];
  total: number;
}

export interface CreateProductPayload {
  sku: string;
  name: string;
  categoryId: number;
  unitPrice: number;
  initialStock?: number;
}

export interface UpdateProductPayload {
  sku?: string;
  name?: string;
  categoryId?: number;
  unitPrice?: number;
}

export interface AdjustStockPayload {
  productId: number;
  delta: number;
  reason: string;
}

export interface StockMovement {
  id: number;
  productId: number;
  productName?: string;
  sku?: string;
  delta: number;
  reason: string;
  createdAt: string;
}

export interface AdjustStockResponse {
  product: {
    id: number;
    sku: string;
    name: string;
    currentStock: number;
    updatedAt: string;
  };
  movement: StockMovement;
}
