import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export interface KpiItem {
  label: string;
  value: string;
  hint?: string;
}

@Component({
  selector: 'hd-kpi-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <dl class="hd-panel kpis">
      @for (i of items(); track i.label) {
        <div>
          <dt>{{ i.label }}</dt>
          <dd class="value">{{ i.value }}</dd>
          @if (i.hint) {
            <dd class="hint">{{ i.hint }}</dd>
          }
        </div>
      }
    </dl>
  `,
  styleUrl: './kpi-list.scss',
})
export class KpiList {
  readonly items = input.required<KpiItem[]>();
}
