import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module';
import { CategoriesModule } from './categories/categories.module';
import { SummaryModule } from './dashboard/summary.module';
import { DatabaseModule } from './database/database.module';
import { ProductsModule } from './products/products.module';
import { StockModule } from './stock/stock.module';

@Module({
  imports: [
    DatabaseModule,
    AuthModule,
    SummaryModule,
    CategoriesModule,
    ProductsModule,
    StockModule,
  ],
})
export class AppModule {}
