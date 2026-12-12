import { Controller, Get } from '@nestjs/common';
import { DashboardSummary, SummaryService } from './summary.service';

@Controller('dashboard')
export class SummaryController {
  constructor(private readonly summaryService: SummaryService) {}

  @Get('summary')
  getSummary(): Promise<DashboardSummary> {
    return this.summaryService.getSummary();
  }
}
