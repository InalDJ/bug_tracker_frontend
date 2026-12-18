import { convertToParamMap } from '@angular/router';
import { describe, expect, it } from 'vitest';

import { effectiveGranularity, readReportUrl, reportQueryParams } from './report-url';

const TODAY = new Date(2026, 5, 18);
const MONTH = { start: '2026-06-01', end: '2026-06-18' };

const read = (params: Record<string, string>) => readReportUrl(convertToParamMap(params), TODAY);

describe('report URL', () => {
  it('falls back to the current month', () => {
    expect(read({})).toEqual({ period: MONTH, granularity: null, compare: null });
    expect(read({ start: 'abc', end: '2026-06-10' }).period).toEqual(MONTH);
    expect(read({ start: '2026-06-10', end: '2026-06-01' }).period).toEqual(MONTH);
  });

  it('reads a valid state and ignores invalid parts', () => {
    const state = read({
      start: '2026-05-01',
      end: '2026-05-31',
      granularity: 'MONTH',
      compareStart: '2026-04-01',
      compareEnd: '2026-04-30',
    });

    expect(state.period).toEqual({ start: '2026-05-01', end: '2026-05-31' });
    expect(state.granularity).toBe('MONTH');
    expect(state.compare).toEqual({ start: '2026-04-01', end: '2026-04-30' });
    expect(read({ granularity: 'YEAR' }).granularity).toBeNull();
    expect(read({ compareStart: '2026-04-01' }).compare).toBeNull();
  });

  it('writes the granularity only when it differs from the default', () => {
    expect(reportQueryParams({ period: MONTH, granularity: 'DAY', compare: null })).toEqual({
      ...MONTH,
      granularity: null,
      compareStart: null,
      compareEnd: null,
    });
    expect(reportQueryParams({ period: MONTH, granularity: 'WEEK', compare: MONTH })).toEqual({
      ...MONTH,
      granularity: 'WEEK',
      compareStart: MONTH.start,
      compareEnd: MONTH.end,
    });
  });

  it('computes the effective granularity', () => {
    expect(effectiveGranularity(read({}))).toBe('DAY');
    expect(effectiveGranularity(read({ start: '2026-01-01', end: '2026-06-18' }))).toBe('WEEK');
    expect(effectiveGranularity(read({ granularity: 'MONTH' }))).toBe('MONTH');
  });
});
