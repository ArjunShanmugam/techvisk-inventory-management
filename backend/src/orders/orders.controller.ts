import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
  Query,
} from '@nestjs/common';
import { Roles } from '../auth/roles.decorator';
import {
  DlqDiscardResult,
  DlqPeekResult,
  DlqReplayResult,
  RabbitMqService,
} from '../messaging/rabbitmq.service';
import { CreateOrderDto } from './dto/create-order.dto';
import { DiscardDlqDto, ReplayDlqDto } from './dto/dlq.dto';
import {
  EventFlowStatus,
  OrderRecord,
  OrdersService,
} from './orders.service';

@Controller('orders')
export class OrdersController {
  constructor(
    private readonly ordersService: OrdersService,
    private readonly rabbitMq: RabbitMqService,
  ) {}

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

  @Get('dlq')
  @Roles('admin')
  peekDlq(@Query('limit') limit?: string): Promise<DlqPeekResult> {
    const parsed = limit ? Number(limit) : 50;
    return this.rabbitMq.peekDlq(Number.isFinite(parsed) ? parsed : 50);
  }

  @Post('dlq/replay')
  @HttpCode(HttpStatus.OK)
  @Roles('admin')
  replayDlq(@Body() dto: ReplayDlqDto): Promise<DlqReplayResult> {
    return this.rabbitMq.replayDlq(dto);
  }

  @Delete('dlq/discard')
  @HttpCode(HttpStatus.OK)
  @Roles('admin')
  discardDlq(@Body() dto: DiscardDlqDto): Promise<DlqDiscardResult> {
    return this.rabbitMq.discardDlq(dto);
  }

  @Get(':id')
  @Roles('employee', 'manager', 'admin')
  findOne(@Param('id', ParseIntPipe) id: number): Promise<OrderRecord> {
    return this.ordersService.findOne(id);
  }
}
