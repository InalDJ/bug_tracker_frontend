import { ChangeDetectionStrategy, Component } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { RouterLink } from '@angular/router';

import { EmptyState } from '@shared/ui/empty-state/empty-state';

@Component({
  selector: 'hd-not-found-page',
  imports: [EmptyState, MatButtonModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main id="main" class="hd-main" tabindex="-1">
      <hd-empty-state
        class="hd-panel"
        icon="help"
        title="Страница не найдена"
        text="Проверьте адрес или вернитесь на главную."
        [level]="1"
      >
        <a matButton="filled" routerLink="/">На главную</a>
      </hd-empty-state>
    </main>
  `,
})
export class NotFoundPage {}
