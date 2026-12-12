import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { AdjustStockDto } from './dto/adjust-stock.dto';
import { QueryMovementsDto } from './dto/query-movements.dto';
import {
  AdjustStockResult,
  StockMovementRecord,
  StockService,
} from './stock.service';

@Controller('stock')
export class StockController {
  constructor(private readonly stockService: StockService) {}

  @Post('adjust')
  adjustStock(@Body() dto: AdjustStockDto): Promise<AdjustStockResult> {
    return this.stockService.adjustStock(dto);
  }

  @Get('movements')
  findMovements(
    @Query() query: QueryMovementsDto,
  ): Promise<StockMovementRecord[]> {
    return this.stockService.findMovements(query);
  }
}
