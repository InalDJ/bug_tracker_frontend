import { ChangeDetectionStrategy, Component } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

@Component({
  selector: 'hd-auth-layout',
  imports: [MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'hd-comfortable' },
  template: `
    <main id="main" class="page" tabindex="-1">
      <div class="panel">
        <div class="brand">
          <mat-icon svgIcon="inbox" aria-hidden="true" />
          Helpdesk
        </div>
        <ng-content />
      </div>
    </main>
  `,
  styles: `
    :host {
      display: block;
    }

    .page {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      place-items: center;
      box-sizing: border-box;
      min-height: 100dvh;
      padding: var(--space-5);
    }

    .panel {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-4);
      box-sizing: border-box;
      width: min(100%, 26rem);
      padding: var(--space-6);
      border: 1px solid var(--color-border);
      border-radius: var(--radius-md);
      background: var(--color-surface);
    }

    .brand {
      display: flex;
      align-items: center;
      gap: var(--space-2);
      font-size: var(--font-size-lg);
      font-weight: 600;
    }

    .brand mat-icon {
      color: var(--color-primary);
    }

    @media (width < 768px) {
      .page {
        padding: var(--space-3);
      }

      .panel {
        padding: var(--space-5);
      }
    }
  `,
})
export class AuthLayout {}
