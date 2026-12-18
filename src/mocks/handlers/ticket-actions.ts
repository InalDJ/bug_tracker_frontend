import type {
  ImpactLevel,
  IsoDateTime,
  TicketDto,
  TicketEventType,
  TicketPriority,
  TicketStatus,
} from '@core/api/models';

import { MockDb, MockTicket, nextId } from '../db';
import type { ApiEndpoint } from '../endpoints';
import { MockProblem } from '../problem';
import type { MockContext, MockHandler, MockResult } from '../router';
import { notifyTicketEvent } from '../rules/notify';
import { route } from '../rules/routing';
import { recordFirstResponse, slaDeadlines } from '../rules/sla';
import { changeStatus, checkVersion } from '../rules/status-change';
import { isTerminal, permissionsFor, requireVisible } from '../rules/ticket-access';
import { toTicketDto } from '../rules/ticket-dto';
import type { MockUser } from '../seed/users';
import { toIsoDateTime } from '../time';
import { malformed, requireUser, validationFailed } from './validation';

type Body = Record<string, unknown>;

const STATUSES: readonly string[] = [
  'NEW',
  'IN_PROGRESS',
  'AWAITING_REQUESTER',
  'RESOLVED',
  'CLOSED',
  'CANCELLED',
];

function input(ctx: MockContext): { user: MockUser; request: Body } {
  return { user: requireUser(ctx), request: (ctx.body ?? {}) as Body };
}

function ticketOf(ctx: MockContext, user: MockUser): MockTicket {
  return requireVisible(ctx.db, user, ctx.params['id'] ?? '');
}

function optionalString(request: Body, field: string): string | undefined {
  const value = request[field];
  if (value !== undefined && typeof value !== 'string') {
    throw malformed(field);
  }
  return value;
}

function optionalEnum<T extends string>(
  request: Body,
  field: string,
  values: readonly string[],
): T | undefined {
  const value = optionalString(request, field);
  if (value !== undefined && !values.includes(value)) {
    throw malformed(field);
  }
  return value as T | undefined;
}

/** Ключ обязателен: целое число или `null`. */
function idOrNull(request: Body, field: string): number | null {
  const value = request[field];
  if (value !== null && !Number.isInteger(value)) {
    throw malformed(field);
  }
  return value as number | null;
}

function requireOpen(t: MockTicket): void {
  if (isTerminal(t.status)) {
    throw new MockProblem(422, 'TICKET_CLOSED', 'Заявка закрыта.');
  }
}

function forbidden(): MockProblem {
  return new MockProblem(403, 'FORBIDDEN', 'Недостаточно прав.');
}

function addEvent(
  db: MockDb,
  t: MockTicket,
  type: TicketEventType,
  actorId: number,
  oldValue: string | null,
  newValue: string | null,
  createdAt: IsoDateTime,
): void {
  db.events.push({ id: nextId(db.events), ticketId: t.id, type, actorId, oldValue, newValue, createdAt });
}

function touch(t: MockTicket, at: IsoDateTime): void {
  t.updatedAt = at;
  t.version++;
}

function done(ctx: MockContext, t: MockTicket, user: MockUser): MockResult {
  return { status: 200, body: toTicketDto(ctx.db, t, user, ctx.now) satisfies TicketDto };
}

function status(ctx: MockContext): MockResult {
  const { user, request } = input(ctx);
  const target = optionalEnum<TicketStatus>(request, 'status', STATUSES);
  if (target === undefined) {
    throw malformed('status');
  }
  const comment = optionalString(request, 'comment');
  const resolution = optionalString(request, 'resolution');
  const ticket = ticketOf(ctx, user);
  checkVersion(ticket, request['version']);
  const from = ticket.status;
  changeStatus(ctx.db, ticket, user, { status: target, comment, resolution }, ctx.now);
  notifyTicketEvent(ctx.db, ctx.now, user.id, {
    kind: 'status',
    ticket,
    from,
    comment: comment?.trim() ? comment : null,
  });
  return done(ctx, ticket, user);
}

