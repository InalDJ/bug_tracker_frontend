import type { ReportSummaryDto, TicketPriority, TicketStatus } from '@core/api/models';
import { PRIORITY_META, STATUS_META } from '@shared/format/labels';
import {
  DeltaKind,
  formatBucket,
  formatDelta,
  formatHours,
  formatInt,
  formatPercent,
  formatRating,
} from '@shared/format/report-format';
import type { KpiItem } from '@shared/ui/kpi-list/kpi-list';

export interface ReportColumn {
  id: string;
  label: string;
  numeric: boolean;
}

export interface ReportCell {
  text: string;
  sort: number | string | null;
}

export interface ReportRow {
  key: string;
  header: ReportCell;
  cells: ReportCell[];
}

/** Колонка 0 - заголовок строки. */
export interface ReportTableModel {
  columns: ReportColumn[];
  rows: ReportRow[];
}

export type PriorityRow = ReportSummaryDto['byPriority'][number];

export interface StatusRow {
  status: TicketStatus;
  label: string;
  count: number;
}

const PRIORITIES: TicketPriority[] = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'];
const STATUSES: TicketStatus[] = [
  'NEW',
  'IN_PROGRESS',
  'AWAITING_REQUESTER',
  'RESOLVED',
  'CLOSED',
  'CANCELLED',
];

const NO_CLOSED = 'Нет закрытых заявок за период';

const FORMATS: Record<DeltaKind, (value: number | null) => string> = {
  int: (value) => (value === null ? '-' : formatInt(value)),
  hours: formatHours,
  percent: formatPercent,
  rating: formatRating,
};

function kpi(label: string, value: string, raw: number | null, hint: string): KpiItem {
  return raw === null ? { label, value, hint } : { label, value };
}

export function kpiItems(s: ReportSummaryDto): KpiItem[] {
  const { sla, rating } = s;
  return [
    { label: 'Всего заявок за период', value: formatInt(s.total) },
    { label: 'Закрыто', value: formatInt(s.closed) },
    kpi('Среднее время закрытия, ч', formatHours(s.avgResolutionMinutes), s.avgResolutionMinutes, NO_CLOSED),
    kpi(
      sla.compliancePercent === null ? 'В срок SLA' : `В срок SLA, ${sla.met} из ${sla.evaluated}`,
      formatPercent(sla.compliancePercent),
      sla.compliancePercent,
      NO_CLOSED,
    ),
    kpi(
      'Среднее время первой реакции, ч',
      formatHours(s.avgFirstResponseMinutes),
      s.avgFirstResponseMinutes,
      'Нет ответов за период',
    ),
    kpi(
      rating.avgRating === null ? 'Средняя оценка' : `Средняя оценка из ${rating.ratedCount}`,
      formatRating(rating.avgRating),
      rating.avgRating,
      'Нет оценок за период',
    ),
  ];
}

export function priorityRows(s: ReportSummaryDto): PriorityRow[] {
  return PRIORITIES.map(
    (priority) =>
      s.byPriority.find((row) => row.priority === priority) ?? {
        priority,
        total: 0,
        closed: 0,
        avgResolutionMinutes: null,
        slaBreaches: 0,
      },
  );
}

export function statusRows(s: Pick<ReportSummaryDto, 'byStatus'>): StatusRow[] {
  return STATUSES.map((status) => ({ status, label: STATUS_META[status].label, count: s.byStatus[status] }));
}

interface Metric<T> {
  id: string;
  label: string;
  kind: DeltaKind;
  value: (row: T) => number | null;
}

function valueCell(value: number | null, kind: DeltaKind): ReportCell {
  return { text: FORMATS[kind](value), sort: value };
}

function deltaCell(current: number | null, comparison: number | null, kind: DeltaKind): ReportCell {
  return {
    text: formatDelta(current, comparison, kind),
    sort: current === null || comparison === null ? null : current - comparison,
  };
}

interface TableSpec<T> {
  headerLabel: string;
  key: (row: T) => string;
  header: (row: T) => ReportCell;
  metrics: Metric<T>[];
}

