import { Controller, Get } from '@nestjs/common';
import { Roles } from '../auth/roles.decorator';
import { DashboardSummary, SummaryService } from './summary.service';

@Controller('dashboard')
export class SummaryController {
  constructor(private readonly summaryService: SummaryService) {}

  @Get('summary')
  @Roles('employee', 'manager', 'admin')
  getSummary(): Promise<DashboardSummary> {
    return this.summaryService.getSummary();
  }
}
