import { ChangeDetectionStrategy, Component } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { RouterLink } from '@angular/router';

import { EmptyState } from '@shared/ui/empty-state/empty-state';

@Component({
  selector: 'hd-forbidden-page',
  imports: [EmptyState, MatButtonModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <hd-empty-state
      class="hd-panel"
      icon="lock"
      title="Нет доступа"
      text="У вашей учетной записи нет прав на этот раздел."
      [level]="1"
    >
      <a matButton="filled" routerLink="/">На главную</a>
    </hd-empty-state>
  `,
})
export class ForbiddenPage {}
