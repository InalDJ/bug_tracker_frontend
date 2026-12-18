import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

export type AlertTone = 'info' | 'success' | 'warning' | 'danger';

const TONE_ICON: Record<AlertTone, string> = {
  info: 'info',
  success: 'check',
  warning: 'warning',
  danger: 'error',
};

@Component({
  selector: 'hd-inline-alert',
  imports: [MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[attr.data-tone]': 'tone()',
    '[attr.role]': "tone() === 'danger' ? 'alert' : 'status'",
    '[attr.title]': 'null',
  },
  template: `
    <mat-icon [svgIcon]="iconName()" aria-hidden="true" />
    <div class="body">
      @if (title()) {
        <strong>{{ title() }}</strong>
      }
      <ng-content />
    </div>
  `,
  styles: `
    :host {
      display: flex;
      align-items: flex-start;
      gap: var(--space-3);
      padding: var(--space-3) var(--space-4);
      border-radius: var(--radius-md);
      background: var(--tone-bg);
      color: var(--color-text);
    }

    mat-icon {
      flex: none;
      color: var(--tone);
    }

    .body {
      min-width: 0;
      flex: 1;
    }

    strong {
      display: block;
    }
  `,
})
export class InlineAlert {
  readonly tone = input.required<AlertTone>();
  readonly title = input<string>();
  readonly icon = input<string>();
  protected readonly iconName = computed(() => this.icon() ?? TONE_ICON[this.tone()]);
}
