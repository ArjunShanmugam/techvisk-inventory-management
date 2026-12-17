import { Controller, Get, Res } from '@nestjs/common';
import type { Response } from 'express';
import { Roles } from '../auth/roles.decorator';
import { setCacheHeaders } from '../common/cache-headers.util';
import { CacheStatus } from '../redis/redis.service';
import { DashboardSummary, SummaryService } from './summary.service';

@Controller('dashboard')
export class SummaryController {
  constructor(private readonly summaryService: SummaryService) {}

  @Get('summary')
  @Roles('employee', 'manager', 'admin')
  async getSummary(
    @Res({ passthrough: true }) res: Response,
  ): Promise<DashboardSummary> {
    const start = process.hrtime.bigint();
    let cacheStatus: CacheStatus = 'BYPASS';
    const summary = await this.summaryService.getSummary((status) => {
      cacheStatus = status;
    });
    setCacheHeaders(res, cacheStatus, start);
    return summary;
  }
}
