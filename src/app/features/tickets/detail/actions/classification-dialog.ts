import type { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatRadioModule } from '@angular/material/radio';
import { MatSelectModule } from '@angular/material/select';
import { startWith } from 'rxjs';

import type { PriorityMatrixEntry } from '@core/api/admin-models';
import { toApiProblem } from '@core/api/api-problem';
import { CatalogApi } from '@core/api/catalog-api.service';
import type { CategoryDto, ImpactLevel, TicketDto, TicketPriority } from '@core/api/models';
import { TicketsApi } from '@core/api/tickets-api.service';
import { PRIORITY_META } from '@shared/format/labels';
import { applyServerErrors } from '@shared/forms/server-errors';
import { CategorySelect } from '@shared/ui/category-select/category-select';
import { FORM_FIELD_DEFAULTS } from '@shared/ui/form-field-defaults';
import { InlineAlert } from '@shared/ui/inline-alert/inline-alert';
import { PriorityBadge } from '@shared/ui/priority-badge/priority-badge';

import { IMPACT_LABEL, URGENCY_LABEL } from '../../shared/ticket-labels';
import { type ActionOutcome, closingOutcome } from './action-runner';

export interface ClassificationDialogData {
  ticket: TicketDto;
}

type PriorityMode = 'matrix' | 'manual';

@Component({
  selector: 'hd-classification-dialog',
  imports: [
    CategorySelect,
    InlineAlert,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatRadioModule,
    MatSelectModule,
    PriorityBadge,
    ReactiveFormsModule,
  ],
  providers: [FORM_FIELD_DEFAULTS],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './classification-dialog.html',
  styles: `
    mat-form-field,
    hd-category-select {
      display: block;
      width: 100%;
    }

    mat-radio-group {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
      margin-bottom: var(--space-2);
    }

    .preview {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-2);
    }
  `,
})
export class ClassificationDialog {
  private readonly data = inject<ClassificationDialogData>(MAT_DIALOG_DATA);
  private readonly dialogRef = inject<MatDialogRef<ClassificationDialog, ActionOutcome>>(MatDialogRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly catalog = inject(CatalogApi);
  private readonly api = inject(TicketsApi);

  protected readonly impactLabel = IMPACT_LABEL;
  protected readonly urgencyLabel = URGENCY_LABEL;
  protected readonly priorityMeta = PRIORITY_META;
  protected readonly levels = Object.keys(IMPACT_LABEL) as ImpactLevel[];
  protected readonly priorities = Object.keys(PRIORITY_META) as TicketPriority[];

  protected readonly form = new FormGroup({
    categoryId: new FormControl<number | null>(this.data.ticket.category?.id ?? null),
    mode: new FormControl<PriorityMode>(
      this.data.ticket.impact && this.data.ticket.urgency ? 'matrix' : 'manual',
      { nonNullable: true },
    ),
    impact: new FormControl<ImpactLevel | null>(this.data.ticket.impact),
    urgency: new FormControl<ImpactLevel | null>(this.data.ticket.urgency),
    priority: new FormControl<TicketPriority>(this.data.ticket.priority, { nonNullable: true }),
  });

  protected readonly mode = toSignal(this.form.controls.mode.valueChanges, {
    initialValue: this.form.controls.mode.value,
  });
  private readonly impact = toSignal(this.form.controls.impact.valueChanges, {
    initialValue: this.form.controls.impact.value,
  });
  private readonly urgency = toSignal(this.form.controls.urgency.valueChanges, {
    initialValue: this.form.controls.urgency.value,
  });

  protected readonly categories = signal<CategoryDto[]>([]);
  protected readonly categoriesFailed = signal(false);
  private readonly matrix = signal<PriorityMatrixEntry[] | null>(null);
  protected readonly matrixFailed = signal(false);
  protected readonly preview = computed(
    () =>
      this.matrix()?.find((entry) => entry.impact === this.impact() && entry.urgency === this.urgency())
        ?.priority ?? null,
  );
  protected readonly pending = signal(false);
  protected readonly error = signal<string | null>(null);

  constructor() {
    const { mode, impact, urgency } = this.form.controls;
    mode.valueChanges.pipe(startWith(mode.value), takeUntilDestroyed()).subscribe((value) => {
      for (const control of [impact, urgency]) {
        control.setValidators(value === 'matrix' ? Validators.required : null);
        control.updateValueAndValidity();
      }
    });
    this.catalog
      .categories()
      .pipe(takeUntilDestroyed())
      .subscribe({
        next: (categories) => this.categories.set(categories),
        error: () => this.categoriesFailed.set(true),
      });
    this.catalog
      .priorityMatrix()
      .pipe(takeUntilDestroyed())
      .subscribe({
        next: (matrix) => this.matrix.set(matrix.entries),
        error: () => this.matrixFailed.set(true),
      });
  }

  protected submit(): void {
    if (this.pending()) {
      return;
    }
    // Прежние ошибки сервера снимаются перед новой попыткой.
    Object.values(this.form.controls).forEach((control) => control.updateValueAndValidity());
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const value = this.form.getRawValue();
    this.pending.set(true);
    this.error.set(null);
    this.dialogRef.disableClose = true;
    this.api
      .classify(
        this.data.ticket.id,
        {
          categoryId: value.categoryId,
          version: this.data.ticket.version,
          ...(value.mode === 'matrix'
            ? { impact: value.impact!, urgency: value.urgency! }
            : { priority: value.priority }),
        },
        { silent: true },
      )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (ticket) => this.dialogRef.close({ kind: 'done', ticket }),
        error: (error: HttpErrorResponse) => this.fail(error),
      });
  }

  private fail(error: HttpErrorResponse): void {
    this.pending.set(false);
    this.dialogRef.disableClose = false;
    const outcome = closingOutcome(error);
    if (outcome) {
      this.dialogRef.close(outcome);
      return;
    }
    const rest = applyServerErrors(this.form, toApiProblem(error));
    // У выбора категории нет своего места для ошибки: она идет в общий блок.
    const category = this.form.controls.categoryId.errors?.['server'] as string | undefined;
    this.error.set(category ?? rest);
  }
}
