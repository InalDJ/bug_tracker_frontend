import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

@Component({
  selector: 'hd-empty-state',
  imports: [MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[attr.title]': 'null' },
  template: `
    <mat-icon [svgIcon]="icon()" aria-hidden="true" />
    @if (level() === 1) {
      <h1>{{ title() }}</h1>
    } @else if (level() === 3) {
      <h3>{{ title() }}</h3>
    } @else {
      <h2>{{ title() }}</h2>
    }
    @if (text()) {
      <p>{{ text() }}</p>
    }
    <ng-content />
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: var(--space-3);
      padding: var(--space-5);
    }

    mat-icon {
      width: 2.5rem;
      height: 2.5rem;
      color: var(--color-text-muted);
    }

    h1,
    h2,
    h3 {
      margin: 0;
      font-size: var(--font-size-lg);
      font-weight: 600;
    }

    p {
      margin: 0;
      color: var(--color-text-muted);
    }
  `,
})
export class EmptyState {
  readonly icon = input.required<string>();
  readonly title = input.required<string>();
  readonly text = input<string>();
  /** 1 - когда пустое состояние является всей страницей и дает ей единственный h1; 3 - под h2 раздела. */
  readonly level = input<1 | 2 | 3>(2);
}
