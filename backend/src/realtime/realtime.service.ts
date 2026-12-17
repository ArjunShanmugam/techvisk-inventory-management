import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { cert, getApp, getApps, initializeApp } from 'firebase-admin/app';
import { Database, getDatabase } from 'firebase-admin/database';

export type InventoryEventType =
  | 'STOCK_ADJUSTED'
  | 'PRODUCT_CREATED'
  | 'PRODUCT_UPDATED'
  | 'PRODUCT_DELETED';

export interface LiveProductPayload {
  productId: number;
  name: string;
  currentStock: number;
  delta?: number;
  reason?: string;
  updatedAt: string;
}

export interface InventoryLatestEvent {
  type: InventoryEventType;
  productId: number;
  name?: string;
  currentStock?: number;
  delta?: number;
  reason?: string;
  updatedAt: string;
}

@Injectable()
export class RealtimeService implements OnModuleInit {
  private readonly logger = new Logger(RealtimeService.name);
  private db: Database | null = null;
  private enabled = false;

  onModuleInit(): void {
    const databaseURL = process.env.FIREBASE_DATABASE_URL?.trim();
    const projectId = process.env.FIREBASE_PROJECT_ID?.trim();
    const clientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim();
    const privateKeyRaw = process.env.FIREBASE_PRIVATE_KEY?.trim();

    if (!databaseURL || !projectId || !clientEmail || !privateKeyRaw) {
      this.enabled = false;
      this.logger.warn(
        'Firebase Realtime Database credentials not configured; running RealtimeService in disabled/no-op mode.',
      );
      return;
    }

    try {
      const privateKey = privateKeyRaw.replace(/\\n/g, '\n');
      const app =
        getApps().length > 0
          ? getApp()
          : initializeApp({
              credential: cert({
                projectId,
                clientEmail,
                privateKey,
              }),
              databaseURL,
            });

      this.db = getDatabase(app);
      this.enabled = true;
      this.logger.log(`Firebase Realtime Database initialized (${databaseURL})`);
    } catch (err) {
      this.enabled = false;
      this.db = null;
      this.logger.warn(
        `Failed to initialize Firebase Realtime Database; running in disabled/no-op mode: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  async publishProductUpsert(
    type: Exclude<InventoryEventType, 'PRODUCT_DELETED'>,
    payload: LiveProductPayload,
  ): Promise<void> {
    if (!this.enabled || !this.db) {
      return;
    }

    const event: InventoryLatestEvent = {
      type,
      productId: payload.productId,
      name: payload.name,
      currentStock: payload.currentStock,
      ...(payload.delta !== undefined ? { delta: payload.delta } : {}),
      ...(payload.reason !== undefined ? { reason: payload.reason } : {}),
      updatedAt: payload.updatedAt,
    };

    try {
      await Promise.all([
        this.db.ref(`inventory/live/${payload.productId}`).set(payload),
        this.db.ref('inventory/events/latest').set(event),
      ]);
    } catch (err) {
      this.logger.warn(
        `Firebase publishProductUpsert failed for product #${payload.productId}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  async publishProductDeleted(productId: number): Promise<void> {
    if (!this.enabled || !this.db) {
      return;
    }

    const event: InventoryLatestEvent = {
      type: 'PRODUCT_DELETED',
      productId,
      updatedAt: new Date().toISOString(),
    };

    try {
      await Promise.all([
        this.db.ref(`inventory/live/${productId}`).remove(),
        this.db.ref('inventory/events/latest').set(event),
      ]);
    } catch (err) {
      this.logger.warn(
        `Firebase publishProductDeleted failed for product #${productId}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
}
