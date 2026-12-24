import {
  BadRequestException,
  ExecutionContext,
  ForbiddenException,
  NotFoundException,
  ValidationPipe,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Channel, ConsumeMessage } from 'amqplib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RolesGuard } from '../auth/roles.guard';
import { DatabaseService } from '../database/database.service';
import {
  INVENTORY_ORDER_PLACED_QUEUE,
  INVENTORY_RETRY_ROUTING_KEY,
  NOTIFICATION_RETRY_ROUTING_KEY,
  ORDERS_DLQ,
  ORDERS_EXCHANGE,
  ORDERS_RETRY_EXCHANGE,
  OrderPlacedEvent,
  getOrderPlacedRoutingKey,
  mapOrderPriorityToAmqp,
} from '../messaging/messaging.constants';
import { RabbitMqService } from '../messaging/rabbitmq.service';
import { RealtimeService } from '../realtime/realtime.service';
import { RedisService } from '../redis/redis.service';
import { CreateOrderDto } from './dto/create-order.dto';
import { InventoryConsumer } from './inventory.consumer';
import { NotificationConsumer } from './notification.consumer';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';
import { OutboxPublisherService } from './outbox-publisher.service';

function makeEvent(overrides?: Partial<OrderPlacedEvent>): OrderPlacedEvent {
  return {
    eventId: '11111111-1111-4111-8111-111111111111',
    eventType: 'ORDER_PLACED',
    version: 1,
    occurredAt: '2026-12-20T09:00:00.000Z',
    data: {
      orderId: 10,
      orderNumber: 'ORD-1700000-ABCD',
      customerName: 'Acme Corp',
      priority: 'NORMAL',
      totalAmount: 1250,
      items: [{ productId: 1, quantity: 2, unitPrice: 625 }],
    },
    ...overrides,
  };
}

