import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
  Query,
} from '@nestjs/common';
import { Roles } from '../auth/roles.decorator';
import { CreateOrderDto } from './dto/create-order.dto';
import {
  EventFlowStatus,
  OrderRecord,
  OrdersService,
} from './orders.service';

@Controller('orders')
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Roles('employee', 'manager', 'admin')
  createOrder(@Body() dto: CreateOrderDto): Promise<OrderRecord> {
    return this.ordersService.createOrder(dto);
  }

  @Get()
  @Roles('employee', 'manager', 'admin')
  findAll(@Query('limit') limit?: string): Promise<OrderRecord[]> {
    const parsed = limit ? Number(limit) : 50;
    return this.ordersService.findAll(Number.isFinite(parsed) ? parsed : 50);
  }

  @Get('events/status')
  @Roles('employee', 'manager', 'admin')
  getEventFlowStatus(@Query('limit') limit?: string): Promise<EventFlowStatus> {
    const parsed = limit ? Number(limit) : 20;
    return this.ordersService.getEventFlowStatus(
      Number.isFinite(parsed) ? parsed : 20,
    );
  }

  @Get(':id')
  @Roles('employee', 'manager', 'admin')
  findOne(@Param('id', ParseIntPipe) id: number): Promise<OrderRecord> {
    return this.ordersService.findOne(id);
  }
}
