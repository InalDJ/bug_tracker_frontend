import { format } from 'date-fns';
import { ru } from 'date-fns/locale';

import { fromIsoDate } from '@core/api/http-params';
import type { IsoDate, ReportGranularity } from '@core/api/models';

const ONE_DECIMAL = new Intl.NumberFormat('ru-RU', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
const MINUS = '−';

export type DeltaKind = 'int' | 'hours' | 'percent' | 'rating';

export function formatInt(n: number): string {
  return n.toLocaleString('ru-RU', { maximumFractionDigits: 0 });
}

export function formatHours(minutes: number | null): string {
  return minutes === null ? '-' : ONE_DECIMAL.format(minutes / 60);
}

export function formatPercent(value: number | null): string {
  return value === null ? '-' : `${ONE_DECIMAL.format(value)}%`;
}

export function formatRating(value: number | null): string {
  return value === null ? '-' : ONE_DECIMAL.format(value);
}

/** Разница «текущее минус сравнение»; часы считаются из минут. */
export function formatDelta(current: number | null, comparison: number | null, kind: DeltaKind): string {
  if (current === null || comparison === null) return '-';
  const diff = kind === 'hours' ? (current - comparison) / 60 : current - comparison;
  const fmt = kind === 'int' ? formatInt : (n: number) => ONE_DECIMAL.format(n);
  const magnitude = fmt(Math.abs(diff));
  const sign = magnitude === fmt(0) ? '' : diff > 0 ? '+' : MINUS;
  return `${sign}${magnitude}${kind === 'percent' ? ' п. п.' : ''}`;
}

export function formatBucket(iso: IsoDate, granularity: ReportGranularity): string {
  const date = fromIsoDate(iso);
  if (!date) return iso;
  if (granularity === 'MONTH') return format(date, 'LLL yyyy', { locale: ru });
  const day = format(date, 'dd.MM');
  return granularity === 'WEEK' ? `нед. ${day}` : day;
}

export function formatDate(iso: IsoDate): string {
  const date = fromIsoDate(iso);
  return date ? format(date, 'dd.MM.yyyy') : iso;
}