function buildTable<T>(spec: TableSpec<T>, current: T[], comparison: T[] | null): ReportTableModel {
  const columns: ReportColumn[] = [{ id: 'name', label: spec.headerLabel, numeric: false }];
  for (const { id, label } of spec.metrics) {
    columns.push({ id, label, numeric: true });
    if (comparison) {
      columns.push(
        { id: `${id}-cmp`, label: `${label} (сравнение)`, numeric: true },
        { id: `${id}-delta`, label: `${label}: разница`, numeric: true },
      );
    }
  }

  const byKey = (rows: T[]) => new Map(rows.map((row) => [spec.key(row), row]));
  const currentRows = byKey(current);
  const comparisonRows = byKey(comparison ?? []);
  const keys = new Set([...currentRows.keys(), ...comparisonRows.keys()]);

  const rows = Array.from(keys, (key): ReportRow => {
    const cur = currentRows.get(key);
    const cmp = comparisonRows.get(key);
    return {
      key,
      header: spec.header((cur ?? cmp) as T),
      cells: spec.metrics.flatMap((metric): ReportCell[] => {
        const currentValue = cur === undefined ? null : metric.value(cur);
        const first = cur === undefined ? { text: '-', sort: null } : valueCell(currentValue, metric.kind);
        if (!comparison) return [first];
        const comparisonValue = cmp === undefined ? null : metric.value(cmp);
        const second =
          cmp === undefined ? { text: '-', sort: null } : valueCell(comparisonValue, metric.kind);
        return [first, second, deltaCell(currentValue, comparisonValue, metric.kind)];
      }),
    };
  });
  return { columns, rows };
}

const SUMMARY_METRICS: Metric<ReportSummaryDto>[] = [
  { id: 'total', label: 'Всего заявок', kind: 'int', value: (s) => s.total },
  { id: 'closed', label: 'Закрыто', kind: 'int', value: (s) => s.closed },
  {
    id: 'resolution',
    label: 'Среднее время закрытия, ч',
    kind: 'hours',
    value: (s) => s.avgResolutionMinutes,
  },
  {
    id: 'response',
    label: 'Среднее время первой реакции, ч',
    kind: 'hours',
    value: (s) => s.avgFirstResponseMinutes,
  },
  { id: 'slaEvaluated', label: 'Оценено по SLA', kind: 'int', value: (s) => s.sla.evaluated },
  { id: 'slaMet', label: 'В срок', kind: 'int', value: (s) => s.sla.met },
  { id: 'slaBreached', label: 'С нарушением SLA', kind: 'int', value: (s) => s.sla.breached },
  { id: 'compliance', label: 'Соблюдение SLA, %', kind: 'percent', value: (s) => s.sla.compliancePercent },
  { id: 'responseBreached', label: 'Нарушена реакция', kind: 'int', value: (s) => s.sla.responseBreached },
  { id: 'rating', label: 'Средняя оценка', kind: 'rating', value: (s) => s.rating.avgRating },
  { id: 'rated', label: 'Оценок', kind: 'int', value: (s) => s.rating.ratedCount },
];

export function summaryTable(s: ReportSummaryDto, cmp: ReportSummaryDto | null = null): ReportTableModel {
  const labels = cmp ? ['Основной период', 'Период сравнения', 'Разница'] : ['Значение'];
  return {
    columns: [
      { id: 'name', label: 'Показатель', numeric: false },
      ...labels.map((label, index) => ({ id: `value-${index}`, label, numeric: true })),
    ],
    rows: SUMMARY_METRICS.map((metric) => {
      const current = metric.value(s);
      const cells = [valueCell(current, metric.kind)];
      if (cmp) {
        const comparison = metric.value(cmp);
        cells.push(valueCell(comparison, metric.kind), deltaCell(current, comparison, metric.kind));
      }
      return { key: metric.id, header: { text: metric.label, sort: metric.label }, cells };
    }),
  };
}

type CategoryRow = ReportSummaryDto['byCategory'][number];

