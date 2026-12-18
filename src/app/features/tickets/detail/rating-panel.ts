import type { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';

import { toApiProblem } from '@core/api/api-problem';
import type { TicketDto } from '@core/api/models';
import { TicketsApi } from '@core/api/tickets-api.service';
import { applyServerErrors } from '@shared/forms/server-errors';
import { NotifyService } from '@shared/notify/notify.service';
import { FORM_FIELD_DEFAULTS } from '@shared/ui/form-field-defaults';
import { InlineAlert } from '@shared/ui/inline-alert/inline-alert';

@Component({
  selector: 'hd-rating-panel',
  imports: [
    InlineAlert,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    ReactiveFormsModule,
  ],
  providers: [FORM_FIELD_DEFAULTS],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (ticket().rating; as rating) {
      <section class="hd-panel" aria-labelledby="hd-rating-title">
        <h2 id="hd-rating-title">Оценка</h2>
        <p class="score">
          <span class="stars" aria-hidden="true">
            @for (n of scores; track n) {
              <mat-icon [svgIcon]="n <= rating.score ? 'star-fill' : 'star'" />
            }
          </span>
          <span>Оценка: {{ rating.score }} из 5</span>
        </p>
        @if (rating.comment) {
          <p class="comment">{{ rating.comment }}</p>
        }
      </section>
    } @else if (ticket().permissions.canRate) {
      <section class="hd-panel">
        @if (error(); as message) {
          <hd-inline-alert tone="danger">{{ message }}</hd-inline-alert>
        }
        <form [formGroup]="form" (ngSubmit)="submit()">
          <fieldset [attr.aria-describedby]="scoreError() ? 'hd-rating-error' : null">
            <legend>Оценка решения</legend>
            <div class="stars" (mouseleave)="hovered.set(null)">
              @for (n of scores; track n) {
                <span (mouseenter)="hovered.set(n)">
                  <input
                    class="hd-visually-hidden"
                    type="radio"
                    name="score"
                    formControlName="score"
                    [id]="'hd-rating-' + n"
                    [value]="n"
                  />
                  <label [for]="'hd-rating-' + n">
                    <mat-icon
                      [svgIcon]="n <= (hovered() ?? form.controls.score.value ?? 0) ? 'star-fill' : 'star'"
                      aria-hidden="true"
                    />
                    <span class="hd-visually-hidden">{{ n }} из 5</span>
                  </label>
                </span>
              }
            </div>
          </fieldset>
          @if (scoreError(); as message) {
            <p id="hd-rating-error" class="error" role="alert">{{ message }}</p>
          }
          <mat-form-field>
            <mat-label>Комментарий (необязательно)</mat-label>
            <textarea matInput formControlName="comment" rows="3"></textarea>
            <mat-hint align="end">{{ form.controls.comment.value.length }} / 1000</mat-hint>
            <mat-error>{{ form.controls.comment.errors?.['server'] ?? 'Не более 1000 символов' }}</mat-error>
          </mat-form-field>
          <button matButton="filled" type="submit" [disabled]="pending()">Отправить оценку</button>
        </form>
      </section>
    }
  `,
  styles: `
    mat-form-field {
      width: 100%;
    }

    fieldset {
      margin: 0 0 var(--space-2);
      padding: 0;
      border: 0;
    }

    .stars {
      display: inline-flex;
      gap: var(--space-2);
    }

    label {
      display: inline-flex;
      cursor: pointer;
    }

    input:focus-visible + label {
      outline: 2px solid var(--color-focus);
      outline-offset: 2px;
    }

    .score {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-2);
    }

    .comment {
      white-space: pre-line;
    }

    .error {
      color: var(--color-danger);
    }
  `,
})
export class RatingPanel {
  readonly ticket = input.required<TicketDto>();
  readonly rated = output<TicketDto>();
  /** Заявка на экране устарела: ее нужно перечитать. */
  readonly stale = output<void>();

  private readonly api = inject(TicketsApi);
  private readonly notify = inject(NotifyService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly scores = [1, 2, 3, 4, 5];
  protected readonly form = new FormGroup({
    score: new FormControl<number | null>(null, Validators.required),
    comment: new FormControl('', { nonNullable: true, validators: Validators.maxLength(1000) }),
  });
  protected readonly hovered = signal<number | null>(null);
  protected readonly scoreError = signal<string | null>(null);
  protected readonly pending = signal(false);
  protected readonly error = signal<string | null>(null);

  constructor() {
    this.form.controls.score.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.scoreError.set(null));
  }

  protected submit(): void {
    if (this.pending()) {
      return;
    }
    const { score, comment } = this.form.controls;
    // Прежние ошибки сервера снимаются перед новой попыткой.
    score.updateValueAndValidity();
    comment.updateValueAndValidity();
    const value = score.value;
    if (value === null || this.form.invalid) {
      this.form.markAllAsTouched();
      this.scoreError.set(value === null ? 'Выберите оценку' : null);
      return;
    }
    this.pending.set(true);
    this.error.set(null);
    this.api
      .rate(
        this.ticket().id,
        { score: value, ...(comment.value.trim() ? { comment: comment.value } : {}) },
        { silent: true },
      )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (ticket) => {
          this.pending.set(false);
          void this.notify.success('Спасибо за оценку');
          this.rated.emit(ticket);
        },
        error: (error: HttpErrorResponse) => {
          this.pending.set(false);
          const problem = toApiProblem(error);
          const rest = applyServerErrors(this.form, problem);
          this.scoreError.set((score.errors?.['server'] as string | undefined) ?? null);
          this.error.set(rest);
          if (problem.status === 409 || problem.status === 422) {
            this.error.set(problem.detail);
            this.stale.emit();
          }
        },
      });
  }
}
