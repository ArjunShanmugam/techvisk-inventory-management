import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import type { Channel, ConsumeMessage } from 'amqplib';
import { DatabaseService } from '../database/database.service';
import {
  NOTIFICATION_ORDER_PLACED_QUEUE,
  NOTIFICATION_RETRY_ROUTING_KEY,
  OrderPlacedEvent,
} from '../messaging/messaging.constants';
import { RabbitMqService } from '../messaging/rabbitmq.service';

@Injectable()
export class NotificationConsumer implements OnModuleInit {
  private readonly logger = new Logger(NotificationConsumer.name);
  static readonly CONSUMER_NAME = 'NotificationConsumer';

  constructor(
    private readonly db: DatabaseService,
    private readonly rabbitMq: RabbitMqService,
  ) {}

  async onModuleInit(): Promise<void> {
    if (process.env.RABBITMQ_ENABLED === 'false') {
      return;
    }
    await this.rabbitMq.consume(
      NOTIFICATION_ORDER_PLACED_QUEUE,
      (msg, ch, tag) => this.handleMessage(msg, ch, tag),
      { consumerTag: 'notification-worker-1' },
    );
  }

  async handleMessage(
    msg: ConsumeMessage,
    ch: Channel,
    consumerTag = NotificationConsumer.CONSUMER_NAME,
  ): Promise<void> {
    try {
      const event = JSON.parse(msg.content.toString('utf8')) as OrderPlacedEvent;
      await this.processEvent(event);
      ch.ack(msg);
    } catch (err) {
      this.rabbitMq.handleConsumerFailure(
        NOTIFICATION_RETRY_ROUTING_KEY,
        msg,
        ch,
        err,
        consumerTag,
      );
    }
  }

  async processEvent(
    event: OrderPlacedEvent,
  ): Promise<{ duplicate: boolean }> {
    if (process.env.SIMULATE_NOTIFICATION_FAILURE === 'true') {
      throw new Error(
        'Simulated notification failure (SIMULATE_NOTIFICATION_FAILURE=true)',
      );
    }

    const { eventId, data } = event;

    const duplicate = await this.db.withTransaction(async (client) => {
      const idempRes = await client.query<{ id: number }>(
        `INSERT INTO processed_events (event_id, consumer_name)
         VALUES ($1, $2)
         ON CONFLICT (event_id, consumer_name) DO NOTHING
         RETURNING id;`,
        [eventId, NotificationConsumer.CONSUMER_NAME],
      );

      if (idempRes.rowCount === 0) {
        return true;
      }

      const message = `Order ${data.orderNumber} for ${data.customerName} ($${data.totalAmount.toFixed(2)}) received.`;
      await client.query(
        `INSERT INTO notifications (event_id, order_id, channel, message, status)
         VALUES ($1, $2, 'EMAIL', $3, 'SENT');`,
        [eventId, data.orderId, message],
      );

      return false;
    });

    if (duplicate) {
      this.logger.debug(
        `Skipping duplicate event ${eventId} for ${NotificationConsumer.CONSUMER_NAME}.`,
      );
    } else {
      this.logger.log(
        `Notification logged for order ${data.orderNumber} (event ${eventId}).`,
      );
    }

    return { duplicate };
  }
}
