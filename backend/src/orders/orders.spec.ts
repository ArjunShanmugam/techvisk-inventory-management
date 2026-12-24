import {
  BadRequestException,
  NotFoundException,
  ValidationPipe,
} from '@nestjs/common';
import type { Channel, ConsumeMessage } from 'amqplib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DatabaseService } from '../database/database.service';
import {
  INVENTORY_ORDER_PLACED_QUEUE,
  INVENTORY_RETRY_ROUTING_KEY,
  NOTIFICATION_RETRY_ROUTING_KEY,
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
});
