import type { ReportSummaryDto } from '@core/api/models';

/** Данные для спеков отчетов и аналитики. */
export function summaryFixture(patch: Partial<ReportSummaryDto> = {}): ReportSummaryDto {
  return {
    period: { start: '2026-06-01', end: '2026-06-02', granularity: 'DAY' },
    total: 30,
    byStatus: { NEW: 6, IN_PROGRESS: 9, AWAITING_REQUESTER: 4, RESOLVED: 4, CLOSED: 5, CANCELLED: 2 },
    closed: 5,
    avgResolutionMinutes: 90,
    avgFirstResponseMinutes: 30,
    sla: { evaluated: 5, met: 4, breached: 1, compliancePercent: 80, responseBreached: 2 },
    rating: { avgRating: 4.5, ratedCount: 2 },
    byCategory: [
      {
        categoryId: 1,
        categoryName: 'Сеть',
        total: 30,
        closed: 5,
        avgResolutionMinutes: 90,
        slaBreaches: 1,
        avgFirstResponseMinutes: 30,
      },
    ],
    byPriority: [{ priority: 'LOW', total: 30, closed: 5, avgResolutionMinutes: 90, slaBreaches: 1 }],
    byAssignee: [
      {
        userId: 3,
        fullName: 'Петров Петр',
        assigned: 12,
        closed: 5,
        avgResolutionMinutes: 90,
        slaBreaches: 1,
      },
    ],
    timeline: [
      { bucketStart: '2026-06-01', created: 30, closed: 0 },
      { bucketStart: '2026-06-02', created: 0, closed: 5 },
    ],
    ...patch,
  };
}

export function emptySummaryFixture(): ReportSummaryDto {
  return summaryFixture({
    total: 0,
    byStatus: { NEW: 0, IN_PROGRESS: 0, AWAITING_REQUESTER: 0, RESOLVED: 0, CLOSED: 0, CANCELLED: 0 },
    closed: 0,
    avgResolutionMinutes: null,
    avgFirstResponseMinutes: null,
    sla: { evaluated: 0, met: 0, breached: 0, compliancePercent: null, responseBreached: 0 },
    rating: { avgRating: null, ratedCount: 0 },
    byCategory: [],
    byPriority: [],
    byAssignee: [],
    timeline: [{ bucketStart: '2026-06-01', created: 0, closed: 0 }],
  });
}
