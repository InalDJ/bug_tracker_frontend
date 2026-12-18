import type { EChartsCoreOption } from 'echarts/core';

import type { ReportGranularity, ReportSummaryDto, TicketStatus } from '@core/api/models';
import { PRIORITY_META } from '@shared/format/labels';
import { formatBucket, formatInt } from '@shared/format/report-format';
import type { Palette } from '@shared/ui/chart/chart-palette';

import { PriorityRow, statusRows } from '../reports/common/report-view';

type Timeline = ReportSummaryDto['timeline'];
type Sla = ReportSummaryDto['sla'];
type ByStatus = ReportSummaryDto['byStatus'];
type ByCategory = ReportSummaryDto['byCategory'];

const STATUS_COLORS: Record<TicketStatus, keyof Omit<Palette, 'reducedMotion' | 'fontFamily'>> = {
  NEW: 'info',
  IN_PROGRESS: 'primary',
  AWAITING_REQUESTER: 'warning',
  RESOLVED: 'success',
  CLOSED: 'textMuted',
  CANCELLED: 'borderStrong',
};

export const statusLabel = 'По статусам: значения приведены в таблице';
export const categoryLabel = 'По категориям: значения приведены в таблице';
export const priorityLabel = 'По приоритетам: значения приведены в таблице';

function base(palette: Palette, trigger: 'axis' | 'item') {
  return {
    backgroundColor: 'transparent',
    textStyle: { fontFamily: palette.fontFamily, color: palette.textMuted, fontSize: 12 },
    animation: !palette.reducedMotion,
    aria: { enabled: true, label: { enabled: false }, decal: { show: true } },
    tooltip: {
      trigger,
      backgroundColor: palette.surface,
      borderColor: palette.border,
      textStyle: { color: palette.text },
      valueFormatter: (value: unknown) => formatInt(Number(value)),
    },
  };
}

const GRID = {
  left: 8,
  right: 16,
  top: 16,
  bottom: 8,
  outerBoundsMode: 'same',
  outerBoundsContain: 'axisLabel',
};

export function dynamicsOption(
  timeline: Timeline,
  granularity: ReportGranularity,
  palette: Palette,
): EChartsCoreOption {
  const line = (name: string, data: number[], color: string, type: 'solid' | 'dashed') => ({
    name,
    type: 'line',
    data,
    itemStyle: { color },
    lineStyle: { color, type },
  });
  return {
    ...base(palette, 'axis'),
    grid: GRID,
    xAxis: {
      type: 'category',
      data: timeline.map((point) => formatBucket(point.bucketStart, granularity)),
      axisLabel: { color: palette.textMuted },
      axisLine: { lineStyle: { color: palette.border } },
    },
    yAxis: {
      type: 'value',
      minInterval: 1,
      axisLabel: { color: palette.textMuted },
      splitLine: { lineStyle: { color: palette.border } },
    },
    series: [
      line(
        'Поступило',
        timeline.map((point) => point.created),
        palette.primary,
        'solid',
      ),
      line(
        'Закрыто',
        timeline.map((point) => point.closed),
        palette.textMuted,
        'dashed',
      ),
    ],
  };
}

interface Slice {
  name: string;
  value: number;
  itemStyle: { color: string };
}

function ring(data: Slice[], palette: Palette): EChartsCoreOption {
  return {
    ...base(palette, 'item'),
    series: [
      {
        type: 'pie',
        radius: ['60%', '80%'],
        itemStyle: { borderColor: palette.surface, borderWidth: 2 },
        label: { show: false },
        data,
      },
    ],
  };
}

/** Нарушения выше 5% от оцененных заявок выделяются цветом опасности. */
export function slaOverThreshold(sla: Sla): boolean {
  return sla.evaluated > 0 && sla.breached / sla.evaluated > 0.05;
}

export function slaOption(sla: Sla, palette: Palette): EChartsCoreOption {
  const breachedColor = slaOverThreshold(sla) ? palette.danger : palette.borderStrong;
  return ring(
    [
      { name: 'В срок', value: sla.met, itemStyle: { color: palette.textMuted } },
      { name: 'С нарушением', value: sla.breached, itemStyle: { color: breachedColor } },
    ],
    palette,
  );
}

export function statusOption(byStatus: ByStatus, palette: Palette): EChartsCoreOption {
  return ring(
    statusRows({ byStatus })
      .filter((row) => row.count > 0)
      .map((row) => ({
        name: row.label,
        value: row.count,
        itemStyle: { color: palette[STATUS_COLORS[row.status]] },
      })),
    palette,
  );
}

function horizontalBars(names: string[], values: number[], palette: Palette): EChartsCoreOption {
  return {
    ...base(palette, 'axis'),
    grid: GRID,
    xAxis: {
      type: 'value',
      minInterval: 1,
      axisLabel: { color: palette.textMuted },
      splitLine: { lineStyle: { color: palette.border } },
    },
    yAxis: {
      type: 'category',
      inverse: true,
      data: names,
      axisLabel: { color: palette.textMuted, width: 160, overflow: 'truncate' },
      axisLine: { lineStyle: { color: palette.border } },
    },
    series: [{ name: 'Всего заявок', type: 'bar', data: values, itemStyle: { color: palette.primary } }],
  };
}

export function categoryOption(byCategory: ByCategory, palette: Palette): EChartsCoreOption {
  return horizontalBars(
    byCategory.map((row) => row.categoryName),
    byCategory.map((row) => row.total),
    palette,
  );
}

export function priorityOption(rows: PriorityRow[], palette: Palette): EChartsCoreOption {
  return horizontalBars(
    rows.map((row) => PRIORITY_META[row.priority].label),
    rows.map((row) => row.total),
    palette,
  );
}

export function dynamicsLabel(timeline: Timeline, granularity: ReportGranularity): string {
  const created = timeline.reduce((sum, point) => sum + point.created, 0);
  const closed = timeline.reduce((sum, point) => sum + point.closed, 0);
  const text = `Динамика: поступило ${formatInt(created)}, закрыто ${formatInt(closed)}`;
  const max = Math.max(0, ...timeline.map((point) => point.created));
  const peak = max > 0 ? timeline.find((point) => point.created === max) : undefined;
  return peak
    ? `${text}; пик поступления ${formatBucket(peak.bucketStart, granularity)}, ${formatInt(max)}`
    : text;
}

export function slaLabel(sla: Sla): string {
  return `SLA: в срок ${formatInt(sla.met)}, с нарушением ${formatInt(sla.breached)}`;
}
