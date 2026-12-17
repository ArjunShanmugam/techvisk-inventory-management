import { Injectable, NgZone, OnDestroy, inject, signal } from '@angular/core';
import { FirebaseApp, getApps, initializeApp } from 'firebase/app';
import {
  Database,
  DataSnapshot,
  getDatabase,
  off,
  onChildChanged,
  onValue,
  ref,
} from 'firebase/database';
import { Subject } from 'rxjs';
import { environment } from '../../../environments/environment';

export type RealtimeStatus = 'live' | 'offline';

export interface RealtimeInventoryUpdate {
  type?:
    | 'STOCK_ADJUSTED'
    | 'PRODUCT_CREATED'
    | 'PRODUCT_UPDATED'
    | 'PRODUCT_DELETED';
  productId: number;
  name?: string;
  currentStock?: number;
  delta?: number;
  reason?: string;
  updatedAt: string;
}

@Injectable({ providedIn: 'root' })
export class RealtimeInventoryService implements OnDestroy {
  private readonly ngZone = inject(NgZone);
  readonly status = signal<RealtimeStatus>('offline');

  private readonly updatesSubject = new Subject<RealtimeInventoryUpdate>();
  readonly updates$ = this.updatesSubject.asObservable();

  private db: Database | null = null;
  private initialized = false;
  private lastEventKey: string | null = null;
  private unsubscribers: Array<() => void> = [];

  connect(): void {
    if (this.initialized) {
      return;
    }
    this.initialized = true;

    const fbConfig = environment.firebase;
    if (!fbConfig?.databaseURL) {
      this.status.set('offline');
      return;
    }

    try {
      const app: FirebaseApp =
        getApps().length > 0 ? getApps()[0] : initializeApp(fbConfig);
      this.db = getDatabase(app);

      const connectedRef = ref(this.db, '.info/connected');
      const connectedCb = (snap: DataSnapshot) => {
        this.ngZone.run(() => {
          this.status.set(snap.val() === true ? 'live' : 'offline');
        });
      };
      onValue(connectedRef, connectedCb, () => {
        this.ngZone.run(() => this.status.set('offline'));
      });
      this.unsubscribers.push(() => off(connectedRef, 'value', connectedCb));

      const liveRef = ref(this.db, 'inventory/live');
      const liveCb = (snap: DataSnapshot) => {
        const val = snap.val() as RealtimeInventoryUpdate | null;
        if (val && val.productId !== undefined && !Number.isNaN(Number(val.productId))) {
          this.emitUpdate({ ...val, productId: Number(val.productId) });
        }
      };
      onChildChanged(liveRef, liveCb, () => {
        this.ngZone.run(() => this.status.set('offline'));
      });
      this.unsubscribers.push(() => off(liveRef, 'child_changed', liveCb));

      const latestRef = ref(this.db, 'inventory/events/latest');
      let isInitialSnapshot = true;
      const latestCb = (snap: DataSnapshot) => {
        const wasInitial = isInitialSnapshot;
        isInitialSnapshot = false;
        if (wasInitial && snap.exists()) {
          const initialVal = snap.val() as RealtimeInventoryUpdate | null;
          if (initialVal?.productId && initialVal?.updatedAt) {
            this.lastEventKey = `${initialVal.productId}:${initialVal.updatedAt}`;
          }
          return;
        }
        const val = snap.val() as RealtimeInventoryUpdate | null;
        if (val && val.productId !== undefined && !Number.isNaN(Number(val.productId))) {
          this.emitUpdate({ ...val, productId: Number(val.productId) });
        }
      };
      onValue(latestRef, latestCb, () => {
        this.ngZone.run(() => this.status.set('offline'));
      });
      this.unsubscribers.push(() => off(latestRef, 'value', latestCb));
    } catch {
      this.status.set('offline');
      this.db = null;
    }
  }

  private emitUpdate(val: RealtimeInventoryUpdate): void {
    const key = val.updatedAt ? `${val.productId}:${val.updatedAt}` : null;
    if (key && key === this.lastEventKey) {
      return;
    }
    if (key) {
      this.lastEventKey = key;
    }

    this.ngZone.run(() => {
      this.updatesSubject.next(val);
    });
  }

  ngOnDestroy(): void {
    for (const unsub of this.unsubscribers) {
      try {
        unsub();
      } catch {
        // Ignore cleanup errors on destroy
      }
    }
    this.unsubscribers = [];
    this.updatesSubject.complete();
  }
}
