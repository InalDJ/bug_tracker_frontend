import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatButtonToggleModule } from '@angular/material/button-toggle';

import { AuthService } from '@core/auth/auth.service';
import { ThemeService } from '@core/theme/theme.service';
import { ROLE_LABEL } from '@shared/format/labels';
import { NotifyService } from '@shared/notify/notify.service';
import { PageHeader } from '@shared/ui/page-header/page-header';

import { ChangePasswordForm } from '../auth/change-password-form';

@Component({
  selector: 'hd-profile-page',
  imports: [ChangePasswordForm, MatButtonToggleModule, PageHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './profile.page.html',
  styleUrl: './profile.page.scss',
})
export class ProfilePage {
  protected readonly theme = inject(ThemeService);
  private readonly auth = inject(AuthService);
  private readonly notify = inject(NotifyService);

  protected readonly user = this.auth.currentUser;
  protected readonly roleLabel = computed(() => {
    const user = this.user();
    return user ? ROLE_LABEL[user.role] : '';
  });
  protected readonly groupNames = computed(
    () =>
      this.user()
        ?.groups.map((group) => group.name)
        .join(', ') || 'Нет',
  );

  protected onPasswordChanged(): void {
    this.notify.success('Пароль изменен');
  }
}
