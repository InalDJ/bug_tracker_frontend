import type { TicketStatus } from '@core/api/models';

import { MockDb, MockTicket, nextId } from '../db';
import { malformed, validationFailed } from '../handlers/validation';
import { MockProblem } from '../problem';
import type { MockUser } from '../seed/users';
import { toIsoDateTime } from '../time';
import { autoCloseAt } from './auto-close';
import { recordFirstResponse } from './sla';
import { allowedTransitionsFor } from './ticket-access';

const MATRIX: Record<TicketStatus, TicketStatus[]> = {
  NEW: ['IN_PROGRESS', 'CANCELLED'],
  IN_PROGRESS: ['AWAITING_REQUESTER', 'RESOLVED', 'CANCELLED'],
  AWAITING_REQUESTER: ['IN_PROGRESS'],
  RESOLVED: ['CLOSED', 'IN_PROGRESS'],
  CLOSED: [],
  CANCELLED: [],
};

/** `version` в запросе необязательна; если она есть, то должна совпадать. */
export function checkVersion(t: MockTicket, version: unknown): void {
  if (version === undefined) {
    return;
  }
  if (!Number.isInteger(version)) {
    throw malformed('version');
  }
  if (version !== t.version) {
    throw new MockProblem(
      409,
      'VERSION_CONFLICT',
      'Заявка изменена другим пользователем. Обновите страницу.',
    );
  }
}

/** Смена статуса по plan_backend 8. */
export function changeStatus(
  db: MockDb,
  t: MockTicket,
  user: MockUser,
  req: { status: TicketStatus; comment?: string; resolution?: string },
  now: Date,
): void {
  const from = t.status;
  const target = req.status;
  if (!MATRIX[from].includes(target)) {
    throw new MockProblem(422, 'INVALID_STATUS_TRANSITION', 'Недопустимый переход статуса.');
  }
  if (!allowedTransitionsFor(user, t).includes(target)) {
    throw new MockProblem(403, 'FORBIDDEN', 'Недостаточно прав.');
  }
  for (const field of ['comment', 'resolution'] as const) {
    if ((req[field]?.length ?? 0) > 4000) {
      throw validationFailed([{ field, message: 'Не более 4000 символов' }]);
    }
  }
  const comment = req.comment?.trim() ? req.comment : null;
  const resolution = req.resolution?.trim() ? req.resolution : null;
  if (target === 'RESOLVED' && resolution === null) {
    throw new MockProblem(422, 'RESOLUTION_REQUIRED', 'Укажите решение.');
  }
  const commentRequired =
    target === 'AWAITING_REQUESTER' ||
    (target === 'CANCELLED' && !(user.role === 'REQUESTER' && t.requesterId === user.id)) ||
    (from === 'RESOLVED' && target === 'IN_PROGRESS');
  if (commentRequired && comment === null) {
    throw new MockProblem(422, 'COMMENT_REQUIRED', 'Укажите комментарий.');
  }

  const at = toIsoDateTime(now);
  let commentId: number | null = null;
  if (comment !== null) {
    commentId = nextId(db.comments);
    db.comments.push({
      id: commentId,
      ticketId: t.id,
      authorId: user.id,
      body: comment,
      internal: false,
      createdAt: at,
    });
  }
  db.history.push({
    id: nextId(db.history),
    ticketId: t.id,
    fromStatus: from,
    toStatus: target,
    changedById: user.id,
    changedAt: at,
    commentId,
  });

  if (
    from === 'NEW' &&
    target === 'IN_PROGRESS' &&
    t.assigneeId === null &&
    (user.role === 'OPERATOR' || user.role === 'EXECUTOR')
  ) {
    t.assigneeId = user.id;
    user.lastAssignedAt = at;
    db.events.push({
      id: nextId(db.events),
      ticketId: t.id,
      type: 'ASSIGNEE_CHANGED',
      actorId: user.id,
      oldValue: null,
      newValue: user.fullName,
      createdAt: at,
    });
  }
  if (target === 'RESOLVED') {
    t.resolution = resolution;
    t.resolvedAt = at;
    t.autoCloseAt = toIsoDateTime(
      autoCloseAt(now, db.settings.autoCloseWorkingDays, db.schedule, db.exceptions),
    );
    if (now.getTime() > Date.parse(t.resolutionDueAt)) {
      t.resolutionBreachedAt ??= t.resolutionDueAt;
    }
  }
  if (from === 'RESOLVED' && target === 'CLOSED') {
    t.closedAt = at;
    t.autoCloseAt = null;
  }
  if (from === 'RESOLVED' && target === 'IN_PROGRESS') {
    t.resolvedAt = null;
    t.autoCloseAt = null;
  }

  t.status = target;
  recordFirstResponse(t, user, now);
  t.updatedAt = at;
  t.version++;
}
