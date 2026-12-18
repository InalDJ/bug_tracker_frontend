import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { Router } from '@angular/router';

import type { UserDto } from '@core/api/models';
import { START_URL } from '@core/auth/access';
import { AuthService } from '@core/auth/auth.service';
import { NotifyService } from '@shared/notify/notify.service';
import { InlineAlert } from '@shared/ui/inline-alert/inline-alert';

import { AuthLayout } from './auth-layout';
import { ChangePasswordForm } from './change-password-form';

@Component({
  selector: 'hd-change-password-page',
  imports: [AuthLayout, ChangePasswordForm, InlineAlert, MatButtonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <hd-auth-layout>
      <h1>Смена пароля</h1>
      <p class="account">Учетная запись: {{ username() }}</p>
      @if (forced()) {
        <hd-inline-alert tone="info">Для продолжения работы задайте новый пароль.</hd-inline-alert>
      }
      <hd-change-password-form (changed)="onChanged($event)" />
      @if (forced()) {
        <button matButton type="button" class="exit" (click)="logout()">Выйти</button>
      } @else {
        <button matButton type="button" class="exit" (click)="cancel()">Отмена</button>
      }
    </hd-auth-layout>
  `,
  styles: `
    h1 {
      margin: 0;
      font-size: var(--font-size-2xl);
      font-weight: 600;
    }

    .account {
      margin: 0;
      color: var(--color-text-muted);
      overflow-wrap: anywhere;
    }

    .exit {
      justify-self: start;
    }
  `,
})
export class ChangePasswordPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly notify = inject(NotifyService);

  protected readonly forced = computed(() => this.auth.currentUser()?.mustChangePassword ?? false);
  protected readonly username = computed(() => this.auth.currentUser()?.username ?? '');

  protected onChanged(user: UserDto): void {
    this.notify.success('Пароль изменен');
    void this.router.navigateByUrl(START_URL[user.role], { replaceUrl: true });
  }

  protected cancel(): void {
    const user = this.auth.currentUser();
    if (user) {
      void this.router.navigateByUrl(START_URL[user.role]);
    }
  }

  protected logout(): void {
    this.auth.logout();
  }
}
