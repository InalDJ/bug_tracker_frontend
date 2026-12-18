import { InjectionToken } from '@angular/core';

import { fromIsoDate, toIsoDate } from '@core/api/http-params';
import type { IsoDate, ReportGranularity } from '@core/api/models';

export interface IsoPeriod {
  start: IsoDate;
  end: IsoDate;
}

/** «Сегодня» для пресетов и значений URL по умолчанию; в тестах подменяется. */
export const REPORT_TODAY = new InjectionToken<() => Date>('REPORT_TODAY', {
  providedIn: 'root',
  factory: () => () => new Date(),
});

export const MAX_PERIOD_DAYS = 731;

export const parseIsoDate = fromIsoDate;

/** Число дней в периоде, включая обе границы. */
export function periodDays(start: Date, end: Date): number {
  return Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1;
}

export function isValidPeriod(p: IsoPeriod): boolean {
  const start = parseIsoDate(p.start);
  const end = parseIsoDate(p.end);
  if (!start || !end) return false;
  return start.getTime() <= end.getTime() && periodDays(start, end) <= MAX_PERIOD_DAYS;
}

export function defaultGranularity(p: IsoPeriod): ReportGranularity {
  const start = parseIsoDate(p.start);
  const end = parseIsoDate(p.end);
  return start && end && periodDays(start, end) > 62 ? 'WEEK' : 'DAY';
}

export type PresetId = 'd7' | 'd30' | 'd90' | 'month' | 'quarter' | 'year';

export const PRESETS: { id: PresetId; label: string }[] = [
  { id: 'd7', label: '7 дней' },
  { id: 'd30', label: '30 дней' },
  { id: 'd90', label: '90 дней' },
  { id: 'month', label: 'Текущий месяц' },
  { id: 'quarter', label: 'Текущий квартал' },
  { id: 'year', label: 'Текущий год' },
];

function daysBefore(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() - days);
}

function presetStart(id: PresetId, today: Date): Date {
  const year = today.getFullYear();
  const month = today.getMonth();
  switch (id) {
    case 'd7':
      return daysBefore(today, 6);
    case 'd30':
      return daysBefore(today, 29);
    case 'd90':
      return daysBefore(today, 89);
    case 'month':
      return new Date(year, month, 1);
    case 'quarter':
      return new Date(year, Math.floor(month / 3) * 3, 1);
    case 'year':
      return new Date(year, 0, 1);
  }
}

export function presetPeriod(id: PresetId, today: Date): IsoPeriod {
  return { start: toIsoDate(presetStart(id, today)), end: toIsoDate(today) };
}

export function matchPreset(p: IsoPeriod, today: Date): PresetId | null {
  const match = PRESETS.find(({ id }) => {
    const preset = presetPeriod(id, today);
    return preset.start === p.start && preset.end === p.end;
  });
  return match?.id ?? null;
}

/** Период той же длины, заканчивающийся накануне начала данного. */
export function previousPeriod(p: IsoPeriod): IsoPeriod {
  const start = parseIsoDate(p.start);
  const end = parseIsoDate(p.end);
  if (!start || !end) return p;
  const previousEnd = daysBefore(start, 1);
  return {
    start: toIsoDate(daysBefore(previousEnd, periodDays(start, end) - 1)),
    end: toIsoDate(previousEnd),
  };
}
