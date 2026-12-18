import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';

import type { SlaBriefDto, SlaInfoDto, SlaTarget } from '@core/api/models';
import { SLA_META } from '@shared/format/labels';
import { formatDayTime, formatDue } from '@shared/format/relative';
import { NowService } from '@shared/time/now.service';

const TARGET_VERB: Record<SlaTarget, string> = { RESPONSE: 'ответить', RESOLUTION: 'решить' };

@Component({
  selector: 'hd-sla-indicator',
  imports: [MatIconModule, MatTooltipModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let v = view();
    <span class="sla" [attr.data-state]="v.state" [matTooltip]="v.full">
      @if (v.state === 'NOT_APPLICABLE') {
        <span class="sla-none" aria-hidden="true">-</span>
      } @else {
        <span class="hd-chip" aria-hidden="true" [attr.data-tone]="v.meta.tone">
          <mat-icon [svgIcon]="v.meta.icon" aria-hidden="true" />
          {{ mode() === 'full' ? v.full : v.meta.label }}
        </span>
        @if (mode() === 'compact' && v.due) {
          <span class="sla-due" aria-hidden="true">{{ v.due }}</span>
        }
      }
      <span class="hd-visually-hidden">{{ v.full }}</span>
    </span>
  `,
  styles: `
    .sla {
      position: relative;
      display: inline-flex;
      flex-direction: column;
      align-items: flex-start;
      gap: var(--space-1);
    }

    .sla-none,
    .sla-due {
      color: var(--color-text-muted);
    }

    .sla-due {
      font-size: var(--font-size-xs);
    }

    .sla[data-state='WARNING'] .sla-due,
    .sla[data-state='BREACHED'] .sla-due {
      color: var(--color-text);
    }
  `,
})
export class SlaIndicator {
  readonly sla = input.required<SlaBriefDto | SlaInfoDto>();
  readonly mode = input<'compact' | 'full'>('compact');
  private readonly now = inject(NowService).now;

  protected readonly view = computed(() => {
    const { state, activeTarget, activeDueAt } = this.sla();
    const meta = SLA_META[state];
    if (state === 'NOT_APPLICABLE') {
      return { state, meta, due: null, full: 'SLA не применяется' };
    }
    const title = `SLA ${meta.label.toLowerCase()}`;
    if (state === 'MET' || !activeDueAt) {
      return { state, meta, due: null, full: title };
    }
    const due = `до ${formatDayTime(activeDueAt)}, ${formatDue(activeDueAt, this.now())}`;
    const verb = TARGET_VERB[activeTarget ?? 'RESOLUTION'];
    return { state, meta, due, full: `${title}: ${verb} ${due}` };
  });
}
