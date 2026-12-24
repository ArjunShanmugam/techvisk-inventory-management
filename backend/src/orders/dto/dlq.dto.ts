import { IsBoolean, IsOptional, IsString } from 'class-validator';

export class ReplayDlqDto {
  @IsOptional()
  @IsString()
  eventId?: string;

  @IsOptional()
  @IsBoolean()
  replayAll?: boolean;
}

export class DiscardDlqDto {
  @IsOptional()
  @IsString()
  eventId?: string;

  @IsOptional()
  @IsBoolean()
  discardAll?: boolean;
}
