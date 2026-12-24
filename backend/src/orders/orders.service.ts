import { Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes, randomUUID } from 'node:crypto';
import { mapPgError } from '../common/pg-error.util';
import { DatabaseService } from '../database/database.service';
import {
  OrderPlacedEvent,
  OrderPriority,
  getOrderPlacedRoutingKey,
} from '../messaging/messaging.constants';
import { CreateOrderDto } from './dto/create-order.dto';

export type OrderStatus = 'PENDING' | 'CONFIRMED' | 'FAILED';

export interface OrderItemRecord {
  id: number;
  orderId: number;
  productId: number;
  productName?: string;
  sku?: string;
  quantity: number;
  unitPrice: number;
}

export interface OrderRecord {
  id: number;
  orderNumber: string;
  customerName: string;
  status: OrderStatus;
  priority: OrderPriority;
  totalAmount: number;
  createdAt: string;
  updatedAt: string;
  items: OrderItemRecord[];
}

export interface OutboxEventRecord {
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

export interface ProcessedEventRecord {
  id: number;
  eventId: string;
  consumerName: string;
  processedAt: string;
}

export interface NotificationRecord {
  id: number;
  eventId: string;
  orderId: number;
  channel: string;
  message: string;
  status: string;
  createdAt: string;
}

export interface EventFlowStatus {
  outboxEvents: OutboxEventRecord[];
  processedEvents: ProcessedEventRecord[];
  notifications: NotificationRecord[];
}

interface OrderRow {
  id: number;
  order_number: string;
  customer_name: string;
  status: OrderStatus;
  priority?: OrderPriority;
  total_amount: string | number;
  created_at: Date | string;
  updated_at: Date | string;
}

interface OrderItemRow {
  id: number;
  order_id: number;
  product_id: number;
  product_name?: string;
  sku?: string;
  quantity: number;
  unit_price: string | number;
}

@Injectable()
export class OrdersService {
  constructor(private readonly db: DatabaseService) {}

  private toIso(val: Date | string): string {
    return val instanceof Date ? val.toISOString() : String(val);
  }

  private toOrderRecord(
    row: OrderRow,
    items: OrderItemRecord[],
  ): OrderRecord {
    return {
      id: row.id,
      orderNumber: row.order_number,
      customerName: row.customer_name,
      status: row.status,
      priority: row.priority ?? 'NORMAL',
      totalAmount: Number(row.total_amount),
      createdAt: this.toIso(row.created_at),
      updatedAt: this.toIso(row.updated_at),
      items,
    };
  }

  private toOrderItemRecord(row: OrderItemRow): OrderItemRecord {
    return {
      id: row.id,
      orderId: row.order_id,
      productId: row.product_id,
      ...(row.product_name !== undefined
        ? { productName: row.product_name }
        : {}),
      ...(row.sku !== undefined ? { sku: row.sku } : {}),
      quantity: Number(row.quantity),
      unitPrice: Number(row.unit_price),
    };
  }

  async createOrder(dto: CreateOrderDto): Promise<OrderRecord> {
    // Merge duplicate productIds in the request so each product has one line item
    const mergedQuantities = new Map<number, number>();
    for (const item of dto.items) {
      mergedQuantities.set(
        item.productId,
        (mergedQuantities.get(item.productId) ?? 0) + item.quantity,
      );
    }
    const productIds = Array.from(mergedQuantities.keys());

    try {
      return await this.db.withTransaction(async (client) => {
        const productsRes = await client.query<{
          id: number;
          sku: string;
          name: string;
          unit_price: string | number;
        }>(
          'SELECT id, sku, name, unit_price FROM products WHERE id = ANY($1::int[]);',
          [productIds],
        );

        const productMap = new Map(
          productsRes.rows.map((p) => [p.id, p]),
        );

        for (const productId of productIds) {
          if (!productMap.has(productId)) {
            throw new NotFoundException(`Product #${productId} not found.`);
          }
        }

        let totalAmount = 0;
        const resolvedItems = productIds.map((productId) => {
          const product = productMap.get(productId)!;
          const quantity = mergedQuantities.get(productId)!;
          const unitPrice = Number(product.unit_price);
          totalAmount += unitPrice * quantity;
          return {
            productId,
            sku: product.sku,
            productName: product.name,
            quantity,
            unitPrice,
          };
        });
        totalAmount = Number(totalAmount.toFixed(2));

        const orderNumber = `ORD-${Date.now()}-${randomBytes(2).toString('hex').toUpperCase()}`;
        const customerName = dto.customerName.trim();
        const priority: OrderPriority = dto.priority ?? 'NORMAL';

        const orderRes = await client.query<OrderRow>(
          `INSERT INTO orders (order_number, customer_name, status, priority, total_amount)
           VALUES ($1, $2, 'PENDING', $3, $4)
           RETURNING id, order_number, customer_name, status, priority, total_amount, created_at, updated_at;`,
          [orderNumber, customerName, priority, totalAmount],
        );
        const orderRow = orderRes.rows[0];

        const insertedItems: OrderItemRecord[] = [];
        for (const item of resolvedItems) {
          const itemRes = await client.query<OrderItemRow>(
            `INSERT INTO order_items (order_id, product_id, quantity, unit_price)
             VALUES ($1, $2, $3, $4)
             RETURNING id, order_id, product_id, quantity, unit_price;`,
            [orderRow.id, item.productId, item.quantity, item.unitPrice],
          );
          insertedItems.push(
            this.toOrderItemRecord({
              ...itemRes.rows[0],
              product_name: item.productName,
              sku: item.sku,
            }),
          );
        }

        const eventId = randomUUID();
        const routingKey = getOrderPlacedRoutingKey(priority);
        const event: OrderPlacedEvent = {
          eventId,
          eventType: 'ORDER_PLACED',
          version: 1,
          occurredAt: new Date().toISOString(),
          data: {
            orderId: orderRow.id,
            orderNumber: orderRow.order_number,
            customerName: orderRow.customer_name,
            priority,
            totalAmount,
            items: resolvedItems.map((i) => ({
              productId: i.productId,
              quantity: i.quantity,
              unitPrice: i.unitPrice,
            })),
          },
        };

        await client.query(
          `INSERT INTO outbox_events (event_id, event_type, routing_key, payload, status)
           VALUES ($1, $2, $3, $4::jsonb, 'PENDING');`,
          [
            eventId,
            event.eventType,
            routingKey,
            JSON.stringify(event),
          ],
        );

        return this.toOrderRecord(orderRow, insertedItems);
      });
    } catch (err) {
      const mapped = mapPgError(err);
      if (mapped) {
        throw mapped;
      }
      throw err;
    }
  }

