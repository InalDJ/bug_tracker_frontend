import type { IsoDateTime, TicketEventType } from '@core/api/models';

import { MockDb, MockTicket, nextId } from '../db';
import { toIsoDateTime } from '../time';

function addEvent(
  db: MockDb,
  t: MockTicket,
  type: TicketEventType,
  newValue: string,
  createdAt: IsoDateTime,
): void {
  db.events.push({
    id: nextId(db.events),
    ticketId: t.id,
    type,
    actorId: null,
    oldValue: null,
    newValue,
    createdAt,
  });
}

/** Автоназначение по plan_backend 9. */
export function route(db: MockDb, t: MockTicket, now: Date, eventAt: IsoDateTime = t.createdAt): void {
  if (t.categoryId === null) {
    addEvent(db, t, 'ROUTING_FAILED', 'Не указана категория', eventAt);
    return;
  }
  const groupsOf = (categoryId: number) =>
    db.groups.filter((group) => group.categoryIds.includes(categoryId));
  let groups = groupsOf(t.categoryId);
  const parentId = db.categories.find((category) => category.id === t.categoryId)?.parentId ?? null;
  if (!groups.length && parentId !== null) {
    groups = groupsOf(parentId);
  }
  const load = (userId: number) =>
    db.tickets.filter(
      (item) => item.assigneeId === userId && (item.status === 'NEW' || item.status === 'IN_PROGRESS'),
    ).length;
  const [candidate] = db.users
    .filter(
      (user) =>
        user.active && user.role === 'EXECUTOR' && groups.some((group) => user.groupIds.includes(group.id)),
    )
    .map((user) => ({ user, load: load(user.id) }))
    .filter((item) => item.load < db.settings.maxAssignmentsPerExecutor)
    .sort(
      (a, b) =>
        a.load - b.load ||
        (a.user.lastAssignedAt ?? '').localeCompare(b.user.lastAssignedAt ?? '') ||
        a.user.id - b.user.id,
    );
  const group = groups
    .filter((item) => candidate?.user.groupIds.includes(item.id))
    .sort((a, b) => a.id - b.id)[0];
  if (!candidate || !group) {
    addEvent(db, t, 'ROUTING_FAILED', 'Нет доступных исполнителей', eventAt);
    return;
  }
  t.assigneeId = candidate.user.id;
  t.groupId = group.id;
  candidate.user.lastAssignedAt = toIsoDateTime(now);
  addEvent(db, t, 'AUTO_ASSIGNED', `${candidate.user.fullName} (${group.name})`, eventAt);
}
