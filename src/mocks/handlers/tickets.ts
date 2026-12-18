import type { HttpParams } from '@angular/common/http';

import { toIsoDate } from '@core/api/http-params';
import type {
  PageResponse,
  SlaState,
  TicketCountersDto,
  TicketDto,
  TicketListQuery,
  TicketPriority,
  TicketStatus,
  TicketSummaryDto,
} from '@core/api/models';

import { MockDb, MockTicket, nextId } from '../db';
import type { ApiEndpoint } from '../endpoints';
import { MockProblem } from '../problem';
import type { MockContext, MockHandler, MockResult } from '../router';
import { notifyTicketEvent } from '../rules/notify';
import { route } from '../rules/routing';
import { isActive, slaDeadlines, slaState } from '../rules/sla';
import { isStaff, requireVisible, visibleTickets } from '../rules/ticket-access';
import { toSummary, toTicketDto } from '../rules/ticket-dto';
import { toIsoDateTime } from '../time';
import { malformed, requireUser, validationFailed } from './validation';

type SortField = NonNullable<TicketListQuery['sortBy']>;
type Comparator = (a: MockTicket, b: MockTicket) => number;

/** Порядок значений задает порядок сортировки. */
const STATUSES: readonly TicketStatus[] = [
  'NEW',
  'IN_PROGRESS',
  'AWAITING_REQUESTER',
  'RESOLVED',
  'CLOSED',
  'CANCELLED',
];
const PRIORITIES: readonly TicketPriority[] = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
const SLA_FILTERS: readonly SlaState[] = ['OK', 'WARNING', 'BREACHED'];
const BOOLEANS = ['true', 'false'] as const;
const DIRECTIONS = ['asc', 'desc'] as const;

const byId: Comparator = (a, b) => a.id - b.id;
const byCreatedAt: Comparator = (a, b) => a.createdAt.localeCompare(b.createdAt);
const byPriority: Comparator = (a, b) => PRIORITIES.indexOf(a.priority) - PRIORITIES.indexOf(b.priority);

const SORTERS: Record<SortField, Comparator> = {
  id: byId,
  createdAt: byCreatedAt,
  priority: byPriority,
  status: (a, b) => STATUSES.indexOf(a.status) - STATUSES.indexOf(b.status),
  updatedAt: (a, b) => a.updatedAt.localeCompare(b.updatedAt),
  resolutionDueAt: (a, b) => a.resolutionDueAt.localeCompare(b.resolutionDueAt),
};

function enumList<T extends string>(query: HttpParams, name: string, allowed: readonly T[]): T[] {
  const values = query.getAll(name) ?? [];
  if (values.some((value) => !(allowed as readonly string[]).includes(value))) {
    throw malformed(name);
  }
  return values as T[];
}

function enumValue<T extends string>(query: HttpParams, name: string, allowed: readonly T[]): T | null {
  return enumList(query, name, allowed)[0] ?? null;
}

function matching(query: HttpParams, name: string, pattern: RegExp): string | null {
  const value = query.get(name);
  if (value !== null && !pattern.test(value)) {
    throw malformed(name);
  }
  return value;
}

function integer(query: HttpParams, name: string): number | null {
  const value = matching(query, name, /^\d+$/);
  return value === null ? null : Number(value);
}

function pageSize(query: HttpParams): number {
  const raw = query.get('size') ?? '20';
  const size = Number(raw);
  if (!/^\d+$/.test(raw) || size < 1 || size > 100) {
    throw validationFailed([{ field: 'size', message: 'От 1 до 100' }]);
  }
  return size;
}

function sorter(query: HttpParams, staff: boolean): Comparator {
  const sortBy = query.get('sortBy');
  const sortDir = enumValue(query, 'sortDir', DIRECTIONS) ?? 'asc';
  if (sortBy === null) {
    return staff
      ? (a, b) => byPriority(b, a) || byCreatedAt(a, b) || byId(a, b)
      : (a, b) => byCreatedAt(b, a) || byId(a, b);
  }
  if (!Object.hasOwn(SORTERS, sortBy)) {
    throw new MockProblem(400, 'INVALID_SORT_FIELD', `Сортировка по полю ${sortBy} не поддерживается.`);
  }
  const compare = SORTERS[sortBy as SortField];
  const sign = sortDir === 'asc' ? 1 : -1;
  return (a, b) => sign * compare(a, b) || byId(a, b);
}

function matchesText(t: MockTicket, q: string): boolean {
  if (q === t.number || q === String(t.id)) {
    return true;
  }
  const text = `${t.title} ${t.description} ${t.resolution ?? ''}`.toLowerCase();
  return q
    .toLowerCase()
    .split(/\s+/)
    .every((term) => text.includes(term));
}

function isMine(t: MockTicket, userId: number): boolean {
  return t.assigneeId === userId || t.requesterId === userId;
}

