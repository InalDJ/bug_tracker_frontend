import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import type { UserShortDto } from '@core/api/models';

@Component({
  selector: 'hd-user-avatar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (user(); as u) {
      <span class="avatar" aria-hidden="true">{{ initials() }}</span>
      <span [class.hd-visually-hidden]="!showName()">{{ u.fullName }}</span>
    } @else {
      <span class="avatar avatar--empty" aria-hidden="true"></span>
      <span [class.hd-visually-hidden]="!showName()">Не назначен</span>
    }
  `,
  styles: `
    :host {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2);
    }

    .avatar {
      display: inline-grid;
      flex: none;
      place-items: center;
      width: 1.75rem;
      height: 1.75rem;
      border-radius: var(--radius-full);
      background: var(--color-primary-bg);
      color: var(--color-text);
      font-size: var(--font-size-xs);
      font-weight: 600;
    }

    .avatar--empty {
      border: 1px dashed var(--color-border-strong);
      background: transparent;
    }
  `,
})
export class UserAvatar {
  readonly user = input.required<UserShortDto | null>();
  readonly showName = input(true);

  protected readonly initials = computed(() => {
    const words = this.user()?.fullName.trim().split(/\s+/) ?? [];
    const picked = words.length > 1 ? [words[0], words[words.length - 1]] : words;
    return picked.map((word) => word?.charAt(0).toUpperCase() ?? '').join('');
  });
}