export function categoryTable(s: ReportSummaryDto, cmp: ReportSummaryDto | null = null): ReportTableModel {
  return buildTable<CategoryRow>(
    {
      headerLabel: 'Категория',
      key: (row) => String(row.categoryId ?? 'none'),
      header: (row) => ({ text: row.categoryName, sort: row.categoryName }),
      metrics: [
        { id: 'total', label: 'Всего', kind: 'int', value: (row) => row.total },
        { id: 'closed', label: 'Закрыто', kind: 'int', value: (row) => row.closed },
        { id: 'resolution', label: 'Закрытие, ч', kind: 'hours', value: (row) => row.avgResolutionMinutes },
        { id: 'response', label: 'Реакция, ч', kind: 'hours', value: (row) => row.avgFirstResponseMinutes },
        { id: 'breaches', label: 'Нарушения SLA', kind: 'int', value: (row) => row.slaBreaches },
      ],
    },
    s.byCategory,
    cmp?.byCategory ?? null,
  );
}

export function statusTable(s: ReportSummaryDto, cmp: ReportSummaryDto | null = null): ReportTableModel {
  return buildTable<StatusRow>(
    {
      headerLabel: 'Статус',
      key: (row) => row.status,
      header: (row) => ({ text: row.label, sort: row.label }),
      metrics: [{ id: 'count', label: 'Количество', kind: 'int', value: (row) => row.count }],
    },
    statusRows(s),
    cmp ? statusRows(cmp) : null,
  );
}

export function priorityTable(s: ReportSummaryDto, cmp: ReportSummaryDto | null = null): ReportTableModel {
  return buildTable<PriorityRow>(
    {
      headerLabel: 'Приоритет',
      key: (row) => row.priority,
      header: (row) => ({
        text: PRIORITY_META[row.priority].label,
        sort: PRIORITIES.length - PRIORITIES.indexOf(row.priority),
      }),
      metrics: [
        { id: 'total', label: 'Всего', kind: 'int', value: (row) => row.total },
        { id: 'closed', label: 'Закрыто', kind: 'int', value: (row) => row.closed },
        { id: 'resolution', label: 'Закрытие, ч', kind: 'hours', value: (row) => row.avgResolutionMinutes },
        { id: 'breaches', label: 'Нарушения SLA', kind: 'int', value: (row) => row.slaBreaches },
      ],
    },
    priorityRows(s),
    cmp ? priorityRows(cmp) : null,
  );
}

type AssigneeRow = ReportSummaryDto['byAssignee'][number];

export function assigneeTable(s: ReportSummaryDto, cmp: ReportSummaryDto | null = null): ReportTableModel {
  return buildTable<AssigneeRow>(
    {
      headerLabel: 'Исполнитель',
      key: (row) => String(row.userId),
      header: (row) => ({ text: row.fullName, sort: row.fullName }),
      metrics: [
        { id: 'assigned', label: 'Назначено', kind: 'int', value: (row) => row.assigned },
        { id: 'closed', label: 'Закрыто', kind: 'int', value: (row) => row.closed },
        { id: 'resolution', label: 'Закрытие, ч', kind: 'hours', value: (row) => row.avgResolutionMinutes },
        { id: 'breaches', label: 'Нарушения SLA', kind: 'int', value: (row) => row.slaBreaches },
      ],
    },
    s.byAssignee,
    cmp?.byAssignee ?? null,
  );
}

type TimelineRow = ReportSummaryDto['timeline'][number];

export function timelineTable(s: ReportSummaryDto): ReportTableModel {
  return buildTable<TimelineRow>(
    {
      headerLabel: 'Период',
      key: (row) => row.bucketStart,
      header: (row) => ({
        text: formatBucket(row.bucketStart, s.period.granularity),
        sort: row.bucketStart,
      }),
      metrics: [
        { id: 'created', label: 'Поступило', kind: 'int', value: (row) => row.created },
        { id: 'closed', label: 'Закрыто', kind: 'int', value: (row) => row.closed },
      ],
    },
    s.timeline,
    null,
  );
}
