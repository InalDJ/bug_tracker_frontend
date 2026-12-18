import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { MatTooltipModule } from '@angular/material/tooltip';

import type { IsoDateTime } from '@core/api/models';
import { formatDateTime, formatRelative } from '@shared/format/relative';
import { NowService } from '@shared/time/now.service';

@Component({
  selector: 'hd-relative-time',
  imports: [MatTooltipModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <time [attr.datetime]="value()" [matTooltip]="full()">
      {{ relative() }}
      <span class="hd-visually-hidden">, {{ full() }}</span>
    </time>
  `,
  styles: `
    time {
      position: relative;
    }
  `,
})
export class RelativeTime {
  readonly value = input.required<IsoDateTime>();
  private readonly now = inject(NowService).now;
  protected readonly full = computed(() => formatDateTime(this.value()));
  protected readonly relative = computed(() => formatRelative(this.value(), this.now()));
}
