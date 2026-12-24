import {
  BadRequestException,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import * as amqp from 'amqplib';
import type { Channel, ChannelModel, ConsumeMessage } from 'amqplib';
import {
  INVENTORY_ORDER_PLACED_QUEUE,
  INVENTORY_REQUEUE_ROUTING_KEY,
  INVENTORY_RETRY_QUEUE,
  INVENTORY_RETRY_ROUTING_KEY,
  NOTIFICATION_ORDER_PLACED_QUEUE,
  NOTIFICATION_REQUEUE_ROUTING_KEY,
  NOTIFICATION_RETRY_QUEUE,
  NOTIFICATION_RETRY_ROUTING_KEY,
  ORDERS_AUDIT_QUEUE,
  ORDERS_DLQ,
  ORDERS_DLQ_ROUTING_KEY,
  ORDERS_DLX,
  ORDERS_EXCHANGE,
  ORDERS_FANOUT_EXCHANGE,
  ORDERS_HEADERS_EXCHANGE,
  ORDERS_RETRY_EXCHANGE,
  ORDERS_URGENT_HEADERS_QUEUE,
  ORDER_PLACED_ROUTING_KEY,
  ORDER_PLACED_TOPIC_PATTERN,
  getOrderPlacedRoutingKey,
} from './messaging.constants';

export type QueueMessageHandler = (
  msg: ConsumeMessage,
  channel: Channel,
  consumerTag?: string,
) => Promise<void>;

export interface PublishOptions {
  messageId?: string;
  priority?: number;
  headers?: Record<string, unknown>;
  publishFanout?: boolean;
  publishHeaders?: boolean;
}

export interface ConsumeOptions {
  consumerTag?: string;
  prefetch?: number;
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

interface ConsumerRegistration {
  queue: string;
  handler: QueueMessageHandler;
  options: ConsumeOptions;
}

interface ActiveConsumer {
  channel: Channel;
  consumerTag: string;
}

@Injectable()
export class RabbitMqService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RabbitMqService.name);
  private connection: ChannelModel | null = null;
  private publishChannel: amqp.ConfirmChannel | null = null;
  private isShuttingDown = false;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private reconnectAttempt = 0;
  private readonly consumers: ConsumerRegistration[] = [];
  private activeConsumers: ActiveConsumer[] = [];
  private readonly inFlight = new Set<Promise<void>>();

  async onModuleInit(): Promise<void> {
    if (process.env.RABBITMQ_ENABLED === 'false') {
      this.logger.log('RabbitMQ disabled via RABBITMQ_ENABLED=false');
      return;
    }
    await this.connect();
  }

  async onModuleDestroy(): Promise<void> {
    this.isShuttingDown = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    // Stop receiving new messages on all worker channels first
    for (const active of this.activeConsumers) {
      try {
        await active.channel.cancel(active.consumerTag);
      } catch {
        // Ignore cancel errors during shutdown
      }
    }

    // Wait briefly for in-flight message handlers to complete before closing channels
    if (this.inFlight.size > 0) {
      this.logger.log(
        `Waiting for ${this.inFlight.size} in-flight RabbitMQ message(s) to finish...`,
      );
      await Promise.race([
        Promise.allSettled(Array.from(this.inFlight)),
        new Promise<void>((resolve) => setTimeout(resolve, 5000)),
      ]);
    }

    for (const active of this.activeConsumers) {
      try {
        await active.channel.close();
      } catch {
        // Ignore close errors during shutdown
      }
    }
    this.activeConsumers = [];

    try {
      await this.publishChannel?.close();
    } catch {
      // Ignore close errors during shutdown
    }
    try {
      await this.connection?.close();
    } catch {
      // Ignore close errors during shutdown
    }
    this.publishChannel = null;
    this.connection = null;
  }

  isConnected(): boolean {
    return this.connection !== null && this.publishChannel !== null;
  }

  private getUrl(): string {
    return process.env.RABBITMQ_URL ?? 'amqp://guest:guest@localhost:5672';
  }

  private getPrefetch(override?: number): number {
    const val = override ?? Number(process.env.RABBITMQ_PREFETCH ?? 1);
    return Number.isFinite(val) && val >= 1 ? Math.floor(val) : 1;
  }

  private async connect(): Promise<void> {
    if (this.isShuttingDown) {
      return;
    }

    const url = this.getUrl();
    try {
      const conn = await amqp.connect(url);
      const pubCh = await conn.createConfirmChannel();

      await this.assertTopology(pubCh);

      this.connection = conn;
      this.publishChannel = pubCh;
      this.activeConsumers = [];
      this.reconnectAttempt = 0;

      conn.on('error', (err) => {
        this.logger.warn(`RabbitMQ connection error: ${err.message}`);
      });

      conn.on('close', () => {
        this.logger.warn('RabbitMQ connection closed.');
        this.publishChannel = null;
        this.connection = null;
        this.activeConsumers = [];
        this.scheduleReconnect();
      });

      pubCh.on('error', (err) => {
        this.logger.warn(`RabbitMQ publish channel error: ${err.message}`);
      });

      this.logger.log(
        'Connected to RabbitMQ (ConfirmChannel) and Day 5 topology asserted.',
      );

      for (const reg of this.consumers) {
        await this.attachConsumer(reg.queue, reg.handler, reg.options);
      }
    } catch (err) {
      this.connection = null;
      this.publishChannel = null;
      this.activeConsumers = [];
      this.logger.warn(
        `Failed to connect to RabbitMQ (${err instanceof Error ? err.message : String(err)}); will retry.`,
      );
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect(): void {
    if (this.isShuttingDown || this.reconnectTimer) {
      return;
    }
    const delayMs = Math.min(1000 * 2 ** this.reconnectAttempt, 10_000);
    this.reconnectAttempt += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.connect();
    }, delayMs);
  }

  private async assertTopology(ch: Channel): Promise<void> {
    const messageTtl = Math.max(
      1000,
      Number(process.env.ORDER_MESSAGE_TTL_MS ?? 30_000),
    );
    const maxLength = Math.max(
      1,
      Number(process.env.ORDER_QUEUE_MAX_LENGTH ?? 100),
    );
    const retryDelayMs = Math.max(
      500,
      Number(process.env.ORDER_RETRY_DELAY_MS ?? 5000),
    );

    // Exchanges
    await ch.assertExchange(ORDERS_EXCHANGE, 'topic', { durable: true });
    await ch.assertExchange(ORDERS_FANOUT_EXCHANGE, 'fanout', {
      durable: true,
    });
    await ch.assertExchange(ORDERS_HEADERS_EXCHANGE, 'headers', {
      durable: true,
    });
    await ch.assertExchange(ORDERS_RETRY_EXCHANGE, 'direct', { durable: true });
    await ch.assertExchange(ORDERS_DLX, 'direct', { durable: true });

    // Dead-letter queue
    await ch.assertQueue(ORDERS_DLQ, { durable: true });
    await ch.bindQueue(ORDERS_DLQ, ORDERS_DLX, ORDERS_DLQ_ROUTING_KEY);

    // Fanout audit queue
    await ch.assertQueue(ORDERS_AUDIT_QUEUE, { durable: true });
    await ch.bindQueue(ORDERS_AUDIT_QUEUE, ORDERS_FANOUT_EXCHANGE, '');

    // Headers urgent queue (demonstrates headers exchange routing)
    await ch.assertQueue(ORDERS_URGENT_HEADERS_QUEUE, { durable: true });
    await ch.bindQueue(ORDERS_URGENT_HEADERS_QUEUE, ORDERS_HEADERS_EXCHANGE, '', {
      'x-match': 'all',
      'x-priority': 'urgent',
    });

    // Primary Inventory v2 queue (priority + TTL + max-length + DLX)
    await ch.assertQueue(INVENTORY_ORDER_PLACED_QUEUE, {
      durable: true,
      maxPriority: 10,
      messageTtl,
      maxLength,
      deadLetterExchange: ORDERS_DLX,
      deadLetterRoutingKey: ORDERS_DLQ_ROUTING_KEY,
    });
    await ch.bindQueue(
      INVENTORY_ORDER_PLACED_QUEUE,
      ORDERS_EXCHANGE,
      ORDER_PLACED_TOPIC_PATTERN,
    );
    await ch.bindQueue(
      INVENTORY_ORDER_PLACED_QUEUE,
      ORDERS_EXCHANGE,
      ORDER_PLACED_ROUTING_KEY,
    );
    await ch.bindQueue(
      INVENTORY_ORDER_PLACED_QUEUE,
      ORDERS_EXCHANGE,
      INVENTORY_REQUEUE_ROUTING_KEY,
    );

    // Primary Notification v2 queue (priority + DLX)
    await ch.assertQueue(NOTIFICATION_ORDER_PLACED_QUEUE, {
      durable: true,
      maxPriority: 10,
      deadLetterExchange: ORDERS_DLX,
      deadLetterRoutingKey: ORDERS_DLQ_ROUTING_KEY,
    });
    await ch.bindQueue(
      NOTIFICATION_ORDER_PLACED_QUEUE,
      ORDERS_EXCHANGE,
      ORDER_PLACED_TOPIC_PATTERN,
    );
    await ch.bindQueue(
      NOTIFICATION_ORDER_PLACED_QUEUE,
      ORDERS_EXCHANGE,
      ORDER_PLACED_ROUTING_KEY,
    );
    await ch.bindQueue(
      NOTIFICATION_ORDER_PLACED_QUEUE,
      ORDERS_EXCHANGE,
      NOTIFICATION_REQUEUE_ROUTING_KEY,
    );

    // Delayed retry queues (TTL -> dead-letter back to orders.exchange)
    await ch.assertQueue(INVENTORY_RETRY_QUEUE, {
      durable: true,
      messageTtl: retryDelayMs,
      deadLetterExchange: ORDERS_EXCHANGE,
      deadLetterRoutingKey: INVENTORY_REQUEUE_ROUTING_KEY,
    });
    await ch.bindQueue(
      INVENTORY_RETRY_QUEUE,
      ORDERS_RETRY_EXCHANGE,
      INVENTORY_RETRY_ROUTING_KEY,
    );

    await ch.assertQueue(NOTIFICATION_RETRY_QUEUE, {
      durable: true,
      messageTtl: retryDelayMs,
      deadLetterExchange: ORDERS_EXCHANGE,
      deadLetterRoutingKey: NOTIFICATION_REQUEUE_ROUTING_KEY,
    });
    await ch.bindQueue(
      NOTIFICATION_RETRY_QUEUE,
      ORDERS_RETRY_EXCHANGE,
      NOTIFICATION_RETRY_ROUTING_KEY,
    );
  }

  async publish(
    routingKey: string,
    payload: unknown,
    messageIdOrOptions?: string | PublishOptions,
  ): Promise<void> {
    if (!this.publishChannel) {
      throw new Error('RabbitMQ channel is not connected');
    }

    const opts: PublishOptions =
      typeof messageIdOrOptions === 'string'
        ? { messageId: messageIdOrOptions }
        : (messageIdOrOptions ?? {});

    const buffer = Buffer.from(JSON.stringify(payload), 'utf8');
    const baseProperties: amqp.Options.Publish = {
      persistent: true,
      contentType: 'application/json',
      messageId: opts.messageId,
      priority: opts.priority,
      headers: opts.headers,
      timestamp: Math.floor(Date.now() / 1000),
    };

    this.publishChannel.publish(
      ORDERS_EXCHANGE,
      routingKey,
      buffer,
      baseProperties,
    );

    if (opts.publishFanout) {
      this.publishChannel.publish(
        ORDERS_FANOUT_EXCHANGE,
        '',
        buffer,
        baseProperties,
      );
    }

    if (opts.publishHeaders) {
      this.publishChannel.publish(
        ORDERS_HEADERS_EXCHANGE,
        '',
        buffer,
        baseProperties,
      );
    }

    await this.publishChannel.waitForConfirms();
  }

  async consume(
    queue: string,
    handler: QueueMessageHandler,
    options: ConsumeOptions = {},
  ): Promise<void> {
    this.consumers.push({ queue, handler, options });
    if (this.connection) {
      await this.attachConsumer(queue, handler, options);
    }
  }

  private async attachConsumer(
    queue: string,
    handler: QueueMessageHandler,
    options: ConsumeOptions,
  ): Promise<void> {
    if (!this.connection || this.isShuttingDown) {
      return;
    }
    const ch = await this.connection.createChannel();
    const prefetch = this.getPrefetch(options.prefetch);
    await ch.prefetch(prefetch);

    ch.on('error', (err) => {
      this.logger.warn(
        `Consumer channel error (${options.consumerTag ?? queue}): ${err.message}`,
      );
    });

    const result = await ch.consume(
      queue,
      (msg) => {
        if (!msg) {
          return;
        }
        const task = handler(msg, ch, options.consumerTag).finally(() => {
          this.inFlight.delete(task);
        });
        this.inFlight.add(task);
      },
      {
        noAck: false,
        ...(options.consumerTag ? { consumerTag: options.consumerTag } : {}),
      },
    );

    const activeTag = options.consumerTag ?? result.consumerTag;
    this.activeConsumers.push({ channel: ch, consumerTag: activeTag });
    this.logger.log(
      `Registered consumer "${activeTag}" on queue "${queue}" (prefetch=${prefetch}).`,
    );
  }

  /**
   * Routes a failed message to `orders.retry.exchange` for delayed retry up to `maxRetries`
   * using `x-retry-count`, or dead-letters it via `nack(msg, false, false)` once retries are exhausted.
   */
  handleConsumerFailure(
    retryRoutingKey: string,
    msg: ConsumeMessage,
    ch: Channel,
    err: unknown,
    consumerName: string,
  ): void {
    const maxRetries = Number(process.env.ORDER_EVENT_MAX_RETRIES ?? 3);
    const headers = msg.properties.headers ?? {};
    const currentRetry = Number(headers['x-retry-count'] ?? 0);
    const errMsg = err instanceof Error ? err.message : String(err);

    if (currentRetry < maxRetries) {
      const nextRetry = currentRetry + 1;
      const delayMs = Number(process.env.ORDER_RETRY_DELAY_MS ?? 5000);
      this.logger.warn(
        `[${consumerName}] Error processing message (attempt ${nextRetry}/${maxRetries}): ${errMsg}. Routing to ${ORDERS_RETRY_EXCHANGE} (${retryRoutingKey}, delay=${delayMs}ms).`,
      );
      ch.publish(ORDERS_RETRY_EXCHANGE, retryRoutingKey, msg.content, {
        ...msg.properties,
        persistent: true,
        headers: {
          ...headers,
          'x-retry-count': nextRetry,
          'x-last-error': errMsg,
        },
      });
      ch.ack(msg);
    } else {
      this.logger.error(
        `[${consumerName}] Exhausted ${maxRetries} retries (${errMsg}). Routing message to DLQ (${ORDERS_DLQ}).`,
      );
      ch.nack(msg, false, false);
    }
  }

  private parseMessagePayload(msg: amqp.Message): unknown {
    const raw = msg.content.toString('utf8');
    try {
      return JSON.parse(raw) as unknown;
    } catch {
      return { raw };
    }
  }

  private extractEventId(msg: amqp.Message, payload: unknown): string | null {
    if (
      payload &&
      typeof payload === 'object' &&
      'eventId' in payload &&
      typeof (payload as { eventId?: unknown }).eventId === 'string'
    ) {
      return (payload as { eventId: string }).eventId;
    }
    return msg.properties.messageId ?? null;
  }

  private extractOriginalRoutingKey(
    msg: amqp.Message,
    payload: unknown,
  ): string {
    const headers = msg.properties.headers ?? {};
    const explicit = headers['x-original-routing-key'];
    if (typeof explicit === 'string' && explicit.trim().length > 0) {
      return explicit.trim();
    }

    const xDeath = headers['x-death'];
    if (Array.isArray(xDeath)) {
      for (const entry of xDeath) {
        if (entry && typeof entry === 'object') {
          const routingKeys = entry['routing-keys'];
          if (Array.isArray(routingKeys) && typeof routingKeys[0] === 'string') {
            if (routingKeys[0].startsWith(ORDER_PLACED_ROUTING_KEY)) {
              return routingKeys[0];
            }
          }
        }
      }
      const firstKeys = xDeath[0]?.['routing-keys'];
      if (Array.isArray(firstKeys) && typeof firstKeys[0] === 'string') {
        return firstKeys[0];
      }
    }

    if (
      payload &&
      typeof payload === 'object' &&
      'data' in payload &&
      (payload as { data?: { priority?: string } }).data?.priority
    ) {
      return getOrderPlacedRoutingKey(
        (payload as { data: { priority?: string } }).data.priority,
      );
    }

    return ORDER_PLACED_ROUTING_KEY;
  }

  private extractEnqueuedAt(msg: amqp.Message): string | null {
    const headers = msg.properties.headers ?? {};
    const xDeath = headers['x-death'];
    if (Array.isArray(xDeath) && xDeath[0] && typeof xDeath[0] === 'object') {
      const timeVal: unknown = xDeath[0].time;
      if (timeVal instanceof Date) {
        return timeVal.toISOString();
      }
      if (
        timeVal &&
        typeof timeVal === 'object' &&
        'value' in timeVal &&
        typeof (timeVal as { value?: unknown }).value === 'number'
      ) {
        return new Date(
          (timeVal as { value: number }).value * 1000,
        ).toISOString();
      }
      if (typeof timeVal === 'number') {
        return new Date(timeVal * 1000).toISOString();
      }
    }
    if (typeof msg.properties.timestamp === 'number') {
      return new Date(msg.properties.timestamp * 1000).toISOString();
    }
    return null;
  }

  private parseDlqMessage(msg: amqp.Message, index: number): DlqMessageItem {
    const payload = this.parseMessagePayload(msg);
    const headers = msg.properties.headers ?? {};
    const eventId = this.extractEventId(msg, payload);
    const xDeath = headers['x-death'];
    const firstDeath =
      Array.isArray(xDeath) && xDeath[0] && typeof xDeath[0] === 'object'
        ? xDeath[0]
        : undefined;

    const reason =
      typeof firstDeath?.reason === 'string' ? firstDeath.reason : 'unknown';

    const headerError = headers['x-last-error'];
    const payloadError =
      payload &&
      typeof payload === 'object' &&
      'lastError' in payload &&
      typeof (payload as { lastError?: unknown }).lastError === 'string'
        ? (payload as { lastError: string }).lastError
        : null;

    return {
      index,
      messageId: msg.properties.messageId ?? eventId,
      eventId,
      originalRoutingKey: this.extractOriginalRoutingKey(msg, payload),
      retryCount: Number(headers['x-retry-count'] ?? 0) || 0,
      reason,
      lastError:
        typeof headerError === 'string' ? headerError : payloadError,
      payload,
      enqueuedAt: this.extractEnqueuedAt(msg),
    };
  }

  async peekDlq(limit = 50): Promise<DlqPeekResult> {
    if (!this.connection) {
      throw new ServiceUnavailableException('RabbitMQ is not connected.');
    }

    const safeLimit = Math.min(Math.max(1, Math.floor(limit)), 200);
    const ch = await this.connection.createChannel();
    const peeked: amqp.GetMessage[] = [];

    try {
      const queueInfo = await ch.checkQueue(ORDERS_DLQ);
      while (peeked.length < safeLimit) {
        const msg = await ch.get(ORDERS_DLQ, { noAck: false });
        if (!msg) {
          break;
        }
        peeked.push(msg);
      }

      const items = peeked.map((msg, idx) => this.parseDlqMessage(msg, idx));
      return {
        items,
        totalCount: queueInfo.messageCount,
      };
    } finally {
      for (const msg of peeked) {
        try {
          ch.nack(msg, false, true);
        } catch {
          // Ignore nack errors if channel is already closing
        }
      }
      try {
        await ch.close();
      } catch {
        // Ignore close errors
      }
    }
  }

  async replayDlq(options: {
    eventId?: string;
    replayAll?: boolean;
  }): Promise<DlqReplayResult> {
    const { eventId, replayAll } = options;
    if (!replayAll && !eventId) {
      throw new BadRequestException(
        'Provide either eventId or replayAll: true.',
      );
    }
    if (!this.connection || !this.publishChannel) {
      throw new ServiceUnavailableException('RabbitMQ is not connected.');
    }

    const ch = await this.connection.createChannel();
    const toRequeue: amqp.GetMessage[] = [];
    let replayed = 0;

    try {
      const queueInfo = await ch.checkQueue(ORDERS_DLQ);
      const maxToScan = queueInfo.messageCount;

      for (let i = 0; i < maxToScan; i++) {
        const msg = await ch.get(ORDERS_DLQ, { noAck: false });
        if (!msg) {
          break;
        }

        const payload = this.parseMessagePayload(msg);
        const msgEventId = this.extractEventId(msg, payload);
        const matches =
          Boolean(replayAll) || (Boolean(eventId) && msgEventId === eventId);

        if (!matches) {
          toRequeue.push(msg);
          continue;
        }

        const routingKey = this.extractOriginalRoutingKey(msg, payload);
        const existingHeaders = { ...(msg.properties.headers ?? {}) };
        delete existingHeaders['x-simulate-crash'];
        delete existingHeaders['x-last-error'];

        const replayHeaders: Record<string, unknown> = {
          ...existingHeaders,
          'x-retry-count': 0,
          'x-replayed-at': new Date().toISOString(),
        };

        try {
          this.publishChannel.publish(ORDERS_EXCHANGE, routingKey, msg.content, {
            ...msg.properties,
            persistent: true,
            headers: replayHeaders,
            timestamp: Math.floor(Date.now() / 1000),
          });
          await this.publishChannel.waitForConfirms();
          ch.ack(msg);
          replayed += 1;
        } catch (err) {
          toRequeue.push(msg);
          throw err;
        }

        if (!replayAll && eventId) {
          break;
        }
      }

      for (const msg of toRequeue.splice(0, toRequeue.length)) {
        ch.nack(msg, false, true);
      }

      const after = await ch.checkQueue(ORDERS_DLQ);
      return {
        replayed,
        remaining: after.messageCount,
      };
    } finally {
      for (const msg of toRequeue) {
        try {
          ch.nack(msg, false, true);
        } catch {
          // Ignore nack errors if channel is already closing
        }
      }
      try {
        await ch.close();
      } catch {
        // Ignore close errors
      }
    }
  }

  async discardDlq(options: {
    eventId?: string;
    discardAll?: boolean;
  }): Promise<DlqDiscardResult> {
    const { eventId, discardAll } = options;
    if (!discardAll && !eventId) {
      throw new BadRequestException(
        'Provide either eventId or discardAll: true.',
      );
    }
    if (!this.connection) {
      throw new ServiceUnavailableException('RabbitMQ is not connected.');
    }

    const ch = await this.connection.createChannel();
    const toRequeue: amqp.GetMessage[] = [];
    let discarded = 0;

    try {
      if (discardAll) {
        const purged = await ch.purgeQueue(ORDERS_DLQ);
        return {
          discarded: purged.messageCount,
          remaining: 0,
        };
      }

      const queueInfo = await ch.checkQueue(ORDERS_DLQ);
      const maxToScan = queueInfo.messageCount;

      for (let i = 0; i < maxToScan; i++) {
        const msg = await ch.get(ORDERS_DLQ, { noAck: false });
        if (!msg) {
          break;
        }

        const payload = this.parseMessagePayload(msg);
        const msgEventId = this.extractEventId(msg, payload);

        if (msgEventId === eventId) {
          ch.ack(msg);
          discarded += 1;
          break;
        }

        toRequeue.push(msg);
      }

      for (const msg of toRequeue.splice(0, toRequeue.length)) {
        ch.nack(msg, false, true);
      }

      const after = await ch.checkQueue(ORDERS_DLQ);
      return {
        discarded,
        remaining: after.messageCount,
      };
    } finally {
      for (const msg of toRequeue) {
        try {
          ch.nack(msg, false, true);
        } catch {
          // Ignore nack errors if channel is already closing
        }
      }
      try {
        await ch.close();
      } catch {
        // Ignore close errors
      }
    }
  }
}
