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

export type OrderStatus = 'PENDING' | 'CONFIRMED' | 'FAILED';
export type OrderPriority = 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';

export interface OrderItem {
  id: number;
  orderId: number;
  productId: number;
  productName?: string;
  sku?: string;
  quantity: number;
  unitPrice: number;
}

export interface Order {
  id: number;
  orderNumber: string;
  customerName: string;
  status: OrderStatus;
  priority?: OrderPriority;
  totalAmount: number;
  createdAt: string;
  updatedAt: string;
  items: OrderItem[];
}

export interface CreateOrderPayload {
  customerName: string;
  priority?: OrderPriority;
  items: Array<{
    productId: number;
    quantity: number;
  }>;
}

export interface OutboxEvent {
  id: number;
  eventId: string;
  eventType: string;
  routingKey: string;
  status: string;
  attempts: number;
  lastError: string | null;
  createdAt: string;
  publishedAt: string | null;
}

export interface ProcessedEvent {
  id: number;
  eventId: string;
  consumerName: string;
  processedAt: string;
}

export interface OrderNotification {
  id: number;
  eventId: string;
  orderId: number;
  channel: string;
  message: string;
  status: string;
  createdAt: string;
}

export interface EventFlowStatus {
  outboxEvents: OutboxEvent[];
  processedEvents: ProcessedEvent[];
  notifications: OrderNotification[];
}

export interface DlqMessageItem {
  index: number;
  messageId: string | null;
  eventId: string | null;
  originalRoutingKey: string;
  retryCount: number;
  reason: string;
  lastError: string | null;
  payload: unknown;
  enqueuedAt: string | null;
}

export interface DlqPeekResult {
  items: DlqMessageItem[];
  totalCount: number;
}

export interface DlqReplayResult {
  replayed: number;
  remaining: number;
}

export interface DlqDiscardResult {
  discarded: number;
  remaining: number;
}

export type ForecastRiskLevel = 'CRITICAL' | 'WATCH' | 'HEALTHY';

export interface InventoryForecastItem {
  productId: number;
  sku: string;
  name: string;
  currentStock: number;
  reorderThreshold: number;
  avgDailyDemand: number;
  predicted7dDemand: number;
  daysUntilStockout: number | null;
  recommendedReorderQty: number;
  riskLevel: ForecastRiskLevel;
  modelUsed: string;
  updatedAt: string | null;
}

export interface ForecastsResponse {
  items: InventoryForecastItem[];
  degraded: boolean;
}

export interface StockAnomalyRecord {
  id: number;
  eventId: string | null;
  productId: number;
  sku: string;
  name: string;
  movementDelta: number;
  baselineDailyAvg: number;
  anomalyScore: number;
  reason: string;
  detectedAt: string;
}

export interface RetrainResponse {
  trained: boolean;
  productsForecasted: number;
  lgbmUsed: boolean;
  isolationForestUsed: boolean;
  lastTrainedAt: string | null;
}
