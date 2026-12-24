import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import {
  OrderPlacedEvent,
  OrderPriority,
  mapOrderPriorityToAmqp,
} from '../messaging/messaging.constants';
import { RabbitMqService } from '../messaging/rabbitmq.service';

interface PendingOutboxRow {
  id: number;
  event_id: string;
  event_type: string;
  routing_key: string;
  payload: unknown;
  attempts: number;
}

@Injectable()
export class OutboxPublisherService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OutboxPublisherService.name);
  private timer: NodeJS.Timeout | null = null;
  private isPolling = false;

  constructor(
    private readonly db: DatabaseService,
    private readonly rabbitMq: RabbitMqService,
  ) {}

  onModuleInit(): void {
    if (process.env.OUTBOX_PUBLISHER_ENABLED === 'false') {
      return;
    }

    const intervalMs = Number(process.env.OUTBOX_POLL_INTERVAL_MS ?? 2000);
    this.timer = setInterval(() => {
      void this.publishPendingEvents();
    }, intervalMs);
    this.logger.log(
      `OutboxPublisher started (poll interval: ${intervalMs}ms).`,
    );
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private extractPriority(payload: unknown): OrderPriority {
    const maybeEvent = payload as Partial<OrderPlacedEvent> | null;
    const raw = maybeEvent?.data?.priority;
    if (raw === 'LOW' || raw === 'NORMAL' || raw === 'HIGH' || raw === 'URGENT') {
      return raw;
    }
    return 'NORMAL';
  }

  async publishPendingEvents(): Promise<number> {
    if (this.isPolling || !this.rabbitMq.isConnected()) {
      return 0;
    }

    this.isPolling = true;
    let publishedCount = 0;

    try {
      const res = await this.db.query<PendingOutboxRow>(
        `SELECT id, event_id, event_type, routing_key, payload, attempts
         FROM outbox_events
         WHERE status = 'PENDING'
         ORDER BY created_at ASC, id ASC
         LIMIT 20;`,
      );

      for (const row of res.rows) {
        const priority = this.extractPriority(row.payload);
        const amqpPriority = mapOrderPriorityToAmqp(priority);

        try {
          await this.rabbitMq.publish(row.routing_key, row.payload, {
            messageId: row.event_id,
            priority: amqpPriority,
            headers: {
              'x-priority': priority.toLowerCase(),
              'x-region': 'global',
              'x-event-type': row.event_type,
            },
            publishFanout: true,
            publishHeaders: true,
          });

          await this.db.query(
            `UPDATE outbox_events
             SET status = 'PUBLISHED',
                 published_at = NOW(),
                 attempts = attempts + 1,
                 last_error = NULL
             WHERE id = $1;`,
            [row.id],
          );
          publishedCount += 1;
        } catch (err) {
          const nextAttempts = Number(row.attempts) + 1;
          const errMsg = err instanceof Error ? err.message : String(err);

          await this.db.query(
            `UPDATE outbox_events
             SET status = 'PENDING',
                 attempts = $1,
                 last_error = $2
             WHERE id = $3;`,
            [nextAttempts, errMsg, row.id],
          );
          this.logger.warn(
            `Publish confirm failed for outbox event ${row.event_id} (attempt ${nextAttempts}, keeping PENDING): ${errMsg}`,
          );
        }
      }
    } catch (err) {
      this.logger.error(
        'Error polling outbox_events',
        err instanceof Error ? err.stack : String(err),
      );
    } finally {
      this.isPolling = false;
    }

    return publishedCount;
  }
}
