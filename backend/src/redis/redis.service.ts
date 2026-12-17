import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import Redis from 'ioredis';

export type CacheStatus = 'HIT' | 'MISS' | 'BYPASS';

export type CacheReadResult<T> =
  | { status: 'HIT'; value: T }
  | { status: 'MISS' }
  | { status: 'BYPASS' };

@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private client: Redis | null = null;
  private isReady = false;
  readonly ttlSeconds: number;

  constructor() {
    this.ttlSeconds = Number(process.env.REDIS_TTL_SECONDS ?? 60);
  }

  onModuleInit(): void {
    const host = process.env.REDIS_HOST ?? 'localhost';
    const port = Number(process.env.REDIS_PORT ?? 6379);

    this.client = new Redis({
      host,
      port,
      connectTimeout: 2000,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      retryStrategy: (times) => Math.min(times * 500, 5000),
    });

    this.client.on('ready', () => {
      this.isReady = true;
      this.logger.log(`Connected to Redis at ${host}:${port}`);
    });

    this.client.on('close', () => {
      this.isReady = false;
    });

    this.client.on('error', (err) => {
      this.isReady = false;
      this.logger.warn(
        `Redis connection error (${host}:${port}): ${err.message}`,
      );
    });
  }

  async onModuleDestroy(): Promise<void> {
    if (!this.client) {
      return;
    }
    try {
      await this.client.quit();
    } catch {
      this.client.disconnect();
    } finally {
      this.isReady = false;
      this.client = null;
    }
  }

  async getJson<T>(key: string): Promise<CacheReadResult<T>> {
    if (!this.client || !this.isReady) {
      return { status: 'BYPASS' };
    }

    try {
      const raw = await this.client.get(key);
      if (raw === null) {
        return { status: 'MISS' };
      }
      return { status: 'HIT', value: JSON.parse(raw) as T };
    } catch (err) {
      this.logger.warn(
        `Redis GET failed for key "${key}"; bypassing cache: ${err instanceof Error ? err.message : String(err)}`,
      );
      return { status: 'BYPASS' };
    }
  }

  async setJson(
    key: string,
    value: unknown,
    ttlSeconds = this.ttlSeconds,
  ): Promise<void> {
    if (!this.client || !this.isReady) {
      return;
    }

    try {
      await this.client.set(key, JSON.stringify(value), 'EX', ttlSeconds);
    } catch (err) {
      this.logger.warn(
        `Redis SET failed for key "${key}": ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  async del(...keys: string[]): Promise<void> {
    if (!this.client || !this.isReady || keys.length === 0) {
      return;
    }

    try {
      await this.client.del(...keys);
    } catch (err) {
      this.logger.warn(
        `Redis DEL failed for keys [${keys.join(', ')}]: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  async delByPattern(pattern: string): Promise<void> {
    if (!this.client || !this.isReady) {
      return;
    }

    try {
      let cursor = '0';
      do {
        const [nextCursor, keys] = await this.client.scan(
          cursor,
          'MATCH',
          pattern,
          'COUNT',
          100,
        );
        cursor = nextCursor;
        if (keys.length > 0) {
          await this.client.del(...keys);
        }
      } while (cursor !== '0');
    } catch (err) {
      this.logger.warn(
        `Redis SCAN/DEL failed for pattern "${pattern}": ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  async invalidateProductCaches(productId?: number): Promise<void> {
    const keysToDelete = ['dashboard:summary'];
    if (productId !== undefined) {
      keysToDelete.push(`products:detail:${productId}`);
    }

    await Promise.all([
      this.del(...keysToDelete),
      this.delByPattern('products:list:*'),
    ]);
  }
}
