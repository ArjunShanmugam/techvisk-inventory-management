import { Injectable, Logger, OnModuleInit, Optional } from '@nestjs/common';
import type { Channel, ConsumeMessage } from 'amqplib';
import { DatabaseService } from '../database/database.service';
import {
  INVENTORY_ORDER_PLACED_QUEUE,
  INVENTORY_RETRY_ROUTING_KEY,
  OrderPlacedEvent,
} from '../messaging/messaging.constants';
import { RabbitMqService } from '../messaging/rabbitmq.service';
import { RealtimeService } from '../realtime/realtime.service';
import { RedisService } from '../redis/redis.service';

interface UpdatedProductSnapshot {
  id: number;
  name: string;
  currentStock: number;
  delta: number;
  updatedAt: string;
}

@Injectable()
export class InventoryConsumer implements OnModuleInit {
  private readonly logger = new Logger(InventoryConsumer.name);
  static readonly CONSUMER_NAME = 'InventoryConsumer';

  constructor(
    private readonly db: DatabaseService,
    private readonly rabbitMq: RabbitMqService,
    @Optional() private readonly redis?: RedisService,
    @Optional() private readonly realtime?: RealtimeService,
  ) {}

  async onModuleInit(): Promise<void> {
    if (process.env.RABBITMQ_ENABLED === 'false') {
      return;
    }
    const rawWorkers = Number(process.env.RABBITMQ_INVENTORY_WORKERS ?? 2);
    const workerCount =
      Number.isFinite(rawWorkers) && rawWorkers >= 1
        ? Math.floor(rawWorkers)
        : 2;

    for (let i = 1; i <= workerCount; i += 1) {
      const workerTag = `inventory-worker-${i}`;
      await this.rabbitMq.consume(
        INVENTORY_ORDER_PLACED_QUEUE,
        (msg, ch, tag) => this.handleMessage(msg, ch, tag),
        { consumerTag: workerTag },
      );
    }
  }

  async handleMessage(
    msg: ConsumeMessage,
    ch: Channel,
    consumerTag = 'inventory-worker-1',
  ): Promise<void> {
    try {
      const event = JSON.parse(msg.content.toString('utf8')) as OrderPlacedEvent;
      const headers = msg.properties.headers ?? {};

      this.logger.log(
        `[${consumerTag}] Handling order ${event.data.orderNumber} (priority=${event.data.priority ?? 'NORMAL'}, amqpPriority=${msg.properties.priority ?? 'default'})`,
      );

      const delayMs = Number(process.env.SIMULATE_INVENTORY_DELAY_MS ?? 0);
      if (Number.isFinite(delayMs) && delayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }

      if (
        headers['x-simulate-crash'] === true ||
        headers['x-simulate-crash'] === 'true'
      ) {
        throw new Error(
          `Simulated worker failure on ${consumerTag} (x-simulate-crash=true)`,
        );
      }

      await this.processEvent(event);
      ch.ack(msg);
    } catch (err) {
      this.rabbitMq.handleConsumerFailure(
        INVENTORY_RETRY_ROUTING_KEY,
        msg,
        ch,
        err,
        consumerTag,
      );
    }
  }

  async processEvent(event: OrderPlacedEvent): Promise<{
    duplicate: boolean;
    status?: 'CONFIRMED' | 'FAILED';
  }> {
    const { eventId, data } = event;
    const sortedItems = [...data.items].sort(
      (a, b) => a.productId - b.productId,
    );

    const outcome = await this.db.withTransaction(async (client) => {
      const idempRes = await client.query<{ id: number }>(
        `INSERT INTO processed_events (event_id, consumer_name)
         VALUES ($1, $2)
         ON CONFLICT (event_id, consumer_name) DO NOTHING
         RETURNING id;`,
        [eventId, InventoryConsumer.CONSUMER_NAME],
      );

      if (idempRes.rowCount === 0) {
        return { duplicate: true as const, updatedProducts: [] };
      }

      const lockedProducts = new Map<
        number,
        { id: number; name: string; currentStock: number }
      >();
      let insufficientReason: string | null = null;

      for (const item of sortedItems) {
        const lockRes = await client.query<{
          id: number;
          name: string;
          current_stock: number;
        }>(
          'SELECT id, name, current_stock FROM products WHERE id = $1 FOR UPDATE;',
          [item.productId],
        );

        if (lockRes.rowCount === 0) {
          insufficientReason = `Product #${item.productId} not found`;
          break;
        }

        const row = lockRes.rows[0];
        const available = Number(row.current_stock);
        if (available < item.quantity) {
          insufficientReason = `Insufficient stock for ${row.name} (available ${available}, requested ${item.quantity})`;
          break;
        }

        lockedProducts.set(item.productId, {
          id: row.id,
          name: row.name,
          currentStock: available,
        });
      }

      if (insufficientReason) {
        await client.query(
          `UPDATE orders SET status = 'FAILED', updated_at = NOW() WHERE id = $1;`,
          [data.orderId],
        );
        this.logger.warn(
          `Order ${data.orderNumber} marked FAILED: ${insufficientReason}`,
        );
        return {
          duplicate: false as const,
          status: 'FAILED' as const,
          updatedProducts: [] as UpdatedProductSnapshot[],
        };
      }

      const updatedProducts: UpdatedProductSnapshot[] = [];
      const reason = `Order ${data.orderNumber}`;

      for (const item of sortedItems) {
        const current = lockedProducts.get(item.productId)!;
        const nextStock = current.currentStock - item.quantity;

        await client.query(
          `INSERT INTO stock_movements (product_id, delta, reason)
           VALUES ($1, $2, $3);`,
          [item.productId, -item.quantity, reason],
        );

        const updateRes = await client.query<{
          id: number;
          name: string;
          current_stock: number;
          updated_at: Date | string;
        }>(
          `UPDATE products
           SET current_stock = $1, updated_at = NOW()
           WHERE id = $2
           RETURNING id, name, current_stock, updated_at;`,
          [nextStock, item.productId],
        );

        const updated = updateRes.rows[0];
        updatedProducts.push({
          id: updated.id,
          name: updated.name,
          currentStock: Number(updated.current_stock),
          delta: -item.quantity,
          updatedAt:
            updated.updated_at instanceof Date
              ? updated.updated_at.toISOString()
              : String(updated.updated_at),
        });
      }

      await client.query(
        `UPDATE orders SET status = 'CONFIRMED', updated_at = NOW() WHERE id = $1;`,
        [data.orderId],
      );

      return {
        duplicate: false as const,
        status: 'CONFIRMED' as const,
        updatedProducts,
      };
    });

    if (outcome.duplicate) {
      this.logger.debug(
        `Skipping duplicate event ${eventId} for ${InventoryConsumer.CONSUMER_NAME}.`,
      );
      return { duplicate: true };
    }

    for (const p of outcome.updatedProducts) {
      await this.redis?.invalidateProductCaches(p.id);
      await this.realtime?.publishProductUpsert('STOCK_ADJUSTED', {
        productId: p.id,
        name: p.name,
        currentStock: p.currentStock,
        delta: p.delta,
        reason: `Order ${data.orderNumber}`,
        updatedAt: p.updatedAt,
      });
    }

    return { duplicate: false, status: outcome.status };
  }
}
