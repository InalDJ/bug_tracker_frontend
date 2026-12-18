import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';

import { CopyButton } from '@shared/ui/copy-button/copy-button';

export interface TemporaryPasswordData {
  username: string;
  password: string;
}

@Component({
  selector: 'hd-temporary-password-dialog',
  imports: [CopyButton, MatButtonModule, MatDialogModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>Временный пароль</h2>
    <mat-dialog-content>
      <p>
        Пароль для «{{ data.username }}» показывается один раз. Передайте его пользователю: при первом входе
        система попросит сменить пароль.
      </p>
      <div class="row">
        <code class="password" data-testid="temporary-password">{{ data.password }}</code>
        <hd-copy-button [value]="data.password" label="Копировать пароль" done="Пароль скопирован" />
      </div>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button matButton="filled" type="button" [mat-dialog-close]="undefined">Готово</button>
    </mat-dialog-actions>
  `,
  styles: `
    .row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-2);
    }

    .password {
      font-family: var(--font-mono);
      font-size: var(--font-size-lg);
      overflow-wrap: anywhere;
      user-select: all;
    }
  `,
})
export class TemporaryPasswordDialog {
  protected readonly data = inject<TemporaryPasswordData>(MAT_DIALOG_DATA);
}
