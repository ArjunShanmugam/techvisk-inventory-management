import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { Pool, PoolClient, QueryResult, QueryResultRow } from 'pg';

@Injectable()
export class DatabaseService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DatabaseService.name);
  private readonly pool: Pool;

  constructor() {
    const connectionString = process.env.DATABASE_URL;
    const poolOptions = {
      max: Number(process.env.DB_POOL_MAX ?? 20),
      idleTimeoutMillis: Number(process.env.DB_POOL_IDLE_TIMEOUT_MS ?? 30_000),
      connectionTimeoutMillis: Number(
        process.env.DB_POOL_CONNECTION_TIMEOUT_MS ?? 5_000,
      ),
    };

    this.pool = connectionString
      ? new Pool({ connectionString, ...poolOptions })
      : new Pool({
          host: process.env.DB_HOST ?? 'localhost',
          port: Number(process.env.DB_PORT ?? 5432),
          user: process.env.DB_USER ?? 'postgres',
          password: process.env.DB_PASSWORD ?? 'postgres',
          database: process.env.DB_NAME ?? 'techvisk_inventory',
          ...poolOptions,
        });

    this.pool.on('error', (err) => {
      this.logger.error(
        'Unexpected PostgreSQL pool error',
        err instanceof Error ? err.stack : String(err),
      );
    });
  }

  async onModuleInit(): Promise<void> {
    if (process.env.DB_AUTO_INIT === 'false') {
      return;
    }

    const candidates = [
      path.join(__dirname, 'init.sql'),
      path.join(process.cwd(), 'src', 'database', 'init.sql'),
    ];
    const sqlPath = candidates.find((p) => fs.existsSync(p));
    if (!sqlPath) {
      this.logger.warn('init.sql not found; skipping schema auto-init.');
      return;
    }

    const ddl = fs.readFileSync(sqlPath, 'utf8');
    try {
      await this.pool.query(ddl);
      this.logger.log('PostgreSQL schema verified/initialized.');
    } catch (err) {
      this.logger.error(
        'Failed to initialize PostgreSQL schema on startup. Ensure PostgreSQL is running.',
        err instanceof Error ? err.stack : String(err),
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }

  async query<T extends QueryResultRow = QueryResultRow>(
    text: string,
    params: unknown[] = [],
  ): Promise<QueryResult<T>> {
    return this.pool.query<T>(text, params);
  }

  async withTransaction<T>(
    fn: (client: PoolClient) => Promise<T>,
  ): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackErr) {
        this.logger.error(
          'Transaction rollback failed',
          rollbackErr instanceof Error
            ? rollbackErr.stack
            : String(rollbackErr),
        );
      }
      throw err;
    } finally {
      client.release();
    }
  }
}