  async findAll(limit = 50): Promise<OrderRecord[]> {
    const safeLimit = Math.min(Math.max(limit, 1), 100);
    const ordersRes = await this.db.query<OrderRow>(
      `SELECT id, order_number, customer_name, status, priority, total_amount, created_at, updated_at
       FROM orders
       ORDER BY created_at DESC, id DESC
       LIMIT $1;`,
      [safeLimit],
    );

    if (ordersRes.rows.length === 0) {
      return [];
    }

    const orderIds = ordersRes.rows.map((o) => o.id);
    const itemsRes = await this.db.query<OrderItemRow>(
      `SELECT oi.id, oi.order_id, oi.product_id, oi.quantity, oi.unit_price,
              p.name AS product_name, p.sku
       FROM order_items oi
       JOIN products p ON p.id = oi.product_id
       WHERE oi.order_id = ANY($1::int[])
       ORDER BY oi.id ASC;`,
      [orderIds],
    );

    const itemsByOrder = new Map<number, OrderItemRecord[]>();
    for (const row of itemsRes.rows) {
      const list = itemsByOrder.get(row.order_id) ?? [];
      list.push(this.toOrderItemRecord(row));
      itemsByOrder.set(row.order_id, list);
    }

    return ordersRes.rows.map((row) =>
      this.toOrderRecord(row, itemsByOrder.get(row.id) ?? []),
    );
  }

  async findOne(id: number): Promise<OrderRecord> {
    const orderRes = await this.db.query<OrderRow>(
      `SELECT id, order_number, customer_name, status, priority, total_amount, created_at, updated_at
       FROM orders
       WHERE id = $1;`,
      [id],
    );

    if (orderRes.rowCount === 0) {
      throw new NotFoundException(`Order #${id} not found.`);
    }

    const itemsRes = await this.db.query<OrderItemRow>(
      `SELECT oi.id, oi.order_id, oi.product_id, oi.quantity, oi.unit_price,
              p.name AS product_name, p.sku
       FROM order_items oi
       JOIN products p ON p.id = oi.product_id
       WHERE oi.order_id = $1
       ORDER BY oi.id ASC;`,
      [id],
    );

    return this.toOrderRecord(
      orderRes.rows[0],
      itemsRes.rows.map((r) => this.toOrderItemRecord(r)),
    );
  }

  async getEventFlowStatus(limit = 20): Promise<EventFlowStatus> {
    const safeLimit = Math.min(Math.max(limit, 1), 100);
    const [outboxRes, processedRes, notifRes] = await Promise.all([
      this.db.query<{
        id: number;
        event_id: string;
        event_type: string;
        routing_key: string;
        status: string;
        attempts: number;
        last_error: string | null;
        created_at: Date | string;
        published_at: Date | string | null;
      }>(
        `SELECT id, event_id, event_type, routing_key, status, attempts, last_error, created_at, published_at
         FROM outbox_events
         ORDER BY created_at DESC, id DESC
         LIMIT $1;`,
        [safeLimit],
      ),
      this.db.query<{
        id: number;
        event_id: string;
        consumer_name: string;
        processed_at: Date | string;
      }>(
        `SELECT id, event_id, consumer_name, processed_at
         FROM processed_events
         ORDER BY processed_at DESC, id DESC
         LIMIT $1;`,
        [safeLimit],
      ),
      this.db.query<{
        id: number;
        event_id: string;
        order_id: number;
        channel: string;
        message: string;
        status: string;
        created_at: Date | string;
      }>(
        `SELECT id, event_id, order_id, channel, message, status, created_at
         FROM notifications
         ORDER BY created_at DESC, id DESC
         LIMIT $1;`,
        [safeLimit],
      ),
    ]);

    return {
      outboxEvents: outboxRes.rows.map((r) => ({
        id: r.id,
        eventId: r.event_id,
        eventType: r.event_type,
        routingKey: r.routing_key,
        status: r.status,
        attempts: Number(r.attempts),
        lastError: r.last_error,
        createdAt: this.toIso(r.created_at),
        publishedAt: r.published_at ? this.toIso(r.published_at) : null,
      })),
      processedEvents: processedRes.rows.map((r) => ({
        id: r.id,
        eventId: r.event_id,
        consumerName: r.consumer_name,
        processedAt: this.toIso(r.processed_at),
      })),
      notifications: notifRes.rows.map((r) => ({
        id: r.id,
        eventId: r.event_id,
        orderId: r.order_id,
        channel: r.channel,
        message: r.message,
        status: r.status,
        createdAt: this.toIso(r.created_at),
      })),
    };
  }
}
