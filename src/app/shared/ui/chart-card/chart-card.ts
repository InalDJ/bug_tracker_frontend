import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

let nextId = 0;

@Component({
  selector: 'hd-chart-card',
  imports: [MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="hd-panel card" [attr.aria-labelledby]="id">
      <div class="head">
        <h2 [id]="id">{{ heading() }}</h2>
        <ng-content select="[chartLegend]" />
      </div>
      @if (empty()) {
        <p class="empty"><mat-icon svgIcon="bar_chart" aria-hidden="true" />{{ emptyText() }}</p>
      } @else {
        <ng-content select="[chartBody]" />
        <details class="data-table">
          <summary><mat-icon svgIcon="table_rows" aria-hidden="true" />Таблица</summary>
          <div class="scroll" tabindex="0" role="group" [attr.aria-labelledby]="id">
            <ng-content select="[chartTable]" />
          </div>
        </details>
      }
    </section>
  `,
  styleUrl: './chart-card.scss',
})
export class ChartCard {
  readonly heading = input.required<string>();
  readonly empty = input(false);
  readonly emptyText = input('Нет данных за период');

  protected readonly id = `hd-chart-card-${++nextId}`;
}
