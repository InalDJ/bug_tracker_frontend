import { HttpParams } from '@angular/common/http';

import { fromIsoDate, toIsoDate } from '@core/api/http-params';
import type { ReportGranularity, ReportSummaryDto, TicketPriority, TicketStatus } from '@core/api/models';
import { PRIORITY_META } from '@shared/format/labels';

import type { MockDb, MockTicket } from '../db';
import { validationFailed } from '../handlers/validation';
import { isActive } from './sla';

const DAY_MS = 86_400_000;
const MAX_PERIOD_DAYS = 731;
const GRANULARITIES: readonly ReportGranularity[] = ['DAY', 'WEEK', 'MONTH'];

export const parseIsoDate: (s: string | null) => Date | null = fromIsoDate;

export function periodDays(start: Date, end: Date): number {
  return Math.round((end.getTime() - start.getTime()) / DAY_MS) + 1;
}

export function defaultGranularity(days: number): ReportGranularity {
  return days <= 62 ? 'DAY' : 'WEEK';
}

export function bucketStart(d: Date, g: ReportGranularity): Date {
  const day = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  if (g === 'DAY') return day;
  if (g === 'WEEK')
    return new Date(day.getFullYear(), day.getMonth(), day.getDate() - ((day.getDay() + 6) % 7));
  return new Date(day.getFullYear(), day.getMonth(), 1);
}

function nextBucket(b: Date, g: ReportGranularity): Date {
  if (g === 'MONTH') return new Date(b.getFullYear(), b.getMonth() + 1, 1);
  return new Date(b.getFullYear(), b.getMonth(), b.getDate() + (g === 'WEEK' ? 7 : 1));
}

export function buckets(start: Date, end: Date, g: ReportGranularity): Date[] {
  const out: Date[] = [];
  for (let b = bucketStart(start, g); b.getTime() <= end.getTime(); b = nextBucket(b, g)) out.push(b);
  return out;
}

export function resolutionBreached(t: MockTicket, now: Date): boolean {
  if (t.resolutionBreachedAt !== null) return true;
  const due = new Date(t.resolutionDueAt);
  if (t.resolvedAt !== null) return new Date(t.resolvedAt) >= due;
  return isActive(t) && now >= due;
}

export function responseBreached(t: MockTicket, now: Date): boolean {
  if (t.responseBreachedAt !== null) return true;
  const due = new Date(t.responseDueAt);
  if (t.firstResponseAt !== null) return new Date(t.firstResponseAt) >= due;
  return isActive(t) && now >= due;
}

