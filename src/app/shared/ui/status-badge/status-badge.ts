import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

import type { TicketStatus } from '@core/api/models';
import { STATUS_META } from '@shared/format/labels';

@Component({
  selector: 'hd-status-badge',
  imports: [MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="hd-chip" [attr.data-tone]="meta().tone">
      <mat-icon [svgIcon]="meta().icon" aria-hidden="true" />
      {{ meta().label }}
    </span>
  `,
})
export class StatusBadge {
  readonly status = input.required<TicketStatus>();
  protected readonly meta = computed(() => STATUS_META[this.status()]);
}
