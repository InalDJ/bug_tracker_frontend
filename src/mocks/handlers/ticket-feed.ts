import type { CommentDto, StatusHistoryDto, TicketEventDto, TicketEventType } from '@core/api/models';

import { MockComment, MockTicket, nextId } from '../db';
import type { ApiEndpoint } from '../endpoints';
import { MockProblem } from '../problem';
import type { MockContext, MockHandler, MockResult } from '../router';
import { notifyTicketEvent } from '../rules/notify';
import { recordFirstResponse } from '../rules/sla';
import { commentVisibleTo, isStaff, isTerminal, requireVisible } from '../rules/ticket-access';
import { toCommentDto, toEventDto, toHistoryDto } from '../rules/ticket-dto';
import type { MockUser } from '../seed/users';
import { toIsoDateTime } from '../time';
import { malformed, requireUser, validationFailed } from './validation';

const REQUESTER_EVENTS: readonly TicketEventType[] = [
  'ASSIGNEE_CHANGED',
  'CATEGORY_CHANGED',
  'PRIORITY_CHANGED',
];

function visible(ctx: MockContext): { user: MockUser; ticket: MockTicket } {
  const user = requireUser(ctx);
  return { user, ticket: requireVisible(ctx.db, user, ctx.params['id'] ?? '') };
}

function comments(ctx: MockContext): MockResult {
  const { user, ticket } = visible(ctx);
  const body = ctx.db.comments
    .filter((c) => c.ticketId === ticket.id && commentVisibleTo(user, c))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id - b.id)
    .map((c) => toCommentDto(ctx.db, c, user));
  return { status: 200, body: body satisfies CommentDto[] };
}

function addComment(ctx: MockContext): MockResult {
  const { db, now } = ctx;
  const { user, ticket } = visible(ctx);
  const request = (ctx.body ?? {}) as Record<string, unknown>;
  const text = typeof request['body'] === 'string' ? request['body'] : '';
  const internal = request['internal'];
  if (typeof internal !== 'boolean') {
    throw malformed('internal');
  }
  if (!text.trim()) {
    throw validationFailed([{ field: 'body', message: 'Введите текст' }]);
  }
  if (text.length > 4000) {
    throw validationFailed([{ field: 'body', message: 'Не более 4000 символов' }]);
  }
  if (isTerminal(ticket.status)) {
    throw new MockProblem(422, 'TICKET_CLOSED', 'Заявка закрыта.');
  }
  if (internal && !isStaff(user)) {
    throw new MockProblem(403, 'FORBIDDEN', 'Недостаточно прав.');
  }

  const at = toIsoDateTime(now);
  const comment: MockComment = {
    id: nextId(db.comments),
    ticketId: ticket.id,
    authorId: user.id,
    body: text,
    internal,
    createdAt: at,
  };
  db.comments.push(comment);
  recordFirstResponse(ticket, user, now);
  if (
    !internal &&
    ticket.status === 'AWAITING_REQUESTER' &&
    user.role === 'REQUESTER' &&
    ticket.requesterId === user.id
  ) {
    db.history.push({
      id: nextId(db.history),
      ticketId: ticket.id,
      fromStatus: ticket.status,
      toStatus: 'IN_PROGRESS',
      changedById: user.id,
      changedAt: at,
      commentId: null,
    });
    ticket.status = 'IN_PROGRESS';
  }
  ticket.updatedAt = at;
  ticket.version++;
  notifyTicketEvent(db, now, user.id, { kind: 'comment', ticket, comment });
  return { status: 201, body: toCommentDto(db, comment, user) satisfies CommentDto };
}

function history(ctx: MockContext): MockResult {
  const { user, ticket } = visible(ctx);
  const body = ctx.db.history
    .filter((h) => h.ticketId === ticket.id)
    .sort((a, b) => a.changedAt.localeCompare(b.changedAt) || a.id - b.id)
    .map((h) => toHistoryDto(ctx.db, h, user));
  return { status: 200, body: body satisfies StatusHistoryDto[] };
}

function events(ctx: MockContext): MockResult {
  const { user, ticket } = visible(ctx);
  const body = ctx.db.events
    .filter(
      (e) => e.ticketId === ticket.id && (user.role !== 'REQUESTER' || REQUESTER_EVENTS.includes(e.type)),
    )
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id - b.id)
    .map((e) => toEventDto(ctx.db, e));
  return { status: 200, body: body satisfies TicketEventDto[] };
}

export const TICKET_FEED_HANDLERS: Partial<Record<ApiEndpoint, MockHandler>> = {
  'GET /api/tickets/:id/comments': comments,
  'POST /api/tickets/:id/comments': addComment,
  'GET /api/tickets/:id/history': history,
  'GET /api/tickets/:id/events': events,
};
