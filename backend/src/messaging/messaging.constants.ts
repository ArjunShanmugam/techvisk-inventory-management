export const ORDERS_EXCHANGE = 'orders.exchange';
export const ORDERS_FANOUT_EXCHANGE = 'orders.fanout';
export const ORDERS_HEADERS_EXCHANGE = 'orders.headers';
export const ORDERS_RETRY_EXCHANGE = 'orders.retry.exchange';
export const ORDERS_DLX = 'orders.dlx';

export const INVENTORY_ORDER_PLACED_QUEUE = 'inventory.order_placed.v2.queue';
export const NOTIFICATION_ORDER_PLACED_QUEUE =
  'notification.order_placed.v2.queue';
export const INVENTORY_RETRY_QUEUE = 'inventory.retry.queue';
export const NOTIFICATION_RETRY_QUEUE = 'notification.retry.queue';
export const ORDERS_AUDIT_QUEUE = 'orders.audit.queue';
export const ORDERS_URGENT_HEADERS_QUEUE = 'orders.urgent.headers.queue';
export const ORDERS_DLQ = 'orders.dlq';

export const ORDER_PLACED_ROUTING_KEY = 'order.placed';
export const ORDER_PLACED_TOPIC_PATTERN = 'order.placed.*';
export const INVENTORY_RETRY_ROUTING_KEY = 'inventory.retry';
export const NOTIFICATION_RETRY_ROUTING_KEY = 'notification.retry';
export const INVENTORY_REQUEUE_ROUTING_KEY = 'order.retry.inventory';
export const NOTIFICATION_REQUEUE_ROUTING_KEY = 'order.retry.notification';
export const ORDERS_DLQ_ROUTING_KEY = 'orders.dlq';

export type OrderPriority = 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';

export const ORDER_PRIORITY_VALUES: readonly OrderPriority[] = [
  'LOW',
  'NORMAL',
  'HIGH',
  'URGENT',
] as const;

export const ORDER_PRIORITY_MAP: Record<OrderPriority, number> = {
  LOW: 1,
  NORMAL: 5,
  HIGH: 8,
  URGENT: 10,
};

export function mapOrderPriorityToAmqp(priority?: string | null): number {
  const normalized = (priority ?? 'NORMAL').toUpperCase() as OrderPriority;
  return ORDER_PRIORITY_MAP[normalized] ?? ORDER_PRIORITY_MAP.NORMAL;
}

export function getOrderPlacedRoutingKey(priority?: string | null): string {
  const normalized = (priority ?? 'NORMAL').toLowerCase();
  return `${ORDER_PLACED_ROUTING_KEY}.${normalized}`;
}

export interface OrderPlacedItem {
  productId: number;
  quantity: number;
  unitPrice: number;
}

export interface OrderPlacedEvent {
  eventId: string;
  eventType: 'ORDER_PLACED';
  version: 1;
  occurredAt: string;
  data: {
    orderId: number;
    orderNumber: string;
    customerName: string;
    priority?: OrderPriority;
    totalAmount: number;
    items: OrderPlacedItem[];
  };
}
