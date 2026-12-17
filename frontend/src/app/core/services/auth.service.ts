import { Injectable, computed, signal } from '@angular/core';
import Keycloak from 'keycloak-js';

export interface UserProfile {
  id: string;
  username: string;
  email: string | null;
  name: string;
  roles: string[];
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly keycloak = new Keycloak({
    url: 'http://localhost:8080',
    realm: 'techvisk-inventory',
    clientId: 'angular-app',
  });

  private readonly authenticatedSignal = signal(false);
  private readonly nameSignal = signal('');
  private readonly usernameSignal = signal('');
  private readonly emailSignal = signal<string | null>(null);
  private readonly rolesSignal = signal<string[]>([]);

  readonly isAuthenticated = this.authenticatedSignal.asReadonly();
  readonly displayName = computed(
    () => this.nameSignal() || this.usernameSignal() || 'User',
  );
  readonly username = this.usernameSignal.asReadonly();
  readonly email = this.emailSignal.asReadonly();
  readonly roles = this.rolesSignal.asReadonly();

  readonly activeRole = computed<'ADMIN' | 'MANAGER' | 'EMPLOYEE'>(() => {
    const roles = this.rolesSignal();
    if (roles.includes('admin')) return 'ADMIN';
    if (roles.includes('manager')) return 'MANAGER';
    return 'EMPLOYEE';
  });

  readonly initials = computed(() => {
    const name = this.displayName().trim();
    if (!name) return 'TV';
    const parts = name.split(/\s+/);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  });

  // UI-level convenience flags only; backend NestJS @Roles() + RolesGuard is the true enforcement.
  readonly canManageCatalog = computed(() => {
    const roles = this.rolesSignal();
    return roles.includes('admin') || roles.includes('manager');
  });

  readonly canDeleteCatalog = computed(() =>
    this.rolesSignal().includes('admin'),
  );

  async init(): Promise<boolean> {
    try {
      const authenticated = await this.keycloak.init({
        onLoad: 'login-required',
        pkceMethod: 'S256',
        checkLoginIframe: false,
      });

      this.syncFromToken(authenticated);
      return authenticated;
    } catch (error) {
      console.error('Keycloak initialization failed:', error);
      this.authenticatedSignal.set(false);
      return false;
    }
  }

  async getValidToken(): Promise<string | undefined> {
    if (!this.keycloak.authenticated) {
      return undefined;
    }

    try {
      const refreshed = await this.keycloak.updateToken(30);
      if (refreshed) {
        this.syncFromToken(true);
      }
      return this.keycloak.token;
    } catch {
      await this.keycloak.login();
      return undefined;
    }
  }

  login(): void {
    void this.keycloak.login();
  }

  logout(): void {
    void this.keycloak.logout({
      redirectUri: window.location.origin,
    });
  }

  private syncFromToken(authenticated: boolean): void {
    this.authenticatedSignal.set(authenticated);

    const parsed = this.keycloak.tokenParsed as
      | {
          preferred_username?: string;
          name?: string;
          email?: string;
          realm_access?: { roles?: string[] };
        }
      | undefined;

    if (!authenticated || !parsed) {
      this.nameSignal.set('');
      this.usernameSignal.set('');
      this.emailSignal.set(null);
      this.rolesSignal.set([]);
      return;
    }

    this.usernameSignal.set(parsed.preferred_username ?? '');
    this.nameSignal.set(parsed.name ?? parsed.preferred_username ?? '');
    this.emailSignal.set(parsed.email ?? null);
    this.rolesSignal.set(
      Array.isArray(parsed.realm_access?.roles)
        ? parsed.realm_access.roles
        : [],
    );
  }
}
