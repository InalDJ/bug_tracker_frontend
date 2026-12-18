import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { ActivatedRoute, Router } from '@angular/router';
import {
  Observable,
  Subject,
  catchError,
  distinctUntilChanged,
  map,
  merge,
  of,
  startWith,
  switchMap,
} from 'rxjs';

import { toApiProblem } from '@core/api/api-problem';
import type { ApiProblem, ReportGranularity, ReportQuery, ReportSummaryDto } from '@core/api/models';
import { ReportsApiService } from '@core/api/reports-api.service';
import { formatDate } from '@shared/format/report-format';
import { ErrorState } from '@shared/ui/error-state/error-state';
import { FORM_FIELD_DEFAULTS } from '@shared/ui/form-field-defaults';
import { PageHeader } from '@shared/ui/page-header/page-header';
import { IsoPeriod, REPORT_TODAY, previousPeriod } from '@shared/ui/period-picker/period';
import { PeriodPicker } from '@shared/ui/period-picker/period-picker';
import { Skeleton } from '@shared/ui/skeleton/skeleton';

import { ReportExportButton } from './common/report-export-button';
import {
  GRANULARITY_OPTIONS,
  ReportUrlState,
  effectiveGranularity,
  readReportUrl,
  reportQueryParams,
} from './common/report-url';
import {
  assigneeTable,
  categoryTable,
  priorityTable,
  statusTable,
  summaryTable,
  timelineTable,
} from './common/report-view';
import { ReportTable } from './report-table';

interface ReportData {
  current: ReportSummaryDto;
  comparison: ReportSummaryDto | null;
}

type LoadState =
  { status: 'loading' } | { status: 'ok'; data: ReportData } | { status: 'error'; problem: ApiProblem };

interface ReportRequest {
  query: ReportQuery;
  compare: IsoPeriod | null;
}

const formatPeriod = (p: IsoPeriod) => `${formatDate(p.start)} - ${formatDate(p.end)}`;

@Component({
  selector: 'hd-reports-page',
  imports: [
    ErrorState,
    MatButtonModule,
    MatFormFieldModule,
    MatSelectModule,
    MatSlideToggleModule,
    PageHeader,
    PeriodPicker,
    ReportExportButton,
    ReportTable,
    Skeleton,
  ],
  providers: [FORM_FIELD_DEFAULTS],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './reports.page.html',
  styleUrl: './reports.page.scss',
})
export class ReportsPage {
  private readonly api = inject(ReportsApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly today = inject(REPORT_TODAY)();

  protected readonly granularities = GRANULARITY_OPTIONS;

  protected readonly urlState = toSignal(
    this.route.queryParamMap.pipe(map((params) => readReportUrl(params, this.today))),
    { requireSync: true },
  );
  protected readonly query = computed<ReportQuery>(() => {
    const state = this.urlState();
    return { ...state.period, granularity: effectiveGranularity(state) };
  });
  private readonly request = computed<ReportRequest>(() => ({
    query: this.query(),
    compare: this.urlState().compare,
  }));
  protected readonly caption = computed(() => {
    const { period, compare } = this.urlState();
    const main = `Основной период: ${formatPeriod(period)}`;
    return compare ? `${main}; сравнение: ${formatPeriod(compare)}` : main;
  });

  protected readonly reload = new Subject<void>();
  private readonly state = toSignal(
    merge(
      toObservable(this.request).pipe(
        distinctUntilChanged((a, b) => JSON.stringify(a) === JSON.stringify(b)),
      ),
      this.reload.pipe(map(() => this.request())),
    ).pipe(
      switchMap((request) =>
        this.load(request).pipe(
          map((data): LoadState => ({ status: 'ok', data })),
          catchError((error: HttpErrorResponse) =>
            of<LoadState>({ status: 'error', problem: toApiProblem(error) }),
          ),
          startWith({ status: 'loading' } as LoadState),
        ),
      ),
    ),
    { initialValue: { status: 'loading' } as LoadState },
  );

  protected readonly problem = computed(() => {
    const state = this.state();
    return state.status === 'error' ? state.problem : null;
  });

  protected readonly sections = computed(() => {
    const state = this.state();
    if (state.status !== 'ok') return null;
    const { current, comparison } = state.data;
    return [
      {
        id: 'summary',
        title: 'Сводка показателей',
        sortable: false,
        model: summaryTable(current, comparison),
      },
      { id: 'category', title: 'По категориям', sortable: true, model: categoryTable(current, comparison) },
      { id: 'status', title: 'По статусам', sortable: true, model: statusTable(current, comparison) },
      { id: 'priority', title: 'По приоритетам', sortable: true, model: priorityTable(current, comparison) },
      { id: 'assignee', title: 'По исполнителям', sortable: true, model: assigneeTable(current, comparison) },
      { id: 'timeline', title: 'Динамика', sortable: true, model: timelineTable(current) },
    ];
  });

  protected onPeriod(period: IsoPeriod): void {
    this.navigate({ ...this.urlState(), period });
  }

  protected onGranularity(granularity: ReportGranularity): void {
    this.navigate({ ...this.urlState(), granularity });
  }

  protected onCompare(compare: IsoPeriod | null): void {
    this.navigate({ ...this.urlState(), compare });
  }

  protected onCompareToggle(checked: boolean): void {
    this.onCompare(checked ? previousPeriod(this.urlState().period) : null);
  }

  private load({ query, compare }: ReportRequest): Observable<ReportData> {
    if (!compare) {
      return this.api.summary(query).pipe(map((current): ReportData => ({ current, comparison: null })));
    }
    return this.api.compare({ ...query, compareStart: compare.start, compareEnd: compare.end });
  }

  private navigate(state: ReportUrlState): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams: reportQueryParams(state) });
  }
}
