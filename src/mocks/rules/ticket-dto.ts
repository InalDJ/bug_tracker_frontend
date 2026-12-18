import type {
  AttachmentDto,
  CategoryRefDto,
  CommentDto,
  GroupRefDto,
  StatusHistoryDto,
  TicketDto,
  TicketEventDto,
  TicketSummaryDto,
  UserShortDto,
} from '@core/api/models';

import type { MockAttachment, MockComment, MockDb, MockEvent, MockHistory, MockTicket } from '../db';
import type { MockUser } from '../seed/users';
import { slaBrief, slaInfo } from './sla';
import { allowedTransitionsFor, commentVisibleTo, isTerminal, permissionsFor } from './ticket-access';

export function userShort(db: MockDb, id: number): UserShortDto {
  const user = db.users.find((item) => item.id === id);
  if (!user) {
    throw new Error(`Нет пользователя ${id}`);
  }
  return { id: user.id, fullName: user.fullName, role: user.role } satisfies UserShortDto;
}

export function categoryRef(db: MockDb, id: number | null): CategoryRefDto | null {
  const category = db.categories.find((item) => item.id === id);
  if (!category) {
    return null;
  }
  const parent = db.categories.find((item) => item.id === category.parentId);
  return {
    id: category.id,
    name: category.name,
    parentId: category.parentId,
    parentName: parent?.name ?? null,
  } satisfies CategoryRefDto;
}

export function groupRef(db: MockDb, id: number | null): GroupRefDto | null {
  const group = db.groups.find((item) => item.id === id);
  return group ? ({ id: group.id, name: group.name } satisfies GroupRefDto) : null;
}

export function toSummary(db: MockDb, t: MockTicket, now: Date): TicketSummaryDto {
  return {
    id: t.id,
    number: t.number,
    title: t.title,
    status: t.status,
    priority: t.priority,
    category: categoryRef(db, t.categoryId),
    requester: userShort(db, t.requesterId),
    assignee: t.assigneeId === null ? null : userShort(db, t.assigneeId),
    group: groupRef(db, t.groupId),
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
    sla: slaBrief(t, now),
  } satisfies TicketSummaryDto;
}

export function toTicketDto(db: MockDb, t: MockTicket, user: MockUser, now: Date): TicketDto {
  return {
    ...toSummary(db, t, now),
    description: t.description,
    impact: t.impact,
    urgency: t.urgency,
    resolution: t.resolution,
    resolvedAt: t.resolvedAt,
    closedAt: t.closedAt,
    autoCloseAt: t.autoCloseAt,
    sla: slaInfo(t, now),
    rating: t.rating ? { ...t.rating } : null,
    allowedTransitions: allowedTransitionsFor(user, t),
    permissions: permissionsFor(user, t),
    version: t.version,
  } satisfies TicketDto;
}

export function toAttachmentDto(db: MockDb, a: MockAttachment, user: MockUser): AttachmentDto {
  const ticket = db.tickets.find((item) => item.id === a.ticketId);
  return {
    id: a.id,
    ticketId: a.ticketId,
    commentId: a.commentId,
    fileName: a.fileName,
    contentType: a.contentType,
    sizeBytes: a.sizeBytes,
    internal: a.internal,
    uploadedBy: userShort(db, a.uploaderId),
    createdAt: a.createdAt,
    canDelete: (a.uploaderId === user.id || user.role === 'ADMIN') && !!ticket && !isTerminal(ticket.status),
  } satisfies AttachmentDto;
}

export function toCommentDto(db: MockDb, c: MockComment, user: MockUser): CommentDto {
  return {
    id: c.id,
    ticketId: c.ticketId,
    author: userShort(db, c.authorId),
    body: c.body,
    internal: c.internal,
    createdAt: c.createdAt,
    attachments: db.attachments
      .filter((a) => a.commentId === c.id)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id - b.id)
      .map((a) => toAttachmentDto(db, a, user)),
  } satisfies CommentDto;
}

export function toHistoryDto(db: MockDb, h: MockHistory, user: MockUser): StatusHistoryDto {
  const comment = db.comments.find((c) => c.id === h.commentId);
  const hidden = !!comment && !commentVisibleTo(user, comment);
  return {
    id: h.id,
    fromStatus: h.fromStatus,
    toStatus: h.toStatus,
    changedBy: h.changedById === null ? null : userShort(db, h.changedById),
    changedAt: h.changedAt,
    comment: hidden ? null : (comment?.body ?? null),
    commentId: hidden ? null : h.commentId,
  } satisfies StatusHistoryDto;
}

export function toEventDto(db: MockDb, e: MockEvent): TicketEventDto {
  return {
    id: e.id,
    type: e.type,
    actor: e.actorId === null ? null : userShort(db, e.actorId),
    oldValue: e.oldValue,
    newValue: e.newValue,
    createdAt: e.createdAt,
  } satisfies TicketEventDto;
}
