import { Injectable, signal } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class ErrorBannerService {
  readonly message = signal<string | null>(null);

  show(msg: string): void {
    this.message.set(msg);
  }

  clear(): void {
    this.message.set(null);
  }
}
