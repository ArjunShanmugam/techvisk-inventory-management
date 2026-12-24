import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { Roles } from '../auth/roles.decorator';
import {
  ForecastsResponse,
  MlService,
  RetrainResponse,
  StockAnomalyRecord,
} from './ml.service';

@Controller('ml')
export class MlController {
  constructor(private readonly mlService: MlService) {}

  @Get('forecasts')
  @Roles('employee', 'manager', 'admin')
  async getForecasts(
    @Res({ passthrough: true }) res: Response,
  ): Promise<ForecastsResponse> {
    const { data, cacheStatus } = await this.mlService.getForecasts();
    res.setHeader('X-Cache', cacheStatus);
    return data;
  }

  @Get('anomalies')
  @Roles('employee', 'manager', 'admin')
  getAnomalies(@Query('limit') limit?: string): Promise<StockAnomalyRecord[]> {
    const parsed = limit ? Number(limit) : 50;
    return this.mlService.getAnomalies(Number.isFinite(parsed) ? parsed : 50);
  }

  @Post('retrain')
  @HttpCode(HttpStatus.OK)
  @Roles('admin', 'manager')
  retrain(): Promise<RetrainResponse> {
    return this.mlService.retrain();
  }
}
