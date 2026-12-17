import type { Response } from 'express';
import type { CacheStatus } from '../redis/redis.service';

export function setCacheHeaders(
  res: Response,
  cacheStatus: CacheStatus,
  startHrTimeNs: bigint,
): void {
  const elapsedMs = Number(process.hrtime.bigint() - startHrTimeNs) / 1_000_000;
  res.setHeader('X-Cache', cacheStatus);
  res.setHeader('X-Response-Time-Ms', elapsedMs.toFixed(2));
}
