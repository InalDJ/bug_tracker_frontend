import { DatePipe } from '@angular/common';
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
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import {
  MAT_PAGINATOR_DEFAULT_OPTIONS,
  MatPaginatorIntl,
  MatPaginatorModule,
  PageEvent,
} from '@angular/material/paginator';
import { MatSelectModule } from '@angular/material/select';
import {
  catchError,
  debounceTime,
  distinctUntilChanged,
  finalize,
  from,
  map,
  of,
  switchMap,
  tap,
} from 'rxjs';

import { AdminApi } from '@core/api/admin-api.service';
import type {
  EmailOutboxDto,
  EmailOutboxQuery,
  EmailStatus,
  SecurityEventDto,
  SecurityEventQuery,
  SecurityEventType,
} from '@core/api/admin-models';
import { toApiProblem } from '@core/api/api-problem';
import { toIsoDate } from '@core/api/http-params';
import { NotifyService } from '@shared/notify/notify.service';
import { DATE_PROVIDERS } from '@shared/ui/date-adapter';
import { EmptyState } from '@shared/ui/empty-state/empty-state';
import { ErrorState } from '@shared/ui/error-state/error-state';
import { FORM_FIELD_DEFAULTS } from '@shared/ui/form-field-defaults';
import { RuPaginatorIntl } from '@shared/ui/paginator-intl';
import { Skeleton } from '@shared/ui/skeleton/skeleton';

import { adminResource } from '../common/admin-resource';
import { focusAfterRender } from '../common/admin-ui';
import { EMAIL_STATUS_META, SECURITY_EVENT_LABEL } from './journal-labels';

const PAGE_SIZE = 10;

@Component({
  selector: 'hd-journal-page',
  imports: [
    DatePipe,
    EmptyState,
    ErrorState,
    MatButtonModule,
    MatDatepickerModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatPaginatorModule,
    MatSelectModule,
    ReactiveFormsModule,
    Skeleton,
  ],
  providers: [
    FORM_FIELD_DEFAULTS,
    ...DATE_PROVIDERS,
    { provide: MatPaginatorIntl, useClass: RuPaginatorIntl },
    { provide: MAT_PAGINATOR_DEFAULT_OPTIONS, useValue: { formFieldAppearance: 'outline' } },
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './journal.page.html',
  styleUrl: './journal.page.scss',
})
export class JournalPage {
  private readonly api = inject(AdminApi);
  private readonly notify = inject(NotifyService);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly outboxHeading = viewChild.required<ElementRef<HTMLElement>>('outboxHeading');

  protected readonly eventLabel = SECURITY_EVENT_LABEL;
  protected readonly eventTypes = Object.keys(SECURITY_EVENT_LABEL) as SecurityEventType[];
  protected readonly statusMeta = EMAIL_STATUS_META;
  protected readonly statuses = Object.keys(EMAIL_STATUS_META) as EmailStatus[];

  protected readonly type = new FormControl<SecurityEventType | ''>('', { nonNullable: true });
  protected readonly period = new FormGroup({
    from: new FormControl<Date | null>(null),
    to: new FormControl<Date | null>(null),
  });
  protected readonly username = new FormControl('', { nonNullable: true });
  protected readonly status = new FormControl<EmailStatus | ''>('', { nonNullable: true });

  private readonly securityQuery = signal<SecurityEventQuery>({ page: 0, size: PAGE_SIZE });
  private readonly outboxQuery = signal<EmailOutboxQuery>({ page: 0, size: PAGE_SIZE });
  protected readonly events = adminResource(() => this.api.securityEvents(this.securityQuery()));
  protected readonly outbox = adminResource(() => this.api.emailOutbox(this.outboxQuery()));
  protected readonly retrying = signal<ReadonlySet<number>>(new Set());

  constructor() {
    this.type.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe((type) => this.filterEvents({ type: type || undefined }));
    this.username.valueChanges
      .pipe(
        debounceTime(300),
        map((value) => value.trim()),
        distinctUntilChanged(),
        takeUntilDestroyed(),
      )
      .subscribe((q) => this.filterEvents({ q: q || undefined }));
    this.period.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.applyPeriod());
    this.status.valueChanges.pipe(takeUntilDestroyed()).subscribe((status) => {
      this.outboxQuery.update((query) => ({ ...query, status: status || undefined, page: 0 }));
      void this.outbox.refresh();
    });
  }

  protected request({ method, path }: SecurityEventDto): string {
    return method ? `${method} ${path ?? ''}` : '-';
  }

  protected onEventsPage({ pageIndex }: PageEvent): void {
    this.securityQuery.update((query) => ({ ...query, page: pageIndex }));
    void this.events.refresh();
  }

  protected onOutboxPage({ pageIndex }: PageEvent): void {
    this.outboxQuery.update((query) => ({ ...query, page: pageIndex }));
    void this.outbox.refresh();
  }

  protected retry({ id }: EmailOutboxDto, event: Event): void {
    if (this.retrying().has(id)) {
      return;
    }
    const trigger = event.currentTarget as HTMLElement;
    this.retrying.update((ids) => new Set(ids).add(id));
    this.api
      .retryEmail(id)
      .pipe(
        tap(() => this.notify.success('Письмо поставлено в очередь')),
        catchError((error: unknown) => {
          this.notify.error(toApiProblem(error as HttpErrorResponse).detail);
          return of(undefined);
        }),
        finalize(() => this.retrying.update((ids) => new Set([...ids].filter((item) => item !== id)))),
        switchMap(() => from(this.outbox.refresh())),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => focusAfterRender(this.injector, trigger, () => this.outboxHeading().nativeElement));
  }

  /** Период применяется, только когда обе даты заданы или обе пусты. */
  private applyPeriod(): void {
    const { from: start, to: end } = this.period.getRawValue();
    if (this.period.invalid || !start !== !end) {
      return;
    }
    const next = { from: start ? toIsoDate(start) : undefined, to: end ? toIsoDate(end) : undefined };
    const current = this.securityQuery();
    if (current.from !== next.from || current.to !== next.to) {
      this.filterEvents(next);
    }
  }

  private filterEvents(patch: SecurityEventQuery): void {
    this.securityQuery.update((query) => ({ ...query, ...patch, page: 0 }));
    void this.events.refresh();
  }
}
