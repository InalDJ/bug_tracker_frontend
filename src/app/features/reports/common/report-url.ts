import type { ParamMap, Params } from '@angular/router';

import type { ReportGranularity } from '@core/api/models';
import { IsoPeriod, defaultGranularity, isValidPeriod, presetPeriod } from '@shared/ui/period-picker/period';

export interface ReportUrlState {
  period: IsoPeriod;
  granularity: ReportGranularity | null;
  compare: IsoPeriod | null;
}

export const GRANULARITY_OPTIONS: { id: ReportGranularity; label: string }[] = [
  { id: 'DAY', label: 'День' },
  { id: 'WEEK', label: 'Неделя' },
  { id: 'MONTH', label: 'Месяц' },
];

function readPeriod(start: string | null, end: string | null): IsoPeriod | null {
  if (!start || !end) return null;
  const period = { start, end };
  return isValidPeriod(period) ? period : null;
}

export function readReportUrl(params: ParamMap, today: Date): ReportUrlState {
  const raw = params.get('granularity');
  return {
    period: readPeriod(params.get('start'), params.get('end')) ?? presetPeriod('month', today),
    granularity: GRANULARITY_OPTIONS.find((option) => option.id === raw)?.id ?? null,
    compare: readPeriod(params.get('compareStart'), params.get('compareEnd')),
  };
}

export function reportQueryParams(state: ReportUrlState): Params {
  const { period, granularity, compare } = state;
  return {
    start: period.start,
    end: period.end,
    granularity: granularity !== null && granularity !== defaultGranularity(period) ? granularity : null,
    compareStart: compare?.start ?? null,
    compareEnd: compare?.end ?? null,
  };
}

export function effectiveGranularity(state: ReportUrlState): ReportGranularity {
  return state.granularity ?? defaultGranularity(state.period);
}
