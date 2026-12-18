import { BreakpointObserver } from '@angular/cdk/layout';
import type { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormArray, FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { format } from 'date-fns';
import { ru } from 'date-fns/locale/ru';
import { Observable, catchError, finalize, from, of, switchMap, tap } from 'rxjs';

import { AdminApi } from '@core/api/admin-api.service';
import type { CalendarExceptionDto, WorkDayDto, WorkScheduleDto } from '@core/api/admin-models';
import { toApiProblem } from '@core/api/api-problem';
import { fromIsoDate } from '@core/api/http-params';
import { applyServerErrors } from '@shared/forms/server-errors';
import type { HasUnsavedChanges } from '@shared/navigation/unsaved-changes.guard';
import { NotifyService } from '@shared/notify/notify.service';
import { ConfirmService } from '@shared/ui/confirm-dialog/confirm.service';
import { DATE_PROVIDERS } from '@shared/ui/date-adapter';
import { EmptyState } from '@shared/ui/empty-state/empty-state';
import { ErrorState } from '@shared/ui/error-state/error-state';
import { FORM_FIELD_DEFAULTS } from '@shared/ui/form-field-defaults';
import { InlineAlert } from '@shared/ui/inline-alert/inline-alert';
import { Skeleton } from '@shared/ui/skeleton/skeleton';

import { adminResource } from '../common/admin-resource';
import { adminDialogConfig, focusAfterRender, focusFirstInvalid } from '../common/admin-ui';
import { ADMIN_ERROR_TEXT, atLeastOneWorkingDay, dayRule } from '../common/admin-validators';
import { ExceptionDialog, ExceptionDialogData } from './exception-dialog';

const WEEK: readonly { day: WorkDayDto['dayOfWeek']; name: string }[] = [
  { day: 1, name: 'Понедельник' },
  { day: 2, name: 'Вторник' },
  { day: 3, name: 'Среда' },
  { day: 4, name: 'Четверг' },
  { day: 5, name: 'Пятница' },
  { day: 6, name: 'Суббота' },
  { day: 7, name: 'Воскресенье' },
];

const TIME_FIELDS = [
  { key: 'startTime', label: 'Начало', fallback: '09:00' },
  { key: 'endTime', label: 'Конец', fallback: '18:00' },
  { key: 'breakStart', label: 'Перерыв с', fallback: '13:00' },
  { key: 'breakEnd', label: 'Перерыв до', fallback: '14:00' },
] as const;

function dayGroup() {
  const time = () => new FormControl('', { nonNullable: true });
  return new FormGroup(
    {
      working: new FormControl(false, { nonNullable: true }),
      startTime: time(),
      endTime: time(),
      breakStart: time(),
      breakEnd: time(),
    },
    { validators: dayRule },
  );
}

type DayGroup = ReturnType<typeof dayGroup>;

function setTimesEnabled(group: DayGroup): void {
  for (const { key } of TIME_FIELDS) {
    const control = group.controls[key];
    if (group.controls.working.value) {
      control.enable({ emitEvent: false });
    } else {
      control.disable({ emitEvent: false });
    }
  }
}

function formatDate(date: string, pattern: string): string {
  const parsed = fromIsoDate(date);
  return parsed ? format(parsed, pattern, { locale: ru }) : date;
}

@Component({
  selector: 'hd-calendar-page',
  imports: [
    EmptyState,
    ErrorState,
    InlineAlert,
    MatButtonModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    ReactiveFormsModule,
    Skeleton,
  ],
  providers: [FORM_FIELD_DEFAULTS, ...DATE_PROVIDERS],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './calendar.page.html',
  styleUrl: './calendar.page.scss',
})
export class CalendarPage implements HasUnsavedChanges {
  private readonly api = inject(AdminApi);
  private readonly dialog = inject(MatDialog);
  private readonly breakpoints = inject(BreakpointObserver);
  private readonly confirm = inject(ConfirmService);
  private readonly notify = inject(NotifyService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');

  protected readonly timeFields = TIME_FIELDS;
  protected readonly rows = WEEK.map((item) => ({ ...item, group: dayGroup() }));
  protected readonly scheduleForm = new FormGroup({
    days: new FormArray(
      this.rows.map((row) => row.group),
      { validators: atLeastOneWorkingDay },
    ),
  });
  protected readonly busy = signal(false);
  protected readonly alert = signal<string | null>(null);

  private readonly currentYear = new Date().getFullYear();
  protected readonly years = [this.currentYear - 1, this.currentYear, this.currentYear + 1];
  protected readonly yearControl = new FormControl(this.currentYear, { nonNullable: true });
  protected readonly year = signal(this.currentYear);

  protected readonly schedule = adminResource(() =>
    this.api.schedule().pipe(tap((schedule) => this.fill(schedule))),
  );
  protected readonly exceptions = adminResource(() => this.api.exceptions(this.year()));

  private readonly pending = new Set<string>();

  constructor() {
    for (const { group } of this.rows) {
      group.controls.working.valueChanges.pipe(takeUntilDestroyed()).subscribe((working) => {
        if (working) {
          for (const { key, fallback } of TIME_FIELDS) {
            if (!group.controls[key].value) {
              group.controls[key].setValue(fallback, { emitEvent: false });
            }
          }
        }
        setTimesEnabled(group);
        group.updateValueAndValidity();
      });
    }
    this.yearControl.valueChanges.pipe(takeUntilDestroyed()).subscribe((year) => {
      this.year.set(year);
      void this.exceptions.refresh();
    });
  }

  hasUnsavedChanges(): boolean {
    return this.scheduleForm.dirty;
  }

  protected rowErrors(group: DayGroup): string[] {
    if (!group.touched && !group.dirty) {
      return [];
    }
    return Object.keys(group.errors ?? {}).flatMap((key) => ADMIN_ERROR_TEXT[key] ?? []);
  }

  protected daysError(): string | null {
    const { days } = this.scheduleForm.controls;
    const server: unknown = days.errors?.['server'];
    if (typeof server === 'string') {
      return server;
    }
    return (days.touched || days.dirty) && days.hasError('noWorkingDays')
      ? (ADMIN_ERROR_TEXT['noWorkingDays'] ?? null)
      : null;
  }

  protected saveSchedule(): void {
    if (this.busy()) {
      return;
    }
    this.alert.set(null);
    if (this.scheduleForm.invalid) {
      this.scheduleForm.markAllAsTouched();
      focusFirstInvalid(this.host.nativeElement, this.injector);
      return;
    }
    this.busy.set(true);
    this.api
      .updateSchedule(this.scheduleRequest())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (schedule) => {
          this.busy.set(false);
          this.fill(schedule);
          this.notify.success('График сохранен');
        },
        error: (error: HttpErrorResponse) => {
          this.busy.set(false);
          this.alert.set(applyServerErrors(this.scheduleForm, toApiProblem(error)));
          focusFirstInvalid(this.host.nativeElement, this.injector);
        },
      });
  }

  protected dateLabel(date: string): string {
    return formatDate(date, 'dd.MM.yyyy');
  }

  protected dateCell(date: string): string {
    return formatDate(date, 'dd.MM.yyyy, EEEEEE');
  }

  protected hours(item: CalendarExceptionDto): string {
    if (!item.working || !item.startTime || !item.endTime) {
      return '-';
    }
    const range = `${item.startTime}–${item.endTime}`;
    return item.breakStart && item.breakEnd ? `${range}, перерыв ${item.breakStart}–${item.breakEnd}` : range;
  }

  protected openException(event: Event, exception?: CalendarExceptionDto): void {
    if (!exception && this.exceptions.state().status !== 'ok') return;
    const trigger = event.currentTarget as HTMLElement;
    const data: ExceptionDialogData = {
      exception,
      year: this.year(),
      existingDates: (this.exceptions.data() ?? []).map((item) => item.date),
    };
    this.finish(
      trigger,
      this.dialog
        .open<ExceptionDialog, ExceptionDialogData, CalendarExceptionDto>(
          ExceptionDialog,
          adminDialogConfig(this.breakpoints, data, trigger),
        )
        .afterClosed()
        .pipe(
          switchMap((result): Observable<unknown> => {
            if (!result) {
              return of(null);
            }
            this.notify.success('Исключение сохранено');
            return from(this.exceptions.refresh());
          }),
        ),
    );
  }

  protected removeException(event: Event, { date }: CalendarExceptionDto): void {
    if (this.pending.has(date)) {
      return;
    }
    this.finish(
      event.currentTarget as HTMLElement,
      this.confirm
        .confirm({
          title: 'Удалить исключение?',
          text: `Исключение на ${this.dateLabel(date)} будет удалено.`,
          confirmLabel: 'Удалить',
          tone: 'danger',
        })
        .pipe(switchMap((ok): Observable<unknown> => (ok ? this.delete(date) : of(null)))),
    );
  }

  private delete(date: string): Observable<unknown> {
    this.pending.add(date);
    return this.api.deleteException(date).pipe(
      finalize(() => this.pending.delete(date)),
      tap(() => this.notify.success('Исключение удалено')),
      catchError((error: unknown) => {
        this.notify.error(toApiProblem(error as HttpErrorResponse).detail);
        return of(undefined);
      }),
      switchMap(() => this.exceptions.refresh()),
    );
  }

  /** `flow` выдает ровно одно значение, после чего фокус возвращается на триггер. */
  private finish(trigger: HTMLElement, flow: Observable<unknown>): void {
    flow
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => focusAfterRender(this.injector, trigger, () => this.heading().nativeElement));
  }

  private fill({ days }: WorkScheduleDto): void {
    for (const { day, group } of this.rows) {
      const dto = days.find((item) => item.dayOfWeek === day);
      group.reset(
        {
          working: dto?.working ?? false,
          startTime: dto?.startTime ?? '',
          endTime: dto?.endTime ?? '',
          breakStart: dto?.breakStart ?? '',
          breakEnd: dto?.breakEnd ?? '',
        },
        { emitEvent: false },
      );
      setTimesEnabled(group);
    }
  }

  private scheduleRequest(): WorkScheduleDto {
    return {
      days: this.rows.map(({ day, group }) => {
        const value = group.getRawValue();
        const time = (text: string): string | null => (value.working && text ? text : null);
        return {
          dayOfWeek: day,
          working: value.working,
          startTime: time(value.startTime),
          endTime: time(value.endTime),
          breakStart: time(value.breakStart),
          breakEnd: time(value.breakEnd),
        };
      }),
    };
  }
}
