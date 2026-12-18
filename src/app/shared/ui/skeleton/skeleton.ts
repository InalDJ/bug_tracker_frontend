import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

@Component({
  selector: 'hd-skeleton',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-busy': 'true' },
  template: `
    @for (row of rows(); track row) {
      <span class="bar" aria-hidden="true" [style.height]="height()"></span>
    }
    <span class="hd-visually-hidden">Загрузка</span>
  `,
  styles: `
    :host {
      display: grid;
      gap: var(--space-2);
    }

    .bar {
      display: block;
      border-radius: var(--radius-sm);
      background: var(--color-surface-2);
    }

    @media (prefers-reduced-motion: no-preference) {
      .bar {
        animation: hd-pulse 1.4s ease-in-out infinite;
      }
    }

    @keyframes hd-pulse {
      50% {
        opacity: 0.45;
      }
    }
  `,
})
export class Skeleton {
  readonly lines = input(3);
  readonly height = input('1.25rem');
  protected readonly rows = computed(() => Array.from({ length: this.lines() }, (_, index) => index));
}
