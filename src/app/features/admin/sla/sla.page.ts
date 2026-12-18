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
import { FormArray, FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { forkJoin, tap } from 'rxjs';

import { AdminApi } from '@core/api/admin-api.service';
import type { PriorityMatrixDto, SettingsDto } from '@core/api/admin-models';
import { toApiProblem } from '@core/api/api-problem';
import type { ImpactLevel, TicketPriority } from '@core/api/models';
import { PRIORITY_META } from '@shared/format/labels';
import { applyServerErrors } from '@shared/forms/server-errors';
import type { HasUnsavedChanges } from '@shared/navigation/unsaved-changes.guard';
import { NotifyService } from '@shared/notify/notify.service';
import { ErrorState } from '@shared/ui/error-state/error-state';
import { FORM_FIELD_DEFAULTS } from '@shared/ui/form-field-defaults';
import { InlineAlert } from '@shared/ui/inline-alert/inline-alert';
import { PriorityBadge } from '@shared/ui/priority-badge/priority-badge';
import { Skeleton } from '@shared/ui/skeleton/skeleton';

import { IMPACT_LABEL, URGENCY_LABEL } from '../../tickets/shared/ticket-labels';
import { adminResource } from '../common/admin-resource';
import { focusFirstInvalid, minutesToParts, partsToMinutes } from '../common/admin-ui';
import { ADMIN_ERROR_TEXT, oneDecimal, slaOrder, slaParts } from '../common/admin-validators';

type SlaKey = 'slaDefaultResponse' | 'slaDefaultResolution';

const LEVELS: readonly ImpactLevel[] = ['HIGH', 'MEDIUM', 'LOW'];

function partsGroup() {
  return new FormGroup(
    { hours: new FormControl<number | null>(null), minutes: new FormControl<number | null>(null) },
    { validators: slaParts() },
  );
}

function integer(min: number, max: number): FormControl<number | null> {
  return new FormControl<number | null>(null, [
    Validators.required,
    Validators.min(min),
    Validators.max(max),
    Validators.pattern(/^\d+$/),
  ]);
}

function factor(): FormControl<number | null> {
  return new FormControl<number | null>(null, [
    Validators.required,
    Validators.min(0.1),
    Validators.max(10),
    oneDecimal,
  ]);
}

function matrixRows() {
  return LEVELS.map((impact) => ({
    impact,
    header: `Воздействие: ${IMPACT_LABEL[impact].toLowerCase()}`,
    cells: LEVELS.map((urgency) => ({
      impact,
      urgency,
      label: `Приоритет: воздействие ${IMPACT_LABEL[impact].toLowerCase()}, срочность ${URGENCY_LABEL[urgency].toLowerCase()}`,
      control: new FormControl<TicketPriority>('MEDIUM', { nonNullable: true }),
    })),
  }));
}

@Component({
  selector: 'hd-sla-page',
  imports: [
    ErrorState,
    InlineAlert,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    PriorityBadge,
    ReactiveFormsModule,
    Skeleton,
  ],
  providers: [FORM_FIELD_DEFAULTS],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './sla.page.html',
  styleUrl: './sla.page.scss',
})
export class SlaPage implements HasUnsavedChanges {
  private readonly api = inject(AdminApi);
  private readonly notify = inject(NotifyService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly priorityMeta = PRIORITY_META;
  protected readonly priorities = Object.keys(PRIORITY_META) as TicketPriority[];
  protected readonly urgencyHeaders = LEVELS.map(
    (urgency) => `Срочность: ${URGENCY_LABEL[urgency].toLowerCase()}`,
  );
  protected readonly slaFields = [
    { key: 'slaDefaultResponse', legend: 'Норматив реакции' },
    { key: 'slaDefaultResolution', legend: 'Норматив решения' },
  ] as const;
  protected readonly stepText = ADMIN_ERROR_TEXT['step'];

  protected readonly settingsForm = new FormGroup(
    {
      slaWarningThresholdPercent: integer(50, 95),
      slaDefaultResponse: partsGroup(),
      slaDefaultResolution: partsGroup(),
      priorityFactors: new FormGroup({
        CRITICAL: factor(),
        HIGH: factor(),
        MEDIUM: factor(),
        LOW: factor(),
      }),
      autoCloseWorkingDays: integer(1, 30),
      maxAssignmentsPerExecutor: integer(1, 1000),
    },
    { validators: slaOrder('slaDefaultResponse', 'slaDefaultResolution') },
  );
  protected readonly matrix = matrixRows();
  private readonly cells = this.matrix.flatMap((row) => row.cells);
  protected readonly matrixForm = new FormArray(this.cells.map((cell) => cell.control));

  protected readonly timezone = signal('');
  protected readonly settingsBusy = signal(false);
  protected readonly matrixBusy = signal(false);
  protected readonly settingsAlert = signal<string | null>(null);
  protected readonly matrixAlert = signal<string | null>(null);

  protected readonly data = adminResource(() =>
    forkJoin({ settings: this.api.settings(), matrix: this.api.priorityMatrix() }).pipe(
      tap(({ settings, matrix }) => {
        this.fillSettings(settings);
        this.fillMatrix(matrix);
      }),
    ),
  );

  hasUnsavedChanges(): boolean {
    return this.settingsForm.dirty || this.matrixForm.dirty;
  }

  protected slaError(key: SlaKey): string | null {
    const { slaDefaultResponse, slaDefaultResolution } = this.settingsForm.controls;
    const group = this.settingsForm.controls[key];
    const touched = (item: typeof group): boolean => item.touched || item.dirty;
    if (touched(group) && group.hasError('slaRange')) {
      return ADMIN_ERROR_TEXT['slaRange'] ?? null;
    }
    return key === 'slaDefaultResolution' &&
      (touched(slaDefaultResponse) || touched(slaDefaultResolution)) &&
      this.settingsForm.hasError('slaOrder')
      ? (ADMIN_ERROR_TEXT['slaOrder'] ?? null)
      : null;
  }

  protected saveSettings(): void {
    if (this.settingsBusy()) {
      return;
    }
    this.settingsAlert.set(null);
    if (this.settingsForm.invalid) {
      this.settingsForm.markAllAsTouched();
      focusFirstInvalid(this.host.nativeElement, this.injector);
      return;
    }
    this.settingsBusy.set(true);
    this.api
      .updateSettings(this.settingsRequest())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (settings) => {
          this.settingsBusy.set(false);
          this.fillSettings(settings);
          this.notify.success('Параметры сохранены');
        },
        error: (error: HttpErrorResponse) => {
          this.settingsBusy.set(false);
          this.settingsAlert.set(
            applyServerErrors(this.settingsForm, toApiProblem(error), {
              fields: {
                slaDefaultResponseMinutes: 'slaDefaultResponse.hours',
                slaDefaultResolutionMinutes: 'slaDefaultResolution.hours',
              },
            }),
          );
          focusFirstInvalid(this.host.nativeElement, this.injector);
        },
      });
  }

  protected saveMatrix(): void {
    if (this.matrixBusy()) {
      return;
    }
    this.matrixAlert.set(null);
    this.matrixBusy.set(true);
    const entries = this.cells.map(({ impact, urgency, control }) => ({
      impact,
      urgency,
      priority: control.value,
    }));
    this.api
      .updatePriorityMatrix({ entries })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (matrix) => {
          this.matrixBusy.set(false);
          this.fillMatrix(matrix);
          this.notify.success('Матрица сохранена');
        },
        error: (error: HttpErrorResponse) => {
          this.matrixBusy.set(false);
          this.matrixAlert.set(toApiProblem(error).detail);
        },
      });
  }

  private settingsRequest(): SettingsDto {
    const value = this.settingsForm.getRawValue();
    const { CRITICAL, HIGH, MEDIUM, LOW } = value.priorityFactors;
    const { slaDefaultResponse: response, slaDefaultResolution: resolution } = value;
    return {
      slaWarningThresholdPercent: Number(value.slaWarningThresholdPercent),
      slaDefaultResponseMinutes: partsToMinutes(response.hours, response.minutes),
      slaDefaultResolutionMinutes: partsToMinutes(resolution.hours, resolution.minutes),
      priorityFactors: {
        CRITICAL: Number(CRITICAL),
        HIGH: Number(HIGH),
        MEDIUM: Number(MEDIUM),
        LOW: Number(LOW),
      },
      autoCloseWorkingDays: Number(value.autoCloseWorkingDays),
      maxAssignmentsPerExecutor: Number(value.maxAssignmentsPerExecutor),
      timezone: this.timezone(),
    };
  }

  private fillSettings(settings: SettingsDto): void {
    this.timezone.set(settings.timezone);
    this.settingsForm.reset({
      slaWarningThresholdPercent: settings.slaWarningThresholdPercent,
      slaDefaultResponse: minutesToParts(settings.slaDefaultResponseMinutes),
      slaDefaultResolution: minutesToParts(settings.slaDefaultResolutionMinutes),
      priorityFactors: settings.priorityFactors,
      autoCloseWorkingDays: settings.autoCloseWorkingDays,
      maxAssignmentsPerExecutor: settings.maxAssignmentsPerExecutor,
    });
  }

  private fillMatrix({ entries }: PriorityMatrixDto): void {
    this.matrixForm.reset(
      this.cells.map(
        ({ impact, urgency }) =>
          entries.find((entry) => entry.impact === impact && entry.urgency === urgency)?.priority ?? 'MEDIUM',
      ),
    );
  }
}
