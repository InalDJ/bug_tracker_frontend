import { NgTemplateOutlet } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';
import { ActivatedRoute, Router } from '@angular/router';
import { Subject, catchError, distinctUntilChanged, map, merge, of, startWith, switchMap } from 'rxjs';

import { toApiProblem } from '@core/api/api-problem';
import type { ApiProblem, ReportGranularity, ReportQuery, ReportSummaryDto } from '@core/api/models';
import { ReportsApiService } from '@core/api/reports-api.service';
import { formatInt, formatPercent } from '@shared/format/report-format';
import { ChartCard } from '@shared/ui/chart-card/chart-card';
import { ChartComponent } from '@shared/ui/chart/chart';
import { ChartPalette } from '@shared/ui/chart/chart-palette';
import { ErrorState } from '@shared/ui/error-state/error-state';
import { FORM_FIELD_DEFAULTS } from '@shared/ui/form-field-defaults';
import { KpiList } from '@shared/ui/kpi-list/kpi-list';
import { PageHeader } from '@shared/ui/page-header/page-header';
import { IsoPeriod, REPORT_TODAY } from '@shared/ui/period-picker/period';
import { PeriodPicker } from '@shared/ui/period-picker/period-picker';
import { Skeleton } from '@shared/ui/skeleton/skeleton';
import { StatusBadge } from '@shared/ui/status-badge/status-badge';

import { ReportExportButton } from '../reports/common/report-export-button';
import {
  GRANULARITY_OPTIONS,
  ReportUrlState,
  effectiveGranularity,
  readReportUrl,
  reportQueryParams,
} from '../reports/common/report-url';
import {
  assigneeTable,
  categoryTable,
  kpiItems,
  priorityRows,
  priorityTable,
  statusRows,
  statusTable,
  summaryTable,
  timelineTable,
} from '../reports/common/report-view';

import {
  categoryLabel,
  categoryOption,
  dynamicsLabel,
  dynamicsOption,
  priorityLabel,
  priorityOption,
  slaLabel,
  slaOption,
  slaOverThreshold,
  statusLabel,
  statusOption,
} from './chart-options';

type LoadState =
  { status: 'loading' } | { status: 'ok'; data: ReportSummaryDto } | { status: 'error'; problem: ApiProblem };

const SLA_ROWS = ['slaEvaluated', 'slaMet', 'slaBreached', 'compliance', 'responseBreached'];

@Component({
  selector: 'hd-dashboard-page',
  imports: [
    ChartCard,
    ChartComponent,
    ErrorState,
    KpiList,
    MatFormFieldModule,
    MatIconModule,
    MatSelectModule,
    NgTemplateOutlet,
    PageHeader,
    PeriodPicker,
    ReportExportButton,
    Skeleton,
    StatusBadge,
  ],
  providers: [FORM_FIELD_DEFAULTS, ChartPalette],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './dashboard.page.html',
  styleUrl: './dashboard.page.scss',
})
export class DashboardPage {
  private readonly api = inject(ReportsApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly palette = inject(ChartPalette);
  private readonly today = inject(REPORT_TODAY)();

  protected readonly granularities = GRANULARITY_OPTIONS;
  protected readonly labels = { status: statusLabel, category: categoryLabel, priority: priorityLabel };

  protected readonly urlState = toSignal(
    this.route.queryParamMap.pipe(map((params) => readReportUrl(params, this.today))),
    { requireSync: true },
  );
  protected readonly query = computed<ReportQuery>(() => {
    const state = this.urlState();
    return { ...state.period, granularity: effectiveGranularity(state) };
  });

  protected readonly reload = new Subject<void>();
  private readonly state = toSignal(
    merge(
      toObservable(this.query).pipe(distinctUntilChanged((a, b) => JSON.stringify(a) === JSON.stringify(b))),
      this.reload.pipe(map(() => this.query())),
    ).pipe(
      switchMap((query) =>
        this.api.summary(query).pipe(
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

  protected readonly view = computed(() => {
    const state = this.state();
    if (state.status !== 'ok') return null;
    const data = state.data;
    const palette = this.palette.palette();
    const granularity = data.period.granularity;
    const priorities = priorityRows(data);
    const summary = summaryTable(data);
    return {
      kpis: kpiItems(data),
      dynamics: {
        empty: data.total === 0 && data.timeline.every((point) => point.closed === 0),
        option: dynamicsOption(data.timeline, granularity, palette),
        label: dynamicsLabel(data.timeline, granularity),
        table: timelineTable(data),
      },
      sla: {
        empty: data.sla.evaluated === 0,
        option: slaOption(data.sla, palette),
        label: slaLabel(data.sla),
        percent: formatPercent(data.sla.compliancePercent),
        met: formatInt(data.sla.met),
        breached: formatInt(data.sla.breached),
        responseBreached: formatInt(data.sla.responseBreached),
        over: slaOverThreshold(data.sla),
        table: { columns: summary.columns, rows: summary.rows.filter((row) => SLA_ROWS.includes(row.key)) },
      },
      category: {
        empty: data.byCategory.length === 0,
        option: categoryOption(data.byCategory, palette),
        table: categoryTable(data),
      },
      status: {
        empty: data.total === 0,
        option: statusOption(data.byStatus, palette),
        legend: statusRows(data),
        table: statusTable(data),
      },
      priority: {
        empty: data.total === 0,
        option: priorityOption(priorities, palette),
        table: priorityTable(data),
      },
      assignees: assigneeTable(data),
    };
  });

  protected onPeriod(period: IsoPeriod): void {
    this.navigate({ ...this.urlState(), period });
  }

  protected onGranularity(granularity: ReportGranularity): void {
    this.navigate({ ...this.urlState(), granularity });
  }

  private navigate(state: ReportUrlState): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams: reportQueryParams(state) });
  }
}
