import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

import type { TicketPriority } from '@core/api/models';
import { PRIORITY_META } from '@shared/format/labels';

@Component({
  selector: 'hd-priority-badge',
  imports: [MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="hd-chip" [attr.data-tone]="meta().tone">
      <mat-icon [svgIcon]="meta().icon" aria-hidden="true" />
      {{ meta().label }}
    </span>
  `,
})
export class PriorityBadge {
  readonly priority = input.required<TicketPriority>();
  protected readonly meta = computed(() => PRIORITY_META[this.priority()]);
}