function assignee(ctx: MockContext): MockResult {
  const { db, now } = ctx;
  const { user, request } = input(ctx);
  const assigneeId = idOrNull(request, 'assigneeId');
  const groupId = idOrNull(request, 'groupId');
  const ticket = ticketOf(ctx, user);
  requireOpen(ticket);
  if (!permissionsFor(user, ticket).canAssign) {
    throw forbidden();
  }
  checkVersion(ticket, request['version']);
  if (groupId !== null && !db.groups.some((group) => group.id === groupId)) {
    throw validationFailed([{ field: 'groupId', message: 'Группа не найдена' }]);
  }
  const next = db.users.find((candidate) => candidate.id === assigneeId);
  if (assigneeId !== null && !(next?.active && (next.role === 'EXECUTOR' || next.role === 'OPERATOR'))) {
    throw new MockProblem(422, 'INVALID_ASSIGNEE', 'Этого пользователя нельзя назначить исполнителем.');
  }

  const at = toIsoDateTime(now);
  const { assigneeId: prevAssigneeId, groupId: prevGroupId } = ticket;
  if (ticket.assigneeId !== assigneeId) {
    const previous = db.users.find((candidate) => candidate.id === ticket.assigneeId);
    addEvent(db, ticket, 'ASSIGNEE_CHANGED', user.id, previous?.fullName ?? null, next?.fullName ?? null, at);
    ticket.assigneeId = assigneeId;
    if (next) {
      next.lastAssignedAt = at;
    }
  }
  if (ticket.groupId !== groupId) {
    const nameOf = (id: number | null) => db.groups.find((group) => group.id === id)?.name ?? null;
    addEvent(db, ticket, 'GROUP_CHANGED', user.id, nameOf(ticket.groupId), nameOf(groupId), at);
    ticket.groupId = groupId;
  }
  recordFirstResponse(ticket, user, now);
  touch(ticket, at);
  notifyTicketEvent(db, now, user.id, { kind: 'assigned', ticket, prevAssigneeId, prevGroupId });
  return done(ctx, ticket, user);
}

function categoryPath(db: MockDb, categoryId: number | null): string | null {
  const category = db.categories.find((item) => item.id === categoryId);
  if (!category) {
    return null;
  }
  const parent = db.categories.find((item) => item.id === category.parentId);
  return parent ? `${parent.name} / ${category.name}` : category.name;
}

function classification(ctx: MockContext): MockResult {
  const { db, now } = ctx;
  const { user, request } = input(ctx);
  const categoryId = idOrNull(request, 'categoryId');
  const levels = db.matrix.map((entry) => entry.impact as string);
  const priority = optionalEnum<TicketPriority>(
    request,
    'priority',
    Object.keys(db.settings.priorityFactors),
  );
  const impact = optionalEnum<ImpactLevel>(request, 'impact', levels);
  const urgency = optionalEnum<ImpactLevel>(request, 'urgency', levels);
  if (priority && (impact || urgency)) {
    throw validationFailed([
      { field: 'priority', message: 'Укажите либо приоритет, либо воздействие и срочность' },
    ]);
  }
  if (!impact !== !urgency) {
    throw validationFailed([
      { field: impact ? 'urgency' : 'impact', message: 'Укажите воздействие и срочность' },
    ]);
  }
  const ticket = ticketOf(ctx, user);
  requireOpen(ticket);
  if (!permissionsFor(user, ticket).canClassify) {
    throw forbidden();
  }
  checkVersion(ticket, request['version']);
  const category = db.categories.find((item) => item.id === categoryId);
  if (categoryId !== null && !category) {
    throw validationFailed([{ field: 'categoryId', message: 'Категория не найдена' }]);
  }
  const categoryChanged = categoryId !== ticket.categoryId;
  if (categoryChanged && category && !category.active) {
    throw new MockProblem(422, 'CATEGORY_INACTIVE', 'Категория неактивна.');
  }

  let nextPriority = ticket.priority;
  if (impact && urgency) {
    nextPriority = db.matrix.find((entry) => entry.impact === impact && entry.urgency === urgency)!.priority;
    ticket.impact = impact;
    ticket.urgency = urgency;
  } else if (priority) {
    nextPriority = priority;
    ticket.impact = null;
    ticket.urgency = null;
  }

  const at = toIsoDateTime(now);
  const priorityChanged = nextPriority !== ticket.priority;
  if (categoryChanged) {
    addEvent(
      db,
      ticket,
      'CATEGORY_CHANGED',
      user.id,
      categoryPath(db, ticket.categoryId),
      categoryPath(db, categoryId),
      at,
    );
    ticket.categoryId = categoryId;
  }
  if (priorityChanged) {
    addEvent(db, ticket, 'PRIORITY_CHANGED', user.id, ticket.priority, nextPriority, at);
    ticket.priority = nextPriority;
  }
  if (categoryChanged || priorityChanged) {
    Object.assign(ticket, slaDeadlines(db, new Date(ticket.createdAt), categoryId, nextPriority));
    if (!ticket.firstResponseAt && Date.parse(ticket.responseDueAt) > now.getTime()) {
      ticket.responseBreachedAt = null;
    }
    if (!ticket.resolvedAt && Date.parse(ticket.resolutionDueAt) > now.getTime()) {
      ticket.resolutionBreachedAt = null;
    }
  }
  const { assigneeId: prevAssigneeId, groupId: prevGroupId } = ticket;
  if (categoryChanged && ticket.status === 'NEW' && ticket.assigneeId === null) {
    route(db, ticket, now, at);
  }
  recordFirstResponse(ticket, user, now);
  touch(ticket, at);
  if (ticket.assigneeId !== prevAssigneeId || ticket.groupId !== prevGroupId) {
    notifyTicketEvent(db, now, user.id, { kind: 'assigned', ticket, prevAssigneeId, prevGroupId });
  }
  return done(ctx, ticket, user);
}

