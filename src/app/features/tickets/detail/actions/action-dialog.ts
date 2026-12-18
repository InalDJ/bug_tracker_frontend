import { CdkTextareaAutosize } from '@angular/cdk/text-field';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import type { Observable } from 'rxjs';

import type { TicketDto } from '@core/api/models';
import { applyServerErrors } from '@shared/forms/server-errors';
import { notBlank } from '@shared/forms/validators';
import { FORM_FIELD_DEFAULTS } from '@shared/ui/form-field-defaults';
import { InlineAlert } from '@shared/ui/inline-alert/inline-alert';

import { type ActionOutcome, type StepFailedError, closingOutcome } from './action-runner';
import type { TicketAction } from './ticket-actions';

export interface ActionDialogData {
  action: TicketAction;
  info?: string;
  submit: (text: string | null) => Observable<TicketDto>;
}

@Component({
  selector: 'hd-action-dialog',
  imports: [
    CdkTextareaAutosize,
    InlineAlert,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    ReactiveFormsModule,
  ],
  providers: [FORM_FIELD_DEFAULTS],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>{{ dialog.title }}</h2>
    <mat-dialog-content>
      @if (dialog.text || data.info) {
        <div id="hd-action-text">
          @if (dialog.text) {
            <p>{{ dialog.text }}</p>
          }
          @if (data.info) {
            <p>{{ data.info }}</p>
          }
        </div>
      }
      @if (error(); as message) {
        <hd-inline-alert tone="danger">{{ message }}</hd-inline-alert>
      }
      @if (dialog.field; as field) {
        <mat-form-field>
          <mat-label>{{ field.label }}</mat-label>
          <textarea
            #textarea
            matInput
            [formControl]="control"
            [required]="field.required"
            cdkTextareaAutosize
            cdkAutosizeMinRows="4"
            [readonly]="pending()"
          ></textarea>
          @if (field.hint) {
            <mat-hint>{{ field.hint }}</mat-hint>
          }
          <mat-hint align="end">{{ control.value.length }} / 4000</mat-hint>
          <mat-error>
            {{
              control.errors?.['server'] ??
                (control.errors?.['maxlength'] ? 'Не более 4000 символов' : 'Введите текст')
            }}
          </mat-error>
        </mat-form-field>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button matButton="outlined" type="button" [disabled]="pending()" [mat-dialog-close]="undefined">
        Отмена
      </button>
      <button
        matButton="filled"
        type="button"
        [class.hd-btn-danger]="dialog.tone === 'danger'"
        [disabled]="pending()"
        (click)="submit()"
      >
        {{ dialog.confirmLabel }}
      </button>
    </mat-dialog-actions>
  `,
  styles: `
    mat-form-field {
      width: 100%;
      /* Отделяет всплывшую подпись от текста и ошибки над полем. */
      margin-top: var(--space-2);
    }
  `,
})
export class ActionDialog {
  protected readonly data = inject<ActionDialogData>(MAT_DIALOG_DATA);
  private readonly dialogRef = inject<MatDialogRef<ActionDialog, ActionOutcome>>(MatDialogRef);
  private readonly destroyRef = inject(DestroyRef);

  private readonly textarea = viewChild<ElementRef<HTMLTextAreaElement>>('textarea');

  // Диалог открывается только для действий с описанием диалога.
  protected readonly dialog = this.data.action.dialog!;
  protected readonly control = new FormControl('', {
    nonNullable: true,
    validators: [...(this.dialog.field?.required ? [notBlank] : []), Validators.maxLength(4000)],
  });
  /** Имя контрола совпадает с полем сервера. */
  private readonly form = new FormGroup<Record<string, FormControl<string>>>(
    this.dialog.field ? { [this.dialog.field.name]: this.control } : {},
  );
  protected readonly pending = signal(false);
  protected readonly error = signal<string | null>(null);

  protected submit(): void {
    if (this.pending()) {
      return;
    }
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.textarea()?.nativeElement.focus();
      return;
    }
    this.pending.set(true);
    this.error.set(null);
    this.dialogRef.disableClose = true;
    this.data
      .submit(this.dialog.field ? this.control.value : null)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (ticket) => this.dialogRef.close({ kind: 'done', ticket }),
        error: (error: StepFailedError) => {
          this.pending.set(false);
          this.dialogRef.disableClose = false;
          const outcome = closingOutcome(error);
          if (outcome) {
            this.dialogRef.close(outcome);
            return;
          }
          this.error.set(applyServerErrors(this.form, error.problem));
        },
      });
  }
}