function round(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function mean(values: number[], digits: number): number | null {
  return values.length ? round(values.reduce((sum, v) => sum + v, 0) / values.length, digits) : null;
}

function minutesBetween(from: string, to: string): number {
  return (new Date(to).getTime() - new Date(from).getTime()) / 60_000;
}

function closedTickets(tickets: MockTicket[]): MockTicket[] {
  return tickets.filter((t) => t.status === 'CLOSED');
}

function avgResolution(tickets: MockTicket[]): number | null {
  return mean(
    closedTickets(tickets).flatMap((t) => (t.resolvedAt ? [minutesBetween(t.createdAt, t.resolvedAt)] : [])),
    1,
  );
}

function avgFirstResponse(tickets: MockTicket[]): number | null {
  return mean(
    tickets.flatMap((t) => (t.firstResponseAt ? [minutesBetween(t.createdAt, t.firstResponseAt)] : [])),
    1,
  );
}

function groupBy<K>(tickets: MockTicket[], key: (t: MockTicket) => K): Map<K, MockTicket[]> {
  const groups = new Map<K, MockTicket[]>();
  for (const t of tickets) {
    const k = key(t);
    const group = groups.get(k);
    if (group) {
      group.push(t);
    } else {
      groups.set(k, [t]);
    }
  }
  return groups;
}

function bySizeThenName(aSize: number, aName: string, bSize: number, bName: string): number {
  return bSize - aSize || aName.localeCompare(bName, 'ru');
}

export function buildSummary(
  db: MockDb,
  start: Date,
  end: Date,
  granularity: ReportGranularity,
  now: Date,
): ReportSummaryDto {
  const from = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  const to = new Date(end.getFullYear(), end.getMonth(), end.getDate() + 1);
  const inPeriod = (iso: string): boolean => {
    const date = new Date(iso);
    return date >= from && date < to;
  };
  const cohort = db.tickets.filter((t) => inPeriod(t.createdAt));
  const closed = closedTickets(cohort);
  const breaches = (tickets: MockTicket[]) => tickets.filter((t) => resolutionBreached(t, now)).length;

  const byStatus: Record<TicketStatus, number> = {
    NEW: 0,
    IN_PROGRESS: 0,
    AWAITING_REQUESTER: 0,
    RESOLVED: 0,
    CLOSED: 0,
    CANCELLED: 0,
  };
  for (const t of cohort) {
    byStatus[t.status]++;
  }

  const breached = breaches(closed);
  const met = closed.length - breached;
  const scores = cohort.flatMap((t) => (t.rating ? [t.rating.score] : []));

  const rootCategory = (categoryId: number | null) => {
    const category = db.categories.find((c) => c.id === categoryId);
    return category && db.categories.find((c) => c.id === (category.parentId ?? category.id));
  };
  const byCategory = [...groupBy(cohort, (t) => rootCategory(t.categoryId))]
    .map(([root, tickets]) => ({
      categoryId: root?.id ?? null,
      categoryName: root?.name ?? 'Без категории',
      total: tickets.length,
      closed: closedTickets(tickets).length,
      avgResolutionMinutes: avgResolution(tickets),
      slaBreaches: breaches(tickets),
      avgFirstResponseMinutes: avgFirstResponse(tickets),
    }))
    .sort((a, b) => bySizeThenName(a.total, a.categoryName, b.total, b.categoryName));

  const label = (priority: TicketPriority) => PRIORITY_META[priority].label;
  const byPriority = [...groupBy(cohort, (t) => t.priority)]
    .map(([priority, tickets]) => ({
      priority,
      total: tickets.length,
      closed: closedTickets(tickets).length,
      avgResolutionMinutes: avgResolution(tickets),
      slaBreaches: breaches(tickets),
    }))
    .sort((a, b) => bySizeThenName(a.total, label(a.priority), b.total, label(b.priority)));

  const assigned = cohort.filter((t) => t.assigneeId !== null);
  const byAssignee = [...groupBy(assigned, (t) => t.assigneeId as number)]
    .map(([userId, tickets]) => ({
      userId,
      fullName: db.users.find((u) => u.id === userId)?.fullName ?? '',
      assigned: tickets.length,
      closed: closedTickets(tickets).length,
      avgResolutionMinutes: avgResolution(tickets),
      slaBreaches: breaches(tickets),
    }))
    .sort((a, b) => bySizeThenName(a.assigned, a.fullName, b.assigned, b.fullName));

  const timeline = buckets(from, end, granularity).map((b) => ({
    bucketStart: toIsoDate(b),
    created: 0,
    closed: 0,
  }));
  const rows = new Map(timeline.map((row) => [row.bucketStart, row]));
  const rowFor = (iso: string) => rows.get(toIsoDate(bucketStart(new Date(iso), granularity)));
  for (const t of cohort) {
    const row = rowFor(t.createdAt);
    if (row) {
      row.created++;
    }
  }
  for (const t of db.tickets) {
    const row = t.closedAt && inPeriod(t.closedAt) ? rowFor(t.closedAt) : undefined;
    if (row) {
      row.closed++;
    }
  }

  return {
    period: { start: toIsoDate(start), end: toIsoDate(end), granularity },
    total: cohort.length,
    byStatus,
    closed: closed.length,
    avgResolutionMinutes: avgResolution(cohort),
    avgFirstResponseMinutes: avgFirstResponse(cohort),
    sla: {
      evaluated: closed.length,
      met,
      breached,
      compliancePercent: closed.length ? round((met * 100) / closed.length, 1) : null,
      responseBreached: cohort.filter((t) => responseBreached(t, now)).length,
    },
    rating: { avgRating: mean(scores, 2), ratedCount: scores.length },
    byCategory,
    byPriority,
    byAssignee,
    timeline,
  };
}

export function parseReportPeriod(
  query: HttpParams,
  startKey: string,
  endKey: string,
): { start: Date; end: Date } {
  const start = parseIsoDate(query.get(startKey));
  const end = parseIsoDate(query.get(endKey));
  if (!start || !end) {
    const message = 'Укажите дату в формате ГГГГ-ММ-ДД';
    throw validationFailed([
      ...(start ? [] : [{ field: startKey, message }]),
      ...(end ? [] : [{ field: endKey, message }]),
    ]);
  }
  if (start > end) {
    throw validationFailed([{ field: endKey, message: 'Дата окончания раньше даты начала' }]);
  }
  if (periodDays(start, end) > MAX_PERIOD_DAYS) {
    throw validationFailed([{ field: endKey, message: 'Период не больше 731 дня' }]);
  }
  return { start, end };
}

export function parseGranularity(query: HttpParams, days: number): ReportGranularity {
  const value = query.get('granularity');
  if (value === null) {
    return defaultGranularity(days);
  }
  const granularity = GRANULARITIES.find((g) => g === value);
  if (!granularity) {
    throw validationFailed([{ field: 'granularity', message: 'Недопустимый шаг' }]);
  }
  return granularity;
}
