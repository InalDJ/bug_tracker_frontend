import { Clipboard } from '@angular/cdk/clipboard';
import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';

import { NotifyService } from '@shared/notify/notify.service';

@Component({
  selector: 'hd-copy-button',
  imports: [MatButtonModule, MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button matIconButton type="button" [attr.aria-label]="label()" (click)="copy()">
      <mat-icon svgIcon="content_copy" aria-hidden="true" />
    </button>
  `,
})
export class CopyButton {
  readonly value = input.required<string>();
  readonly label = input.required<string>();
  readonly done = input('Скопировано');
  private readonly clipboard = inject(Clipboard);
  private readonly notify = inject(NotifyService);

  protected copy(): void {
    if (this.clipboard.copy(this.value())) {
      this.notify.success(this.done());
    } else {
      this.notify.error('Не удалось скопировать');
    }
  }
}
