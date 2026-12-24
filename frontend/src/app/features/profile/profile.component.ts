import { Component, OnInit, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiService } from '../../core/services/api.service';
import { AuthService, UserProfile } from '../../core/services/auth.service';

@Component({
  selector: 'app-profile',
  standalone: true,
  template: `
    <section class="profile-card">
      <div class="profile-head">
        <div class="avatar">{{ auth.initials() }}</div>
        <div>
          <h2>{{ profile()?.name ?? auth.displayName() }}</h2>
          <p class="sub">{{ profile()?.email ?? auth.email() ?? auth.username() }}</p>
        </div>
        <span class="role-pill" [attr.data-role]="auth.activeRole()">
          {{ auth.activeRole() }}
        </span>
      </div>

      @if (loading()) {
        <p class="loading-text">Loading verified profile from backend (/api/auth/me)...</p>
      } @else {
        @if (profile(); as user) {
          <div class="detail-grid">
            <div class="detail-item">
              <span class="label">Subject ID</span>
              <span class="value mono">{{ user.id }}</span>
            </div>
            <div class="detail-item">
              <span class="label">Username</span>
              <span class="value">{{ user.username }}</span>
            </div>
            <div class="detail-item">
              <span class="label">Email</span>
              <span class="value">{{ user.email ?? 'N/A' }}</span>
            </div>
            <div class="detail-item">
              <span class="label">Realm Roles</span>
              <span class="value">{{ user.roles.join(', ') }}</span>
            </div>
          </div>
        }
      }

    </section>
  `,
  styles: `
    .profile-card {
      background-color: var(--surface-white);
      border: 1px solid var(--border-card);
      border-radius: var(--radius-container);
      padding: 22px 24px;
      max-width: 720px;
      display: flex;
      flex-direction: column;
      gap: 20px;
    }

    .profile-head {
      display: flex;
      align-items: center;
      gap: 14px;
    }

    .avatar {
      width: 44px;
      height: 44px;
      border-radius: var(--radius-control);
      background-color: var(--surface-dark);
      color: var(--text-inverse);
      font-family: var(--font-mono);
      font-size: 15px;
      font-weight: 600;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .profile-head h2 {
      margin: 0;
      font-size: 17px;
      font-weight: 600;
      color: var(--text-primary);
    }

    .sub {
      margin: 2px 0 0;
      font-size: 13.5px;
      color: var(--text-secondary);
    }

    .role-pill {
      margin-left: auto;
      padding: 4px 10px;
      border-radius: var(--radius-badge);
      font-size: 12px;
      font-weight: 600;
      background-color: var(--surface-subtle);
      color: var(--text-secondary);
    }

    .role-pill[data-role='ADMIN'] {
      background-color: #FFF1EC;
      color: var(--surface-orange);
    }

    .role-pill[data-role='MANAGER'] {
      background-color: var(--surface-dark);
      color: var(--text-inverse);
    }

    .detail-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
    }

    .detail-item {
      background-color: var(--bg-canvas);
      border: 1px solid var(--border-card);
      border-radius: var(--radius-control);
      padding: 12px 14px;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .label {
      font-size: 12px;
      font-weight: 500;
      color: var(--text-secondary);
    }

    .value {
      font-size: 13.5px;
      font-weight: 500;
      color: var(--text-primary);
      word-break: break-all;
    }

    .value.mono {
      font-family: var(--font-mono);
      font-size: 12.5px;
    }

    .loading-text {
      margin: 0;
      color: var(--text-secondary);
      font-size: 13.5px;
    }

    .profile-actions {
      display: flex;
      justify-content: flex-end;
    }

    .logout-btn {
      height: 38px;
      padding: 0 16px;
      border-radius: var(--radius-control);
      border: 1px solid var(--border-control);
      background-color: var(--surface-white);
      color: var(--text-primary);
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }

    .logout-btn:hover {
      background-color: var(--surface-subtle);
    }

    @media (max-width: 640px) {
      .detail-grid {
        grid-template-columns: 1fr;
      }
    }
  `,
})
export class ProfileComponent implements OnInit {
  readonly auth = inject(AuthService);
  private readonly api = inject(ApiService);

  readonly loading = signal(true);
  readonly profile = signal<UserProfile | null>(null);

  async ngOnInit(): Promise<void> {
    try {
      const data = await firstValueFrom(this.api.getAuthMe());
      this.profile.set(data);
    } finally {
      this.loading.set(false);
    }
  }
}
