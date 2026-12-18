import type { NotificationType } from '@core/api/models';

import { MockDb, MockTicket, nextId } from '../db';
import { renderNotification } from '../rules/notify';
import { isActive, slaState } from '../rules/sla';
import { toIsoDateTime } from '../time';
import type { MockUser } from './users';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

interface Draft {
  user: MockUser;
  type: NotificationType;
  ticket: MockTicket | null;
  at: number;
  extra: Record<string, string>;
  unread: boolean;
}

function draft(
  user: MockUser,
  type: NotificationType,
  ticket: MockTicket | null,
  at: number,
  extra: Record<string, string> = {},
): Draft {
  return { user, type, ticket, at, extra, unread: false };
}

function markNewest(drafts: Draft[], count: number): void {
  for (const item of [...drafts].sort((a, b) => b.at - a.at).slice(0, count)) {
    item.unread = true;
  }
}

function operatorDrafts(db: MockDb, user: MockUser, now: Date): Draft[] {
  const created = db.tickets.map((t) => draft(user, 'TICKET_CREATED_OPERATOR', t, Date.parse(t.createdAt)));
  markNewest(created, 3);
  const ticketsList = db.tickets
    .filter(isActive)
    .flatMap((t) => {
      const state = slaState(t, now);
      return state === 'WARNING' || state === 'BREACHED'
        ? [`- ${t.number} «${t.title}»: ${state === 'WARNING' ? 'под угрозой' : 'нарушен'}`]
        : [];
    })
    .slice(0, 5)
    .join('\n');
  const digest = draft(user, 'SLA_DIGEST_OPERATOR', null, now.getTime() - 30 * MINUTE, { ticketsList });
  digest.unread = true;
  return [...created, digest];
}

function executorDrafts(db: MockDb, user: MockUser, now: Date): Draft[] {
  const own = db.tickets.filter((t) => t.assigneeId === user.id);
  const assigned = own.map((t) =>
    draft(user, 'TICKET_ASSIGNED_EXECUTOR', t, Date.parse(t.createdAt) + 5 * MINUTE),
  );
  markNewest(assigned, 1);
  const sla = own.filter(isActive).flatMap((t) => {
    const state = slaState(t, now);
    if (state !== 'WARNING' && state !== 'BREACHED') {
      return [];
    }
    const type = state === 'WARNING' ? 'SLA_WARNING' : 'SLA_BREACHED';
    return [draft(user, type, t, now.getTime() - HOUR)];
  });
  markNewest(sla, sla.length);
  return [...assigned, ...sla];
}

function adminDrafts(db: MockDb, user: MockUser, now: Date): Draft[] {
  const breached = db.tickets
    .filter((t) => isActive(t) && slaState(t, now) === 'BREACHED')
    .map((t) => draft(user, 'SLA_BREACHED', t, now.getTime() - HOUR));
  markNewest(breached, 2);
  return breached;
}

function requesterDrafts(db: MockDb, user: MockUser): Draft[] {
  const own = db.tickets
    .filter((t) => t.requesterId === user.id && t.status !== 'NEW')
    .map((t) => {
      const type: NotificationType =
        t.status === 'RESOLVED'
          ? 'TICKET_RESOLVED_REQUESTER'
          : t.status === 'CLOSED'
            ? 'TICKET_CLOSED_REQUESTER'
            : 'TICKET_STATUS_CHANGED_REQUESTER';
      return draft(user, type, t, Date.parse(t.updatedAt));
    });
  markNewest(own, 2);
  return own;
}

function draftsFor(db: MockDb, user: MockUser, now: Date): Draft[] {
  if (!user.active || user.mustChangePassword) {
    return [];
  }
  switch (user.role) {
    case 'OPERATOR':
      return operatorDrafts(db, user, now);
    case 'EXECUTOR':
      return executorDrafts(db, user, now);
    case 'ADMIN':
      return adminDrafts(db, user, now);
    case 'REQUESTER':
      return requesterDrafts(db, user);
    case 'ANALYST':
      return [];
  }
}

/** Демонстрационные уведомления (без писем и текстов комментариев); вызывается после buildDemoData. */
export function seedDemoNotifications(db: MockDb, now: Date): void {
  const drafts = db.users
    .flatMap((user) => draftsFor(db, user, now))
    .map((item) => ({ ...item, at: Math.min(item.at, now.getTime()) }))
    .sort((a, b) => a.at - b.at);
  for (const item of drafts) {
    const text = renderNotification(db, item.type, item.ticket, item.user, item.extra);
    if (!text) {
      continue;
    }
    db.notifications.push({
      id: nextId(db.notifications),
      userId: item.user.id,
      type: item.type,
      ...text,
      ticketId: item.ticket?.id ?? null,
      ticketNumber: item.ticket?.number ?? null,
      createdAt: toIsoDateTime(new Date(item.at)),
      readAt: item.unread ? null : toIsoDateTime(new Date(Math.min(item.at + 10 * MINUTE, now.getTime()))),
    });
  }
}
