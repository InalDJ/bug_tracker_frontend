import { HttpParams } from '@angular/common/http';

import { toIsoDate } from '@core/api/http-params';

import { MockDb, mockStore } from '../db';
import { MockProblem, buildProblem } from '../problem';
import { buildDemoData } from '../seed/demo-tickets';
import {
  bucketStart,
  buildSummary,
  parseGranularity,
  parseIsoDate,
  parseReportPeriod,
  resolutionBreached,
  responseBreached,
} from './report-summary';

const NOW = new Date(2026, 5, 10, 15, 0);
const START = new Date(2026, 4, 11);
const END = new Date(2026, 5, 10);

function sum<T>(items: T[], value: (item: T) => number): number {
  return items.reduce((total, item) => total + value(item), 0);
}

function problemOf(action: () => unknown) {
  try {
    action();
  } catch (error) {
    if (error instanceof MockProblem) {
      return buildProblem(error, '/api/reports/summary');
    }
    throw error;
  }
  throw new Error('Expected a problem');
}

function period(params: Record<string, string>) {
  return parseReportPeriod(new HttpParams({ fromObject: params }), 'start', 'end');
}

describe('report summary', () => {
  let db: MockDb;

  beforeEach(() => {
    mockStore.reset(false);
    db = mockStore.db();
  });

  describe('on an empty base', () => {
    it('returns zeros, nulls and empty groups', () => {
      const summary = buildSummary(db, START, END, 'DAY', NOW);

      expect(summary).toMatchObject({
        period: { start: '2026-05-11', end: '2026-06-10', granularity: 'DAY' },
        total: 0,
        closed: 0,
        byStatus: { NEW: 0, IN_PROGRESS: 0, AWAITING_REQUESTER: 0, RESOLVED: 0, CLOSED: 0, CANCELLED: 0 },
        avgResolutionMinutes: null,
        avgFirstResponseMinutes: null,
        sla: { evaluated: 0, met: 0, breached: 0, compliancePercent: null, responseBreached: 0 },
        rating: { avgRating: null, ratedCount: 0 },
        byCategory: [],
        byPriority: [],
        byAssignee: [],
      });
      expect(summary.timeline).toHaveLength(31);
      expect(summary.timeline.every((row) => row.created === 0 && row.closed === 0)).toBe(true);
    });
  });

  describe('on the demo data', () => {
    beforeEach(() => {
      buildDemoData(db, NOW);
    });

    it('computes the totals', () => {
      const summary = buildSummary(db, START, END, 'DAY', NOW);

      expect(summary).toMatchObject({
        total: 30,
        closed: 5,
        byStatus: { NEW: 6, IN_PROGRESS: 9, AWAITING_REQUESTER: 4, RESOLVED: 4, CLOSED: 5, CANCELLED: 2 },
        avgResolutionMinutes: 90,
        avgFirstResponseMinutes: 30,
        // Нарушена реакция: NEW, созданные в 09:00 (категория 2, 240 мин -> срок 13:00)
        // и в 11:00 (категория 9 -> 1, 120 мин -> срок 13:00); у остальных срок после 15:00.
        sla: { evaluated: 5, met: 4, breached: 1, compliancePercent: 80, responseBreached: 2 },
        rating: { avgRating: 4.5, ratedCount: 2 },
      });
    });

    it('groups by category, priority and assignee', () => {
      const summary = buildSummary(db, START, END, 'DAY', NOW);
      const breaches = db.tickets.filter((t) => resolutionBreached(t, NOW)).length;
      const totals = summary.byCategory.map((row) => row.total);

      expect(sum(summary.byCategory, (row) => row.total)).toBe(30);
      expect(summary.byCategory.find((row) => row.categoryId === null)).toMatchObject({
        categoryName: 'Без категории',
        total: 2,
      });
      expect(totals).toEqual([...totals].sort((a, b) => b - a));
      expect(sum(summary.byCategory, (row) => row.slaBreaches)).toBe(breaches);
      expect(sum(summary.byPriority, (row) => row.slaBreaches)).toBe(breaches);
    });

    it('compares the time a target was reached with its deadline', () => {
      const ticket = {
        ...db.tickets[0]!,
        resolutionDueAt: '2026-06-02T12:00:00',
        resolutionBreachedAt: null,
        responseDueAt: '2026-06-02T10:00:00',
        responseBreachedAt: null,
      };
      const resolved = (resolvedAt: string) => ({ ...ticket, status: 'RESOLVED' as const, resolvedAt });

      expect(resolutionBreached(resolved('2026-06-02T13:00:00'), NOW)).toBe(true);
      expect(resolutionBreached(resolved('2026-06-02T11:00:00'), NOW)).toBe(false);
      expect(resolutionBreached({ ...ticket, status: 'IN_PROGRESS', resolvedAt: null }, NOW)).toBe(true);
      expect(responseBreached({ ...ticket, firstResponseAt: '2026-06-02T11:00:00' }, NOW)).toBe(true);
    });

    it('builds the timeline for every granularity', () => {
      const day = buildSummary(db, START, END, 'DAY', NOW).timeline;
      const week = buildSummary(db, START, END, 'WEEK', NOW).timeline;
      const month = buildSummary(db, START, END, 'MONTH', NOW).timeline;

      expect(day).toHaveLength(31);
      expect(sum(day, (row) => row.created)).toBe(30);
      expect(week).toHaveLength(5);
      expect(week[0]?.bucketStart).toBe('2026-05-11');
      expect(month.map((row) => row.bucketStart)).toEqual(['2026-05-01', '2026-06-01']);
    });
  });

  it('starts the week of a Sunday on the previous Monday', () => {
    expect(toIsoDate(bucketStart(new Date(2026, 5, 14, 12, 0), 'WEEK'))).toBe('2026-06-08');
  });

  it('rejects a date that does not exist', () => {
    expect(parseIsoDate('2026-02-30')).toBeNull();
  });

  it.each<[string, Record<string, string>, string]>([
    ['a missing start', { end: '2026-06-10' }, 'start'],
    ['a malformed end', { start: '2026-06-01', end: '10.06.2026' }, 'end'],
    ['start after end', { start: '2026-06-11', end: '2026-06-10' }, 'end'],
    ['732 days', { start: '2024-01-01', end: '2026-01-01' }, 'end'],
  ])('rejects %s', (_name, params, field) => {
    const problem = problemOf(() => period(params));

    expect(problem.code).toBe('VALIDATION_FAILED');
    expect(problem.errors?.[0]?.field).toBe(field);
  });

  it('accepts 731 days', () => {
    expect(() => period({ start: '2024-01-01', end: '2025-12-31' })).not.toThrow();
  });

  it('validates the granularity', () => {
    const query = new HttpParams({ fromObject: { granularity: 'YEAR' } });

    expect(parseGranularity(new HttpParams(), 62)).toBe('DAY');
    expect(parseGranularity(new HttpParams(), 63)).toBe('WEEK');
    expect(problemOf(() => parseGranularity(query, 30)).errors?.[0]?.field).toBe('granularity');
  });
});
