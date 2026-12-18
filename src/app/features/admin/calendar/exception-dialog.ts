import type { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatRadioModule } from '@angular/material/radio';

import { AdminApi } from '@core/api/admin-api.service';
import type { CalendarExceptionDto } from '@core/api/admin-models';
import { toApiProblem } from '@core/api/api-problem';
import { fromIsoDate, toIsoDate } from '@core/api/http-params';
import { applyServerErrors } from '@shared/forms/server-errors';
import { DATE_PROVIDERS } from '@shared/ui/date-adapter';
import { FORM_FIELD_DEFAULTS } from '@shared/ui/form-field-defaults';
import { InlineAlert } from '@shared/ui/inline-alert/inline-alert';

import { focusFirstInvalid } from '../common/admin-ui';
import { ADMIN_ERROR_TEXT, dayRule } from '../common/admin-validators';

export interface ExceptionDialogData {
  exception?: CalendarExceptionDto;
  year: number;
  existingDates: string[];
}

const TIME_FIELDS = [
  { key: 'startTime', label: 'Начало' },
  { key: 'endTime', label: 'Конец' },
  { key: 'breakStart', label: 'Перерыв с' },
  { key: 'breakEnd', label: 'Перерыв до' },
] as const;

@Component({
  selector: 'hd-exception-dialog',
  imports: [
    InlineAlert,
    MatButtonModule,
    MatDatepickerModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatRadioModule,
    ReactiveFormsModule,
  ],
  providers: [FORM_FIELD_DEFAULTS, ...DATE_PROVIDERS],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>{{ exception ? 'Изменить исключение' : 'Новое исключение' }}</h2>
    <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
      <mat-dialog-content>
        <div class="fields">
          <mat-form-field>
            <mat-label>Дата</mat-label>
            <input matInput formControlName="date" [matDatepicker]="picker" />
            <mat-datepicker-toggle matIconSuffix [for]="picker" />
            <mat-datepicker #picker [startAt]="startAt" />
            @if (replaces()) {
              <mat-hint>На эту дату уже есть исключение: оно будет заменено.</mat-hint>
            }
            <mat-error>
              @if (form.controls.date.errors?.['server']; as message) {
                {{ message }}
              } @else {
                Укажите дату
              }
            </mat-error>
          </mat-form-field>
          <mat-radio-group formControlName="working" aria-label="Тип дня">
            <mat-radio-button [value]="false">Выходной день</mat-radio-button>
            <mat-radio-button [value]="true">Рабочий день</mat-radio-button>
          </mat-radio-group>
          @if (form.controls.working.value) {
            <div class="times" [attr.data-invalid]="timeErrors().length ? '' : null">
              @for (field of timeFields; track field.key) {
                <mat-form-field>
                  <mat-label>{{ field.label }}</mat-label>
                  <input matInput type="time" [formControlName]="field.key" />
                  <mat-error>{{ form.controls[field.key].errors?.['server'] }}</mat-error>
                </mat-form-field>
              }
            </div>
            @for (message of timeErrors(); track message) {
              <p class="field-error">{{ message }}</p>
            }
          }
          <mat-form-field>
            <mat-label>Описание</mat-label>
            <input matInput formControlName="description" autocomplete="off" />
            <mat-hint align="end">{{ form.controls.description.value.length }} / 255</mat-hint>
            <mat-error>
              @if (form.controls.description.errors?.['server']; as message) {
                {{ message }}
              } @else {
                Не более 255 символов
              }
            </mat-error>
          </mat-form-field>
          @if (alert(); as message) {
            <hd-inline-alert tone="danger">{{ message }}</hd-inline-alert>
          }
        </div>
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button matButton type="button" disabledInteractive [disabled]="busy()" (click)="cancel()">
          Отмена
        </button>
        <button matButton="filled" type="submit" disabledInteractive [disabled]="busy()">
          {{ busy() ? 'Сохранение…' : 'Сохранить' }}
        </button>
      </mat-dialog-actions>
    </form>
  `,
  styles: `
    form {
      display: contents;
    }

    .fields {
      display: flex;
      flex-direction: column;
      gap: var(--space-3);
      padding-block-start: var(--space-1);
    }

    mat-radio-group {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
    }

    .times {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr));
      gap: var(--space-3);
    }

    p {
      margin: 0;
    }
  `,
})
export class ExceptionDialog {
  private readonly api = inject(AdminApi);
  private readonly ref = inject<MatDialogRef<ExceptionDialog, CalendarExceptionDto>>(MatDialogRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly data = inject<ExceptionDialogData>(MAT_DIALOG_DATA);
  protected readonly exception = this.data.exception ?? null;
  protected readonly timeFields = TIME_FIELDS;
  protected readonly startAt =
    this.data.year === new Date().getFullYear() ? new Date() : new Date(this.data.year, 0, 1);

  protected readonly busy = signal(false);
  protected readonly alert = signal<string | null>(null);

  protected readonly form = new FormGroup(
    {
      date: new FormControl<Date | null>(fromIsoDate(this.exception?.date ?? null), Validators.required),
      working: new FormControl(this.exception?.working ?? false, { nonNullable: true }),
      startTime: this.time('startTime', '09:00'),
      endTime: this.time('endTime', '18:00'),
      breakStart: this.time('breakStart', '13:00'),
      breakEnd: this.time('breakEnd', '14:00'),
      description: new FormControl(this.exception?.description ?? '', {
        nonNullable: true,
        validators: Validators.maxLength(255),
      }),
    },
    { validators: dayRule },
  );

  constructor() {
    if (this.exception) {
      this.form.controls.date.disable();
    }
  }

  protected replaces(): boolean {
    const date = this.form.controls.date.value;
    return !this.exception && !!date && this.data.existingDates.includes(toIsoDate(date));
  }

  protected timeErrors(): string[] {
    const touched = TIME_FIELDS.some(({ key }) => {
      const control = this.form.controls[key];
      return control.touched || control.dirty;
    });
    return touched ? Object.keys(this.form.errors ?? {}).flatMap((key) => ADMIN_ERROR_TEXT[key] ?? []) : [];
  }

  protected submit(): void {
    if (this.busy()) {
      return;
    }
    this.alert.set(null);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      focusFirstInvalid(this.host.nativeElement, this.injector);
      return;
    }
    this.busy.set(true);
    this.ref.disableClose = true;
    this.api
      .putException(this.request())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => this.ref.close(result),
        error: (error: HttpErrorResponse) => {
          this.busy.set(false);
          this.ref.disableClose = false;
          this.alert.set(applyServerErrors(this.form, toApiProblem(error)));
          focusFirstInvalid(this.host.nativeElement, this.injector);
        },
      });
  }

  protected cancel(): void {
    if (this.busy()) return;
    this.ref.close();
  }

  /** У рабочего дня без перерыва поля перерыва остаются пустыми, у выходного получают значения по умолчанию. */
  private time(key: (typeof TIME_FIELDS)[number]['key'], fallback: string): FormControl<string> {
    const exception = this.data.exception;
    const value = exception?.working ? (exception[key] ?? '') : fallback;
    return new FormControl(value, { nonNullable: true });
  }

  private request(): CalendarExceptionDto {
    const value = this.form.getRawValue();
    const time = (text: string): string | null => (value.working && text ? text : null);
    return {
      date: toIsoDate(value.date as Date),
      working: value.working,
      startTime: time(value.startTime),
      endTime: time(value.endTime),
      breakStart: time(value.breakStart),
      breakEnd: time(value.breakEnd),
      description: value.description.trim() || null,
    };
  }
}
