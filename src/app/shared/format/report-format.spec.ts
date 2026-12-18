import { describe, expect, it } from 'vitest';

import {
  formatBucket,
  formatDate,
  formatDelta,
  formatHours,
  formatInt,
  formatPercent,
  formatRating,
} from './report-format';

describe('report format', () => {
  it('formats numbers', () => {
    expect(formatInt(30)).toBe('30');
    expect(formatInt(1234567)).toMatch(/^1\s234\s567$/);
    expect(formatHours(90)).toBe('1,5');
    expect(formatHours(null)).toBe('-');
    expect(formatPercent(80)).toBe('80,0%');
    expect(formatPercent(null)).toBe('-');
    expect(formatRating(4.5)).toBe('4,5');
    expect(formatRating(null)).toBe('-');
  });

  it('formats deltas with a sign', () => {
    expect(formatDelta(5, 2, 'int')).toBe('+3');
    expect(formatDelta(2, 4, 'int')).toBe('−2');
    expect(formatDelta(4, 4, 'int')).toBe('0');
    expect(formatDelta(90, 30, 'hours')).toBe('+1,0');
    expect(formatDelta(31, 30, 'hours')).toBe('0,0');
    expect(formatDelta(80, 90.5, 'percent')).toBe('−10,5 п. п.');
    expect(formatDelta(4.5, 4, 'rating')).toBe('+0,5');
    expect(formatDelta(null, 4, 'int')).toBe('-');
    expect(formatDelta(4, null, 'rating')).toBe('-');
  });

  it('formats buckets and dates', () => {
    expect(formatBucket('2026-06-01', 'DAY')).toBe('01.06');
    expect(formatBucket('2026-06-01', 'WEEK')).toBe('нед. 01.06');
    expect(formatBucket('2026-06-01', 'MONTH')).toMatch(/^июн.* 2026$/);
    expect(formatDate('2026-06-01')).toBe('01.06.2026');
  });
});
