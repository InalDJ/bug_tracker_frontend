import { describe, expect, it } from 'vitest';

import { defaultGranularity, isValidPeriod, matchPreset, presetPeriod, previousPeriod } from './period';

const TODAY = new Date(2026, 5, 18);

describe('period', () => {
  it('builds presets ending today', () => {
    expect(presetPeriod('d7', TODAY)).toEqual({ start: '2026-06-12', end: '2026-06-18' });
    expect(presetPeriod('d30', TODAY)).toEqual({ start: '2026-05-20', end: '2026-06-18' });
    expect(presetPeriod('d90', TODAY)).toEqual({ start: '2026-03-21', end: '2026-06-18' });
    expect(presetPeriod('month', TODAY)).toEqual({ start: '2026-06-01', end: '2026-06-18' });
    expect(presetPeriod('quarter', TODAY)).toEqual({ start: '2026-04-01', end: '2026-06-18' });
    expect(presetPeriod('year', TODAY)).toEqual({ start: '2026-01-01', end: '2026-06-18' });
  });

  it('handles edge dates', () => {
    expect(presetPeriod('year', new Date(2026, 0, 1))).toEqual({ start: '2026-01-01', end: '2026-01-01' });
    expect(presetPeriod('quarter', new Date(2026, 4, 15)).start).toBe('2026-04-01');
  });

  it('matches presets by dates', () => {
    expect(matchPreset({ start: '2026-05-20', end: '2026-06-18' }, TODAY)).toBe('d30');
    expect(matchPreset({ start: '2026-05-21', end: '2026-06-18' }, TODAY)).toBeNull();
  });

  it('builds the previous period of the same length', () => {
    expect(previousPeriod({ start: '2026-05-20', end: '2026-06-18' })).toEqual({
      start: '2026-04-20',
      end: '2026-05-19',
    });
  });

  it('validates periods', () => {
    expect(isValidPeriod({ start: '2024-01-01', end: '2025-12-31' })).toBe(true);
    expect(isValidPeriod({ start: '2024-01-01', end: '2026-01-01' })).toBe(false);
    expect(isValidPeriod({ start: '2026-06-02', end: '2026-06-01' })).toBe(false);
    expect(isValidPeriod({ start: '2026-02-30', end: '2026-06-01' })).toBe(false);
  });

  it('picks the default granularity', () => {
    expect(defaultGranularity({ start: '2026-01-01', end: '2026-03-03' })).toBe('DAY');
    expect(defaultGranularity({ start: '2026-01-01', end: '2026-03-04' })).toBe('WEEK');
  });
});
