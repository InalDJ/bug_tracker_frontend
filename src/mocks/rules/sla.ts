import type { IsoDateTime, SlaBriefDto, SlaInfoDto, SlaState, TicketPriority } from '@core/api/models';

import type { MockDb, MockTicket } from '../db';
import type { MockUser } from '../seed/users';
import { toIsoDateTime } from '../time';
import { isStaff } from './ticket-access';
import { addWorkingMinutes } from './working-time';

export function effectiveMinutes(
  db: MockDb,
  categoryId: number | null,
  priority: TicketPriority,
): { response: number; resolution: number } {
  const category = db.categories.find((item) => item.id === categoryId);
  const parent = db.categories.find((item) => item.id === category?.parentId);
  const factor = db.settings.priorityFactors[priority];
  const effective = (base: number): number => Math.max(1, Math.round(base * factor));
  return {
    response: effective(
      category?.slaResponseMinutes ?? parent?.slaResponseMinutes ?? db.settings.slaDefaultResponseMinutes,
    ),
    resolution: effective(
      category?.slaResolutionMinutes ??
        parent?.slaResolutionMinutes ??
        db.settings.slaDefaultResolutionMinutes,
    ),
  };
}

export function slaDeadlines(
  db: MockDb,
  createdAt: Date,
  categoryId: number | null,
  priority: TicketPriority,
): Pick<MockTicket, 'responseDueAt' | 'responseWarningAt' | 'resolutionDueAt' | 'resolutionWarningAt'> {
  const { response, resolution } = effectiveMinutes(db, categoryId, priority);
  const after = (minutes: number): IsoDateTime =>
    toIsoDateTime(addWorkingMinutes(createdAt, minutes, db.schedule, db.exceptions));
  const warning = (minutes: number): IsoDateTime =>
    after(Math.ceil((minutes * db.settings.slaWarningThresholdPercent) / 100));
  return {
    responseDueAt: after(response),
    responseWarningAt: warning(response),
    resolutionDueAt: after(resolution),
    resolutionWarningAt: warning(resolution),
  };
}

export function isActive(t: MockTicket): boolean {
  return t.status === 'NEW' || t.status === 'IN_PROGRESS' || t.status === 'AWAITING_REQUESTER';
}

function reached(moment: IsoDateTime, now: Date): boolean {
  return now.getTime() >= Date.parse(moment);
}

/** Отметки нарушения вычисляются при чтении: планировщика в моке нет. */
export function breachMarks(
  t: MockTicket,
  now: Date,
): Pick<MockTicket, 'responseBreachedAt' | 'resolutionBreachedAt'> {
  const active = isActive(t);
  return {
    responseBreachedAt:
      t.responseBreachedAt ??
      (active && !t.firstResponseAt && reached(t.responseDueAt, now) ? t.responseDueAt : null),
    resolutionBreachedAt:
      t.resolutionBreachedAt ?? (active && reached(t.resolutionDueAt, now) ? t.resolutionDueAt : null),
  };
}

export function slaState(t: MockTicket, now: Date): SlaState {
  if (t.status === 'CANCELLED') {
    return 'NOT_APPLICABLE';
  }
  const marks = breachMarks(t, now);
  if (marks.responseBreachedAt || marks.resolutionBreachedAt) {
    return 'BREACHED';
  }
  if (t.status === 'RESOLVED' || t.status === 'CLOSED') {
    return 'MET';
  }
  return (!t.firstResponseAt && reached(t.responseWarningAt, now)) || reached(t.resolutionWarningAt, now)
    ? 'WARNING'
    : 'OK';
}

export function slaBrief(t: MockTicket, now: Date): SlaBriefDto {
  const activeTarget = isActive(t) ? (t.firstResponseAt ? 'RESOLUTION' : 'RESPONSE') : null;
  return {
    state: slaState(t, now),
    activeTarget,
    activeDueAt:
      activeTarget === null ? null : activeTarget === 'RESPONSE' ? t.responseDueAt : t.resolutionDueAt,
  } satisfies SlaBriefDto;
}

export function slaInfo(t: MockTicket, now: Date): SlaInfoDto {
  return {
    ...slaBrief(t, now),
    responseDueAt: t.responseDueAt,
    resolutionDueAt: t.resolutionDueAt,
    firstResponseAt: t.firstResponseAt,
    ...breachMarks(t, now),
  } satisfies SlaInfoDto;
}

export function recordFirstResponse(t: MockTicket, user: MockUser, now: Date): void {
  if (!isStaff(user) || t.firstResponseAt) {
    return;
  }
  t.firstResponseAt = toIsoDateTime(now);
  if (now.getTime() > Date.parse(t.responseDueAt)) {
    t.responseBreachedAt = t.responseDueAt;
  }
}
