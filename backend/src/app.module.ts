import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module';
import { CategoriesModule } from './categories/categories.module';
import { SummaryModule } from './dashboard/summary.module';
import { DatabaseModule } from './database/database.module';
import { MessagingModule } from './messaging/messaging.module';
import { MlModule } from './ml/ml.module';
import { OrdersModule } from './orders/orders.module';
import { ProductsModule } from './products/products.module';
import { RealtimeModule } from './realtime/realtime.module';
import { RedisModule } from './redis/redis.module';
import { StockModule } from './stock/stock.module';

@Module({
  imports: [
    DatabaseModule,
    RedisModule,
    RealtimeModule,
    MessagingModule,
    AuthModule,
    SummaryModule,
    CategoriesModule,
    ProductsModule,
    StockModule,
    OrdersModule,
    MlModule,
  ],
})
export class AppModule {}