function list(ctx: MockContext): MockResult {
  const { db, query, now } = ctx;
  const user = requireUser(ctx);
  const statuses = enumList(query, 'status', STATUSES);
  const priorities = enumList(query, 'priority', PRIORITIES);
  const categoryId = integer(query, 'categoryId');
  const assigneeId = integer(query, 'assigneeId');
  const groupId = integer(query, 'groupId');
  const unassigned = enumValue(query, 'unassigned', BOOLEANS) === 'true';
  const mine = enumValue(query, 'mine', BOOLEANS) === 'true';
  const createdFrom = matching(query, 'createdFrom', /^\d{4}-\d{2}-\d{2}$/);
  const createdTo = matching(query, 'createdTo', /^\d{4}-\d{2}-\d{2}$/);
  const sla = enumValue(query, 'sla', SLA_FILTERS);
  const q = query.get('q')?.trim() ?? '';
  const page = integer(query, 'page') ?? 0;
  const size = pageSize(query);
  const compare = sorter(query, isStaff(user));

  const inCategory = (t: MockTicket): boolean =>
    t.categoryId === categoryId ||
    db.categories.find((category) => category.id === t.categoryId)?.parentId === categoryId;

  const found = visibleTickets(db, user)
    .filter((t) => {
      const created = toIsoDate(new Date(t.createdAt));
      return (
        (!statuses.length || statuses.includes(t.status)) &&
        (!priorities.length || priorities.includes(t.priority)) &&
        (categoryId === null || inCategory(t)) &&
        (assigneeId === null || t.assigneeId === assigneeId) &&
        (!unassigned || t.assigneeId === null) &&
        (groupId === null || t.groupId === groupId) &&
        (createdFrom === null || created >= createdFrom) &&
        (createdTo === null || created <= createdTo) &&
        (!q || matchesText(t, q)) &&
        (!mine || isMine(t, user.id)) &&
        (sla === null || slaState(t, now) === sla)
      );
    })
    .sort(compare);

  const body = {
    content: found.slice(page * size, (page + 1) * size).map((t) => toSummary(db, t, now)),
    page,
    size,
    totalElements: found.length,
    totalPages: Math.ceil(found.length / size),
  };
  return { status: 200, body: body satisfies PageResponse<TicketSummaryDto> };
}

function counters(ctx: MockContext): MockResult {
  const user = requireUser(ctx);
  const tickets = visibleTickets(ctx.db, user);
  const count = (predicate: (t: MockTicket) => boolean): number => tickets.filter(predicate).length;
  const body = {
    unassigned: count((t) => t.assigneeId === null && t.status === 'NEW'),
    myActive: count((t) => isMine(t, user.id) && isActive(t)),
    awaitingRequester: count((t) => t.status === 'AWAITING_REQUESTER'),
    resolvedAwaitingConfirmation: count((t) => t.status === 'RESOLVED'),
    slaWarning: count((t) => slaState(t, ctx.now) === 'WARNING'),
    slaBreached: count((t) => slaState(t, ctx.now) === 'BREACHED'),
  };
  return { status: 200, body: body satisfies TicketCountersDto };
}

function ticketNumber(db: MockDb, now: Date): string {
  const prefix = `${toIsoDate(now).replaceAll('-', '')}-`;
  const last = db.tickets
    .filter((t) => t.number.startsWith(prefix))
    .reduce((max, t) => Math.max(max, Number(t.number.slice(prefix.length))), 0);
  return `${prefix}${String(last + 1).padStart(4, '0')}`;
}

function create(ctx: MockContext): MockResult {
  const { db, now } = ctx;
  const user = requireUser(ctx);
  const request = (ctx.body ?? {}) as Record<string, unknown>;
  const title = typeof request['title'] === 'string' ? request['title'].trim() : '';
  const description = typeof request['description'] === 'string' ? request['description'] : '';
  const categoryId = request['categoryId'] ?? null;
  const explicit = request['priority'] ?? null;
  if (categoryId !== null && !Number.isInteger(categoryId)) {
    throw malformed('categoryId');
  }
  if (explicit !== null && !PRIORITIES.includes(explicit as TicketPriority)) {
    throw malformed('priority');
  }
  const category = db.categories.find((item) => item.id === categoryId);

  const errors = [
    ...(title.length >= 3 && title.length <= 255
      ? []
      : [{ field: 'title', message: 'Тема: от 3 до 255 символов' }]),
    ...(description.trim() && description.length <= 2000
      ? []
      : [{ field: 'description', message: 'Опишите проблему (до 2000 символов)' }]),
    ...(categoryId === null || category ? [] : [{ field: 'categoryId', message: 'Категория не найдена' }]),
  ];
  if (errors.length) {
    throw validationFailed(errors);
  }
  if (category && !category.active) {
    throw new MockProblem(422, 'CATEGORY_INACTIVE', 'Категория отключена.');
  }

  const priority = (explicit as TicketPriority | null) ?? category?.defaultPriority ?? 'MEDIUM';
  const createdAt = toIsoDateTime(now);
  const ticket: MockTicket = {
    id: nextId(db.tickets),
    number: ticketNumber(db, now),
    title,
    description,
    status: 'NEW',
    priority,
    impact: null,
    urgency: null,
    categoryId: category?.id ?? null,
    requesterId: user.id,
    assigneeId: null,
    groupId: null,
    resolution: null,
    createdAt,
    updatedAt: createdAt,
    resolvedAt: null,
    closedAt: null,
    autoCloseAt: null,
    firstResponseAt: null,
    ...slaDeadlines(db, now, category?.id ?? null, priority),
    responseBreachedAt: null,
    resolutionBreachedAt: null,
    rating: null,
    version: 0,
  };
  db.tickets.push(ticket);
  route(db, ticket, now);
  notifyTicketEvent(db, now, user.id, { kind: 'created', ticket });
  return { status: 201, body: toTicketDto(db, ticket, user, now) satisfies TicketDto };
}

function get(ctx: MockContext): MockResult {
  const user = requireUser(ctx);
  const ticket = requireVisible(ctx.db, user, ctx.params['id'] ?? '');
  return { status: 200, body: toTicketDto(ctx.db, ticket, user, ctx.now) satisfies TicketDto };
}

export const TICKET_HANDLERS: Partial<Record<ApiEndpoint, MockHandler>> = {
  'GET /api/tickets': list,
  'GET /api/tickets/counters': counters,
  'POST /api/tickets': create,
  'GET /api/tickets/:id': get,
};
