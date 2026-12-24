import { Module } from '@nestjs/common';
import { InventoryConsumer } from './inventory.consumer';
import { NotificationConsumer } from './notification.consumer';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';
import { OutboxPublisherService } from './outbox-publisher.service';

@Module({
  controllers: [OrdersController],
  providers: [
    OrdersService,
    OutboxPublisherService,
    InventoryConsumer,
    NotificationConsumer,
  ],
  exports: [OrdersService],
})
export class OrdersModule {}