describe('Day 4 & Day 5: Orders & Advanced RabbitMQ Processing', () => {
  afterEach(() => {
    delete process.env.SIMULATE_NOTIFICATION_FAILURE;
    delete process.env.ORDER_EVENT_MAX_RETRIES;
    delete process.env.RABBITMQ_INVENTORY_WORKERS;
    delete process.env.RABBITMQ_ENABLED;
    delete process.env.SIMULATE_INVENTORY_DELAY_MS;
  });

  describe('Priority mapping & CreateOrderDto validation', () => {
    it('maps order priorities to RabbitMQ numeric priorities and routing keys', () => {
      expect(mapOrderPriorityToAmqp('LOW')).toBe(1);
      expect(mapOrderPriorityToAmqp('NORMAL')).toBe(5);
      expect(mapOrderPriorityToAmqp('HIGH')).toBe(8);
      expect(mapOrderPriorityToAmqp('URGENT')).toBe(10);
      expect(mapOrderPriorityToAmqp(undefined)).toBe(5);
      expect(getOrderPlacedRoutingKey('URGENT')).toBe('order.placed.urgent');
      expect(getOrderPlacedRoutingKey()).toBe('order.placed.normal');
    });

    it('rejects quantity: 0 and invalid priority with 400 BadRequestException', async () => {
      const pipe = new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      });

      await expect(
        pipe.transform(
          {
            customerName: 'Test Buyer',
            items: [{ productId: 1, quantity: 0 }],
          },
          { type: 'body', metatype: CreateOrderDto },
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        pipe.transform(
          {
            customerName: 'Test Buyer',
            priority: 'CRITICAL',
            items: [{ productId: 1, quantity: 1 }],
          },
          { type: 'body', metatype: CreateOrderDto },
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('OrdersService', () => {
    it('creates order with priority, order_items, and outbox_events in a single transaction', async () => {
      const queryMock = vi
        .fn()
        // 1. SELECT products
        .mockResolvedValueOnce({
          rowCount: 1,
          rows: [
            { id: 1, sku: 'SKU-1', name: 'Sensor', unit_price: '625.00' },
          ],
        })
        // 2. INSERT orders
        .mockResolvedValueOnce({
          rowCount: 1,
          rows: [
            {
              id: 10,
              order_number: 'ORD-1700000-ABCD',
              customer_name: 'Acme Corp',
              status: 'PENDING',
              priority: 'URGENT',
              total_amount: '1250.00',
              created_at: new Date('2026-12-20T09:00:00Z'),
              updated_at: new Date('2026-12-20T09:00:00Z'),
            },
          ],
        })
        // 3. INSERT order_items
        .mockResolvedValueOnce({
          rowCount: 1,
          rows: [
            {
              id: 101,
              order_id: 10,
              product_id: 1,
              quantity: 2,
              unit_price: '625.00',
            },
          ],
        })
        // 4. INSERT outbox_events
        .mockResolvedValueOnce({ rowCount: 1, rows: [] });

      const dbMock = {
        withTransaction: vi.fn(async (fn) => fn({ query: queryMock })),
      } as unknown as DatabaseService;

      const service = new OrdersService(dbMock);
      const order = await service.createOrder({
        customerName: 'Acme Corp',
        priority: 'URGENT',
        items: [
          { productId: 1, quantity: 1 },
          { productId: 1, quantity: 1 },
        ],
      });

      expect(dbMock.withTransaction).toHaveBeenCalledTimes(1);
      expect(order.status).toBe('PENDING');
      expect(order.priority).toBe('URGENT');
      expect(order.totalAmount).toBe(1250);
      expect(order.items).toHaveLength(1);
      expect(order.items[0].quantity).toBe(2);
      expect(queryMock.mock.calls[3][0]).toContain('INSERT INTO outbox_events');
      expect(queryMock.mock.calls[3][1][1]).toBe('ORDER_PLACED');
      expect(queryMock.mock.calls[3][1][2]).toBe('order.placed.urgent');
    });

    it('throws NotFoundException when a product does not exist', async () => {
      const queryMock = vi.fn().mockResolvedValueOnce({
        rowCount: 0,
        rows: [],
      });
      const dbMock = {
        withTransaction: vi.fn(async (fn) => fn({ query: queryMock })),
      } as unknown as DatabaseService;

      const service = new OrdersService(dbMock);
      await expect(
        service.createOrder({
          customerName: 'Acme Corp',
          items: [{ productId: 999, quantity: 1 }],
        }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('OutboxPublisherService', () => {
    it('publishes pending outbox events with AMQP priority, fanout, and headers, then marks PUBLISHED', async () => {
      const event = makeEvent({
        data: {
          orderId: 10,
          orderNumber: 'ORD-1700000-ABCD',
          customerName: 'Acme Corp',
          priority: 'URGENT',
          totalAmount: 1250,
          items: [{ productId: 1, quantity: 2, unitPrice: 625 }],
        },
      });
      const queryMock = vi
        .fn()
        .mockResolvedValueOnce({
          rowCount: 1,
          rows: [
            {
              id: 5,
              event_id: event.eventId,
              event_type: 'ORDER_PLACED',
              routing_key: 'order.placed.urgent',
              payload: event,
              attempts: 0,
            },
          ],
        })
        .mockResolvedValueOnce({ rowCount: 1, rows: [] });

      const dbMock = { query: queryMock } as unknown as DatabaseService;
      const rabbitMock = {
        isConnected: vi.fn(() => true),
        publish: vi.fn(async () => undefined),
      } as unknown as RabbitMqService;

      const publisher = new OutboxPublisherService(dbMock, rabbitMock);
      const count = await publisher.publishPendingEvents();

      expect(count).toBe(1);
      expect(rabbitMock.publish).toHaveBeenCalledWith(
        'order.placed.urgent',
        event,
        {
          messageId: event.eventId,
          priority: 10,
          headers: {
            'x-priority': 'urgent',
            'x-region': 'global',
            'x-event-type': 'ORDER_PLACED',
          },
          publishFanout: true,
          publishHeaders: true,
        },
      );
      expect(queryMock.mock.calls[1][0]).toContain("status = 'PUBLISHED'");
    });

    it('keeps outbox event PENDING, increments attempts, and records last_error when publisher confirm fails', async () => {
      const event = makeEvent();
      const queryMock = vi
        .fn()
        .mockResolvedValueOnce({
          rowCount: 1,
          rows: [
            {
              id: 5,
              event_id: event.eventId,
              event_type: 'ORDER_PLACED',
              routing_key: 'order.placed.normal',
              payload: event,
              attempts: 1,
            },
          ],
        })
        .mockResolvedValueOnce({ rowCount: 1, rows: [] });

      const dbMock = { query: queryMock } as unknown as DatabaseService;
      const rabbitMock = {
        isConnected: vi.fn(() => true),
        publish: vi.fn(async () => {
          throw new Error('Publisher confirm nack');
        }),
      } as unknown as RabbitMqService;

      const publisher = new OutboxPublisherService(dbMock, rabbitMock);
      const count = await publisher.publishPendingEvents();

      expect(count).toBe(0);
      expect(queryMock.mock.calls[1][0]).toContain("status = 'PENDING'");
      expect(queryMock.mock.calls[1][1]).toEqual([
        2,
        'Publisher confirm nack',
        5,
      ]);
    });
  });

  describe('RabbitMqService delayed retry & DLQ routing', () => {
    it('routes failed message to orders.retry.exchange and acks original when retries remain', () => {
      process.env.ORDER_EVENT_MAX_RETRIES = '3';
      const service = new RabbitMqService();
      const ch = {
        publish: vi.fn(),
        ack: vi.fn(),
        nack: vi.fn(),
      } as unknown as Channel;
      const msg = {
        content: Buffer.from('{"test":true}', 'utf8'),
        properties: {
          priority: 8,
          headers: { 'x-retry-count': 1 },
        },
      } as unknown as ConsumeMessage;

      service.handleConsumerFailure(
        INVENTORY_RETRY_ROUTING_KEY,
        msg,
        ch,
        new Error('Transient DB timeout'),
        'inventory-worker-2',
      );

      expect(ch.publish).toHaveBeenCalledWith(
        ORDERS_RETRY_EXCHANGE,
        INVENTORY_RETRY_ROUTING_KEY,
        msg.content,
        expect.objectContaining({
          persistent: true,
          priority: 8,
          headers: expect.objectContaining({
            'x-retry-count': 2,
            'x-last-error': 'Transient DB timeout',
          }),
        }),
      );
      expect(ch.ack).toHaveBeenCalledWith(msg);
      expect(ch.nack).not.toHaveBeenCalled();
    });

    it('nacks message to DLQ when max retries are exhausted', () => {
      process.env.ORDER_EVENT_MAX_RETRIES = '3';
      const service = new RabbitMqService();
      const ch = {
        publish: vi.fn(),
        ack: vi.fn(),
        nack: vi.fn(),
      } as unknown as Channel;
      const msg = {
        content: Buffer.from('{"test":true}', 'utf8'),
        properties: {
          headers: { 'x-retry-count': 3 },
        },
      } as unknown as ConsumeMessage;

      service.handleConsumerFailure(
        INVENTORY_RETRY_ROUTING_KEY,
        msg,
        ch,
        new Error('Permanent failure'),
        'inventory-worker-1',
      );

      expect(ch.publish).not.toHaveBeenCalled();
      expect(ch.ack).not.toHaveBeenCalled();
      expect(ch.nack).toHaveBeenCalledWith(msg, false, false);
    });
  });

  describe('InventoryConsumer', () => {
    it('registers RABBITMQ_INVENTORY_WORKERS tagged workers on init', async () => {
      process.env.RABBITMQ_INVENTORY_WORKERS = '2';
      const consumeMock = vi.fn(async () => undefined);
      const consumer = new InventoryConsumer(
        {} as DatabaseService,
        { consume: consumeMock } as unknown as RabbitMqService,
      );

      await consumer.onModuleInit();

      expect(consumeMock).toHaveBeenCalledTimes(2);
      expect(consumeMock).toHaveBeenNthCalledWith(
        1,
        INVENTORY_ORDER_PLACED_QUEUE,
        expect.any(Function),
        { consumerTag: 'inventory-worker-1' },
      );
      expect(consumeMock).toHaveBeenNthCalledWith(
        2,
        INVENTORY_ORDER_PLACED_QUEUE,
        expect.any(Function),
        { consumerTag: 'inventory-worker-2' },
      );
    });

    it('routes x-simulate-crash messages to delayed retry handler', async () => {
      const event = makeEvent();
      const dbMock = {
        withTransaction: vi.fn(),
      } as unknown as DatabaseService;
      const handleConsumerFailure = vi.fn();
      const consumer = new InventoryConsumer(dbMock, {
        handleConsumerFailure,
      } as unknown as RabbitMqService);

      const msg = {
        content: Buffer.from(JSON.stringify(event), 'utf8'),
        properties: { headers: { 'x-simulate-crash': true } },
      } as unknown as ConsumeMessage;
      const ch = { ack: vi.fn(), nack: vi.fn() } as unknown as Channel;

      await consumer.handleMessage(msg, ch, 'inventory-worker-2');

      expect(dbMock.withTransaction).not.toHaveBeenCalled();
      expect(handleConsumerFailure).toHaveBeenCalledWith(
        INVENTORY_RETRY_ROUTING_KEY,
        msg,
        ch,
        expect.any(Error),
        'inventory-worker-2',
      );
    });

    it('deducts stock with FOR UPDATE, records movement, confirms order, and invalidates caches', async () => {
      const event = makeEvent();
      const queryMock = vi
        .fn()
        // 1. processed_events insert
        .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 1 }] })
        // 2. SELECT ... FOR UPDATE
        .mockResolvedValueOnce({
          rowCount: 1,
          rows: [{ id: 1, name: 'Sensor', current_stock: 10 }],
        })
        // 3. INSERT stock_movements
        .mockResolvedValueOnce({ rowCount: 1, rows: [] })
        // 4. UPDATE products
        .mockResolvedValueOnce({
          rowCount: 1,
          rows: [
            {
              id: 1,
              name: 'Sensor',
              current_stock: 8,
              updated_at: new Date('2026-12-20T09:00:05Z'),
            },
          ],
        })
        // 5. UPDATE orders -> CONFIRMED
        .mockResolvedValueOnce({ rowCount: 1, rows: [] });

      const dbMock = {
        withTransaction: vi.fn(async (fn) => fn({ query: queryMock })),
      } as unknown as DatabaseService;
      const rabbitMock = {} as RabbitMqService;
      const redisMock = {
        invalidateProductCaches: vi.fn(async () => undefined),
      } as unknown as RedisService;
      const realtimeMock = {
        publishProductUpsert: vi.fn(async () => undefined),
      } as unknown as RealtimeService;

      const consumer = new InventoryConsumer(
        dbMock,
        rabbitMock,
        redisMock,
        realtimeMock,
      );
      const res = await consumer.processEvent(event);

      expect(res).toEqual({ duplicate: false, status: 'CONFIRMED' });
      expect(queryMock.mock.calls[1][0]).toContain('FOR UPDATE');
      expect(queryMock.mock.calls[2][1]).toEqual([
        1,
        -2,
        'Order ORD-1700000-ABCD',
      ]);
      expect(redisMock.invalidateProductCaches).toHaveBeenCalledWith(1);
      expect(realtimeMock.publishProductUpsert).toHaveBeenCalledWith(
        'STOCK_ADJUSTED',
        expect.objectContaining({ productId: 1, currentStock: 8, delta: -2 }),
      );
    });

    it('skips duplicate events idempotently', async () => {
      const event = makeEvent();
      const queryMock = vi.fn().mockResolvedValueOnce({ rowCount: 0, rows: [] });
      const dbMock = {
        withTransaction: vi.fn(async (fn) => fn({ query: queryMock })),
      } as unknown as DatabaseService;

      const consumer = new InventoryConsumer(dbMock, {} as RabbitMqService);
      const res = await consumer.processEvent(event);

      expect(res).toEqual({ duplicate: true });
      expect(queryMock).toHaveBeenCalledTimes(1);
    });

    it('marks order FAILED when stock is insufficient', async () => {
      const event = makeEvent();
      const queryMock = vi
        .fn()
        .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 1 }] })
        .mockResolvedValueOnce({
          rowCount: 1,
          rows: [{ id: 1, name: 'Sensor', current_stock: 1 }],
        })
        .mockResolvedValueOnce({ rowCount: 1, rows: [] });

      const dbMock = {
        withTransaction: vi.fn(async (fn) => fn({ query: queryMock })),
      } as unknown as DatabaseService;

      const consumer = new InventoryConsumer(dbMock, {} as RabbitMqService);
      const res = await consumer.processEvent(event);

      expect(res).toEqual({ duplicate: false, status: 'FAILED' });
      expect(queryMock.mock.calls[2][0]).toContain("status = 'FAILED'");
    });
  });

  describe('NotificationConsumer', () => {
    it('logs notification and records processed_events idempotently', async () => {
      const event = makeEvent();
      const queryMock = vi
        .fn()
        .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 1 }] })
        .mockResolvedValueOnce({ rowCount: 1, rows: [] });

      const dbMock = {
        withTransaction: vi.fn(async (fn) => fn({ query: queryMock })),
      } as unknown as DatabaseService;

      const consumer = new NotificationConsumer(dbMock, {} as RabbitMqService);
      const res = await consumer.processEvent(event);

      expect(res).toEqual({ duplicate: false });
      expect(queryMock.mock.calls[1][0]).toContain('INSERT INTO notifications');
    });

    it('routes failure to RabbitMQ delayed retry/DLQ handler when SIMULATE_NOTIFICATION_FAILURE=true', async () => {
      process.env.SIMULATE_NOTIFICATION_FAILURE = 'true';
      const event = makeEvent();
      const dbMock = {
        withTransaction: vi.fn(),
      } as unknown as DatabaseService;

      const handleConsumerFailure = vi.fn();
      const rabbitMock = {
        handleConsumerFailure,
      } as unknown as RabbitMqService;

      const consumer = new NotificationConsumer(dbMock, rabbitMock);
      const msg = {
        content: Buffer.from(JSON.stringify(event), 'utf8'),
        properties: { headers: {} },
      } as unknown as ConsumeMessage;
      const ch = { ack: vi.fn(), nack: vi.fn() } as unknown as Channel;

      await consumer.handleMessage(msg, ch);

      expect(dbMock.withTransaction).not.toHaveBeenCalled();
      expect(handleConsumerFailure).toHaveBeenCalledWith(
        NOTIFICATION_RETRY_ROUTING_KEY,
        msg,
        ch,
        expect.any(Error),
        NotificationConsumer.CONSUMER_NAME,
      );
    });
  });

  describe('Admin-Only DLQ Inspector, Replay & Discard', () => {
    function createConnectedRabbitMq(
      dlqMessages: ConsumeMessage[],
      publishConfirmImpl = vi.fn().mockResolvedValue(undefined),
    ) {
      const queueCopy = [...dlqMessages];
      const ch = {
        checkQueue: vi.fn(async () => ({
          queue: ORDERS_DLQ,
          messageCount: queueCopy.length,
          consumerCount: 0,
        })),
        get: vi.fn(async () => queueCopy.shift() ?? false),
        ack: vi.fn(),
        nack: vi.fn((msg: ConsumeMessage, _allUpTo?: boolean, requeue?: boolean) => {
          if (requeue) {
            queueCopy.push(msg);
          }
        }),
        purgeQueue: vi.fn(async () => {
          const count = queueCopy.length;
          queueCopy.length = 0;
          return { messageCount: count };
        }),
        close: vi.fn().mockResolvedValue(undefined),
      };

      const publishChannel = {
        publish: vi.fn(),
        waitForConfirms: publishConfirmImpl,
      };

      const connection = {
        createChannel: vi.fn().mockResolvedValue(ch),
      };

      const service = new RabbitMqService();
      (service as unknown as { connection: unknown }).connection = connection;
      (service as unknown as { publishChannel: unknown }).publishChannel =
        publishChannel;

      return { service, ch, publishChannel, queueCopy };
    }

    function makeDlqMessage(
      event: OrderPlacedEvent,
      headers: Record<string, unknown> = {},
    ): ConsumeMessage {
      return {
        content: Buffer.from(JSON.stringify(event), 'utf8'),
        fields: {
          deliveryTag: 1,
          redelivered: false,
          exchange: 'orders.dlx',
          routingKey: ORDERS_DLQ,
        },
        properties: {
          messageId: event.eventId,
          timestamp: 1766550000,
          headers: {
            'x-retry-count': 3,
            'x-last-error': 'Simulated poison error',
            'x-simulate-crash': true,
            'x-death': [
              {
                queue: INVENTORY_ORDER_PLACED_QUEUE,
                reason: 'rejected',
                exchange: ORDERS_EXCHANGE,
                'routing-keys': ['order.placed.urgent'],
                time: { '!': 'timestamp', value: 1766550000 },
              },
            ],
            ...headers,
          },
        },
      } as unknown as ConsumeMessage;
    }

    it('GET /api/orders/dlq peeks messages non-destructively with parsed metadata and totalCount', async () => {
      const event = makeEvent({
        eventId: 'dlq-evt-1',
        data: {
          orderId: 42,
          orderNumber: 'ORD-DLQ-42',
          customerName: 'Poison Corp',
          priority: 'URGENT',
          totalAmount: 2500,
          items: [{ productId: 1, quantity: 2, unitPrice: 1250 }],
        },
      });
      const msg = makeDlqMessage(event);
      const { service, ch, queueCopy } = createConnectedRabbitMq([msg]);
      const controller = new OrdersController(
        {} as OrdersService,
        service,
      );

      const res = await controller.peekDlq('10');

      expect(res.totalCount).toBe(1);
      expect(res.items).toHaveLength(1);
      expect(res.items[0]).toMatchObject({
        index: 0,
        messageId: 'dlq-evt-1',
        eventId: 'dlq-evt-1',
        originalRoutingKey: 'order.placed.urgent',
        retryCount: 3,
        reason: 'rejected',
        lastError: 'Simulated poison error',
      });
      expect(res.items[0].payload).toEqual(event);
      expect(res.items[0].enqueuedAt).toBe(
        new Date(1766550000 * 1000).toISOString(),
      );
      expect(ch.ack).not.toHaveBeenCalled();
      expect(ch.nack).toHaveBeenCalledWith(msg, false, true);
      expect(ch.close).toHaveBeenCalledTimes(1);
      expect(queueCopy).toHaveLength(1);
    });

    it('POST /api/orders/dlq/replay resets x-retry-count to 0, strips x-simulate-crash, republishes with confirms, and acks only after confirm', async () => {
      const event1 = makeEvent({ eventId: 'dlq-evt-1' });
      const event2 = makeEvent({ eventId: 'dlq-evt-2' });
      const msg1 = makeDlqMessage(event1);
      const msg2 = makeDlqMessage(event2, {
        'x-death': [
          {
            reason: 'expired',
            'routing-keys': ['order.placed.normal'],
          },
        ],
      });

      const callOrder: string[] = [];
      const waitForConfirms = vi.fn(async () => {
        callOrder.push('waitForConfirms');
      });

      const { service, ch, publishChannel } = createConnectedRabbitMq(
        [msg2, msg1],
        waitForConfirms,
      );
      ch.ack.mockImplementation(() => {
        callOrder.push('ack');
      });

      const controller = new OrdersController({} as OrdersService, service);
      const res = await controller.replayDlq({ eventId: 'dlq-evt-1' });

      expect(res).toEqual({ replayed: 1, remaining: 1 });
      expect(publishChannel.publish).toHaveBeenCalledWith(
        ORDERS_EXCHANGE,
        'order.placed.urgent',
        msg1.content,
        expect.objectContaining({
          persistent: true,
          headers: expect.objectContaining({
            'x-retry-count': 0,
          }),
        }),
      );
      const publishedHeaders =
        publishChannel.publish.mock.calls[0][3].headers;
      expect(publishedHeaders['x-simulate-crash']).toBeUndefined();
      expect(publishedHeaders['x-last-error']).toBeUndefined();
      expect(callOrder).toEqual(['waitForConfirms', 'ack']);
      expect(ch.ack).toHaveBeenCalledTimes(1);
      expect(ch.ack).toHaveBeenCalledWith(msg1);
      // Non-matching message must be requeued, not acked
      expect(ch.nack).toHaveBeenCalledWith(msg2, false, true);
    });

    it('POST /api/orders/dlq/replay does NOT ack DLQ message if publisher confirm fails', async () => {
      const msg = makeDlqMessage(makeEvent({ eventId: 'dlq-evt-fail' }));
      const waitForConfirms = vi
        .fn()
        .mockRejectedValueOnce(new Error('Broker confirm timeout'));
      const { service, ch } = createConnectedRabbitMq([msg], waitForConfirms);

      await expect(
        service.replayDlq({ eventId: 'dlq-evt-fail' }),
      ).rejects.toThrow('Broker confirm timeout');

      expect(ch.ack).not.toHaveBeenCalled();
      expect(ch.nack).toHaveBeenCalledWith(msg, false, true);
    });

    it('DELETE /api/orders/dlq/discard removes a targeted message or purges all messages', async () => {
      const msg1 = makeDlqMessage(makeEvent({ eventId: 'dlq-evt-1' }));
      const msg2 = makeDlqMessage(makeEvent({ eventId: 'dlq-evt-2' }));
      const { service, ch } = createConnectedRabbitMq([msg2, msg1]);
      const controller = new OrdersController({} as OrdersService, service);

      const singleRes = await controller.discardDlq({ eventId: 'dlq-evt-1' });
      expect(singleRes).toEqual({ discarded: 1, remaining: 1 });
      expect(ch.ack).toHaveBeenCalledWith(msg1);
      expect(ch.nack).toHaveBeenCalledWith(msg2, false, true);

      const purgeRes = await controller.discardDlq({ discardAll: true });
      expect(purgeRes).toEqual({ discarded: 1, remaining: 0 });
      expect(ch.purgeQueue).toHaveBeenCalledWith(ORDERS_DLQ);
    });

    it('enforces @Roles("admin") on all three /api/orders/dlq* endpoints (403 for employee and manager)', () => {
      const reflector = new Reflector();
      const guard = new RolesGuard(reflector);

      const handlers = [
        OrdersController.prototype.peekDlq,
        OrdersController.prototype.replayDlq,
        OrdersController.prototype.discardDlq,
      ];

      for (const handler of handlers) {
        const makeContext = (roles: string[]) =>
          ({
            switchToHttp: () => ({
              getRequest: () => ({ user: { roles } }),
            }),
            getHandler: () => handler,
            getClass: () => OrdersController,
          }) as unknown as ExecutionContext;

        expect(() => guard.canActivate(makeContext(['employee']))).toThrow(
          ForbiddenException,
        );
        expect(() => guard.canActivate(makeContext(['manager']))).toThrow(
          ForbiddenException,
        );
        expect(guard.canActivate(makeContext(['admin']))).toBe(true);
      }
    });
  });
});
