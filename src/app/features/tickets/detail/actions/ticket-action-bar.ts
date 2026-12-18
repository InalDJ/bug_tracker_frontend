import { BreakpointObserver } from '@angular/cdk/layout';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  input,
  output,
  viewChildren,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { map } from 'rxjs';

import { MOBILE_QUERY } from '@shared/ui/breakpoints';

import type { TicketAction } from './ticket-actions';

@Component({
  selector: 'hd-ticket-action-bar',
  imports: [MatButtonModule, MatIconModule, MatMenuModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (actions().length) {
      <div class="bar" role="group" aria-label="Действия с заявкой">
        @for (action of buttons(); track action.id) {
          @switch (action.look) {
            @case ('primary') {
              <button
                #actionButton
                matButton="filled"
                type="button"
                [disabled]="disabled()"
                (click)="selected.emit(action)"
              >
                @if (action.icon) {
                  <mat-icon [svgIcon]="action.icon" aria-hidden="true" />
                }
                {{ action.label }}
              </button>
            }
            @case ('secondary') {
              <button
                #actionButton
                matButton="outlined"
                type="button"
                [disabled]="disabled()"
                (click)="selected.emit(action)"
              >
                {{ action.label }}
              </button>
            }
            @default {
              <button
                #actionButton
                matButton
                type="button"
                [disabled]="disabled()"
                (click)="selected.emit(action)"
              >
                {{ action.label }}
              </button>
            }
          }
        }
        @if (overflow().length) {
          <button
            #actionButton
            matIconButton
            type="button"
            aria-label="Еще действия"
            [disabled]="disabled()"
            [matMenuTriggerFor]="overflowMenu"
          >
            <mat-icon svgIcon="more_vert" aria-hidden="true" />
          </button>
          <mat-menu #overflowMenu="matMenu">
            @for (action of overflow(); track action.id) {
              <button mat-menu-item type="button" [disabled]="disabled()" (click)="selected.emit(action)">
                @if (action.icon) {
                  <mat-icon [svgIcon]="action.icon" aria-hidden="true" />
                }
                <span>{{ action.label }}</span>
              </button>
            }
          </mat-menu>
        }
      </div>
    }
  `,
  styles: `
    :host {
      display: block;
    }

    .bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-2);
    }
  `,
})
export class TicketActionBar {
  readonly actions = input.required<TicketAction[]>();
  readonly disabled = input(false);
  readonly selected = output<TicketAction>();

  private readonly breakpoints = inject(BreakpointObserver);
  private readonly mobile = toSignal(
    this.breakpoints.observe(MOBILE_QUERY).pipe(map((state) => state.matches)),
    { initialValue: this.breakpoints.isMatched(MOBILE_QUERY) },
  );

  /** На узком экране кнопкой остается основное (или первое) действие. */
  private readonly lead = computed(
    () => this.actions().find((action) => action.look === 'primary') ?? this.actions()[0],
  );
  protected readonly buttons = computed(() => {
    const lead = this.lead();
    return this.mobile() && lead ? [lead] : this.actions();
  });
  protected readonly overflow = computed(() =>
    this.mobile() ? this.actions().filter((action) => action !== this.lead()) : [],
  );

  private readonly rendered = viewChildren<string, ElementRef<HTMLButtonElement>>('actionButton', {
    read: ElementRef,
  });

  /** Фокус на первую доступную кнопку; false, если такой нет. */
  focusFirst(): boolean {
    const button = this.rendered()
      .map((ref) => ref.nativeElement)
      .find((element) => !element.disabled);
    button?.focus();
    return button !== undefined;
  }
}
