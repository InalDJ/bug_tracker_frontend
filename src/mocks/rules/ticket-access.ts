import type { TicketPermissionsDto, TicketStatus } from '@core/api/models';

import type { MockComment, MockDb, MockTicket } from '../db';
import { MockProblem } from '../problem';
import type { MockUser } from '../seed/users';

export function isTerminal(status: TicketStatus): boolean {
  return status === 'CLOSED' || status === 'CANCELLED';
}

export function isStaff(user: MockUser): boolean {
  return user.role === 'OPERATOR' || user.role === 'EXECUTOR' || user.role === 'ADMIN';
}

function isOperatorOrAdmin(user: MockUser): boolean {
  return user.role === 'OPERATOR' || user.role === 'ADMIN';
}

function isRequesterOwner(user: MockUser, t: MockTicket): boolean {
  return user.role === 'REQUESTER' && t.requesterId === user.id;
}

export function canSee(user: MockUser, t: MockTicket): boolean {
  if (user.role === 'ANALYST') {
    return false;
  }
  return (
    t.requesterId === user.id ||
    isOperatorOrAdmin(user) ||
    (user.role === 'EXECUTOR' &&
      (t.assigneeId === user.id || (t.groupId !== null && user.groupIds.includes(t.groupId))))
  );
}

export function commentVisibleTo(user: MockUser, c: MockComment): boolean {
  return !c.internal || user.role !== 'REQUESTER';
}

export function visibleTickets(db: MockDb, user: MockUser): MockTicket[] {
  return db.tickets.filter((t) => canSee(user, t));
}

export function requireVisible(db: MockDb, user: MockUser, id: string): MockTicket {
  const ticket = db.tickets.find((t) => t.id === Number(id));
  if (!ticket) {
    throw new MockProblem(404, 'NOT_FOUND', 'Заявка не найдена.');
  }
  if (!canSee(user, ticket)) {
    throw new MockProblem(403, 'FORBIDDEN', 'Недостаточно прав.');
  }
  return ticket;
}

export function permissionsFor(user: MockUser, t: MockTicket): TicketPermissionsDto {
  const open = !isTerminal(t.status);
  return {
    canComment: open,
    canCommentInternal: isStaff(user) && open,
    canAssign: isStaff(user) && open,
    canClassify: isOperatorOrAdmin(user) && open,
    canRate: isRequesterOwner(user, t) && t.status === 'CLOSED' && t.rating === null,
    canAttach: open,
    canEscalate: user.role === 'ADMIN' && open,
  } satisfies TicketPermissionsDto;
}

/** Переходы перечислены в порядке статусов контракта. */
export function allowedTransitionsFor(user: MockUser, t: MockTicket): TicketStatus[] {
  const staff = isStaff(user);
  const manager = isOperatorOrAdmin(user);
  const owner = isRequesterOwner(user, t);
  const rules: Record<TicketStatus, [TicketStatus, boolean][]> = {
    NEW: [
      ['IN_PROGRESS', staff],
      ['CANCELLED', manager || owner],
    ],
    IN_PROGRESS: [
      ['AWAITING_REQUESTER', staff],
      ['RESOLVED', staff],
      ['CANCELLED', manager],
    ],
    AWAITING_REQUESTER: [['IN_PROGRESS', staff]],
    RESOLVED: [
      ['IN_PROGRESS', manager || owner],
      ['CLOSED', manager || owner],
    ],
    CLOSED: [],
    CANCELLED: [],
  };
  return rules[t.status].filter(([, allowed]) => allowed).map(([status]) => status);
}
