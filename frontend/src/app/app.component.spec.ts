import { provideHttpClient } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { EMPTY } from 'rxjs';
import { AppComponent } from './app.component';
import { AuthService } from './core/services/auth.service';
import { ErrorBannerService } from './core/services/error-banner.service';
import { RealtimeInventoryService } from './core/services/realtime-inventory.service';

describe('AppComponent', () => {
  beforeEach(async () => {
    const authStub: Partial<AuthService> = {
      isAuthenticated: signal(true).asReadonly(),
      displayName: signal('Test User'),
      username: signal('testuser').asReadonly(),
      email: signal('test@techvisk.local').asReadonly(),
      roles: signal(['admin']).asReadonly(),
      activeRole: signal<'ADMIN' | 'MANAGER' | 'EMPLOYEE'>('ADMIN'),
      initials: signal('TU'),
      canManageCatalog: signal(true),
      canDeleteCatalog: signal(true),
      logout: jasmine.createSpy('logout'),
    };

    const realtimeStub: Partial<RealtimeInventoryService> = {
      status: signal<'live' | 'offline'>('offline'),
      updates$: EMPTY,
      connect: jasmine.createSpy('connect'),
    };

    await TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        { provide: AuthService, useValue: authStub },
        { provide: RealtimeInventoryService, useValue: realtimeStub },
      ],
    }).compileComponents();
  });

  it('should create the app shell', () => {
    const fixture = TestBed.createComponent(AppComponent);
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('should render nav rail, top header, router outlet, and product modal', () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelector('app-nav-rail')).not.toBeNull();
    expect(el.querySelector('app-top-header')).not.toBeNull();
    expect(el.querySelector('router-outlet')).not.toBeNull();
    expect(el.querySelector('app-product-modal')).not.toBeNull();
  });

  it('should show the error banner only when an error is set and hide it when dismissed', () => {
    const fixture = TestBed.createComponent(AppComponent);
    const errorBanner = TestBed.inject(ErrorBannerService);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.error-banner[role="alert"]')).toBeNull();

    errorBanner.show('Inventory sync failed');
    fixture.detectChanges();

    const banner = el.querySelector('.error-banner[role="alert"]');
    expect(banner).not.toBeNull();
    expect(banner?.textContent).toContain('Inventory sync failed');

    const dismissBtn = banner?.querySelector('button') as HTMLButtonElement;
    dismissBtn.click();
    fixture.detectChanges();

    expect(el.querySelector('.error-banner[role="alert"]')).toBeNull();
  });
});