function escalate(ctx: MockContext): MockResult {
  const { db, now } = ctx;
  const { user, request } = input(ctx);
  const text = optionalString(request, 'comment') ?? '';
  if (!text.trim()) {
    throw validationFailed([{ field: 'comment', message: 'Введите текст' }]);
  }
  if (text.length > 4000) {
    throw validationFailed([{ field: 'comment', message: 'Не более 4000 символов' }]);
  }
  const ticket = ticketOf(ctx, user);
  requireOpen(ticket);
  checkVersion(ticket, request['version']);

  const at = toIsoDateTime(now);
  db.comments.push({
    id: nextId(db.comments),
    ticketId: ticket.id,
    authorId: user.id,
    body: text,
    internal: true,
    createdAt: at,
  });
  addEvent(db, ticket, 'ESCALATED', user.id, null, null, at);
  touch(ticket, at);
  notifyTicketEvent(db, now, user.id, { kind: 'escalated', ticket, reason: text });
  return done(ctx, ticket, user);
}

function rating(ctx: MockContext): MockResult {
  const { db, now } = ctx;
  const { user, request } = input(ctx);
  const comment = optionalString(request, 'comment');
  const ticket = ticketOf(ctx, user);
  checkVersion(ticket, request['version']);
  if (user.role !== 'REQUESTER' || ticket.requesterId !== user.id) {
    throw forbidden();
  }
  if (ticket.status !== 'CLOSED') {
    throw new MockProblem(422, 'TICKET_NOT_CLOSED', 'Оценить можно только закрытую заявку.');
  }
  if (ticket.rating !== null) {
    throw new MockProblem(409, 'ALREADY_RATED', 'Заявка уже оценена.');
  }
  const score = request['score'];
  if (typeof score !== 'number' || !Number.isInteger(score) || score < 1 || score > 5) {
    throw validationFailed([{ field: 'score', message: 'Оценка от 1 до 5' }]);
  }
  if (comment !== undefined && comment.length > 1000) {
    throw validationFailed([{ field: 'comment', message: 'Не более 1000 символов' }]);
  }

  const at = toIsoDateTime(now);
  ticket.rating = { score, comment: comment?.trim() ? comment : null, ratedAt: at };
  addEvent(db, ticket, 'RATED', user.id, null, String(score), at);
  touch(ticket, at);
  return done(ctx, ticket, user);
}

export const TICKET_ACTION_HANDLERS: Partial<Record<ApiEndpoint, MockHandler>> = {
  'PATCH /api/tickets/:id/status': status,
  'PATCH /api/tickets/:id/assignee': assignee,
  'PATCH /api/tickets/:id/classification': classification,
  'POST /api/tickets/:id/escalate': escalate,
  'POST /api/tickets/:id/rating': rating,
};
