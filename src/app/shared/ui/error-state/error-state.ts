import { Clipboard } from '@angular/cdk/clipboard';
import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';

import type { ApiProblem } from '@core/api/models';
import { NotifyService } from '@shared/notify/notify.service';
import { InlineAlert } from '@shared/ui/inline-alert/inline-alert';

@Component({
  selector: 'hd-error-state',
  imports: [InlineAlert, MatButtonModule, MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <hd-inline-alert tone="danger">{{ problem().detail }}</hd-inline-alert>
    <div class="row">
      <button matButton="outlined" type="button" (click)="retry.emit()">Повторить</button>
      @if (problem().traceId; as traceId) {
        <span class="trace hd-mono">traceId: {{ traceId }}</span>
        <button matIconButton type="button" aria-label="Копировать traceId" (click)="copy(traceId)">
          <mat-icon svgIcon="content_copy" aria-hidden="true" />
        </button>
      }
    </div>
  `,
  styles: `
    :host {
      display: grid;
      gap: var(--space-3);
    }

    .row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-2);
    }

    .trace {
      color: var(--color-text-muted);
      font-size: var(--font-size-xs);
      overflow-wrap: anywhere;
    }
  `,
})
export class ErrorState {
  readonly problem = input.required<ApiProblem>();
  readonly retry = output();
  private readonly clipboard = inject(Clipboard);
  private readonly notify = inject(NotifyService);

  protected copy(traceId: string): void {
    if (this.clipboard.copy(traceId)) {
      this.notify.success('traceId скопирован');
    } else {
      this.notify.error('Не удалось скопировать traceId');
    }
  }
}
