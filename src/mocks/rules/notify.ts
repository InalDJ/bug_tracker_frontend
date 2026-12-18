import type { IsoDateTime, NotificationType, TicketPriority, TicketStatus } from '@core/api/models';

import { MockComment, MockDb, MockTicket, nextId } from '../db';
import type { MockUser } from '../seed/users';
import { toIsoDateTime } from '../time';
import { renderTemplate } from './template-render';
import { isStaff } from './ticket-access';

export type NotifyEvent =
  | { kind: 'created'; ticket: MockTicket }
  | { kind: 'assigned'; ticket: MockTicket; prevAssigneeId: number | null; prevGroupId: number | null }
  | { kind: 'status'; ticket: MockTicket; from: TicketStatus; comment: string | null }
  | { kind: 'comment'; ticket: MockTicket; comment: MockComment }
  | { kind: 'escalated'; ticket: MockTicket; reason: string };

interface Channels {
  inApp: boolean;
  email: boolean;
}

const EMAIL_ONLY: Channels = { inApp: false, email: true };
const BOTH: Channels = { inApp: true, email: true };

/** Тексты совпадают с подписями бейджей интерфейса. */
const STATUS_LABEL: Record<TicketStatus, string> = {
  NEW: 'Новая',
  IN_PROGRESS: 'В работе',
  AWAITING_REQUESTER: 'Ожидание',
  RESOLVED: 'Решена',
  CLOSED: 'Закрыта',
  CANCELLED: 'Отменена',
};

const PRIORITY_LABEL: Record<TicketPriority, string> = {
  CRITICAL: 'Критический',
  HIGH: 'Высокий',
  MEDIUM: 'Средний',
  LOW: 'Низкий',
};

const EMPTY_VALUES: Readonly<Record<string, string>> = {
  ticketNumber: '',
  title: '',
  requesterName: '',
  recipientName: '',
  createdAt: '',
  responseDueAt: '',
  resolutionDueAt: '',
  category: '',
  priority: '',
  status: '',
  assigneeName: '',
  groupName: '',
  resolution: '',
  comment: '',
  ticketUrl: '',
  routingResult: '',
  ticketsList: '',
};

function formatDateTime(value: IsoDateTime): string {
  const date = new Date(value);
  const two = (n: number): string => String(n).padStart(2, '0');
  return `${two(date.getDate())}.${two(date.getMonth() + 1)}.${date.getFullYear()} ${two(date.getHours())}:${two(date.getMinutes())}`;
}

function categoryName(db: MockDb, categoryId: number | null): string {
  const category = db.categories.find((item) => item.id === categoryId);
  if (!category) {
    return 'Без категории';
  }
  const parent = db.categories.find((item) => item.id === category.parentId);
  return parent ? `${parent.name} / ${category.name}` : category.name;
}

function ticketValues(db: MockDb, t: MockTicket): Record<string, string> {
  const nameOf = (id: number | null): string | undefined => db.users.find((user) => user.id === id)?.fullName;
  const assigneeName = nameOf(t.assigneeId);
  const groupName = db.groups.find((group) => group.id === t.groupId)?.name;
  let routingResult =
    t.categoryId === null ? 'не выполнена: нет категории' : 'не выполнена: нет подходящих исполнителей';
  if (groupName !== undefined) {
    routingResult = `назначено группе «${groupName}», исполнитель ${assigneeName ?? 'не найден'}`;
  }
  return {
    ticketNumber: t.number,
    title: t.title,
    requesterName: nameOf(t.requesterId) ?? '',
    createdAt: formatDateTime(t.createdAt),
    responseDueAt: formatDateTime(t.responseDueAt),
    resolutionDueAt: formatDateTime(t.resolutionDueAt),
    category: categoryName(db, t.categoryId),
    priority: PRIORITY_LABEL[t.priority],
    status: STATUS_LABEL[t.status],
    assigneeName: assigneeName ?? 'Не назначен',
    groupName: groupName ?? '-',
    resolution: t.resolution ?? '',
    ticketUrl: `${globalThis.location?.origin ?? ''}/tickets/${t.id}`,
    routingResult,
  };
}

/** `null`, если шаблон отсутствует или отключен. */
export function renderNotification(
  db: MockDb,
  code: NotificationType,
  ticket: MockTicket | null,
  recipient: MockUser,
  extra: Record<string, string>,
): { title: string; body: string } | null {
  const template = db.templates.find((item) => item.code === code);
  if (!template?.enabled) {
    return null;
  }
  const values = {
    ...EMPTY_VALUES,
    ...(ticket ? ticketValues(db, ticket) : {}),
    recipientName: recipient.fullName,
    ...extra,
  };
  return {
    title: renderTemplate(template.subject, values).slice(0, 255),
    body: renderTemplate(template.body, values).slice(0, 1000),
  };
}

function deliver(
  db: MockDb,
  now: Date,
  code: NotificationType,
  ticket: MockTicket,
  recipients: MockUser[],
  extra: Record<string, string>,
  channels: Channels,
  actorId: number | null,
  includeActor = false,
): void {
  const unique = new Map(recipients.map((user) => [user.id, user]));
  const createdAt = toIsoDateTime(now);
  for (const user of unique.values()) {
    if (!user.active || (!includeActor && user.id === actorId)) {
      continue;
    }
    const text = renderNotification(db, code, ticket, user, extra);
    if (!text) {
      return;
    }
    if (channels.inApp) {
      db.notifications.push({
        id: nextId(db.notifications),
        userId: user.id,
        type: code,
        ...text,
        ticketId: ticket.id,
        ticketNumber: ticket.number,
        createdAt,
        readAt: null,
      });
    }
    if (channels.email) {
      db.outbox.push({
        id: nextId(db.outbox),
        recipientEmail: user.email,
        subject: text.title,
        status: 'SENT',
        attempts: 1,
        lastError: null,
        createdAt,
        sentAt: createdAt,
      });
    }
  }
}

function userById(db: MockDb, id: number | null): MockUser[] {
  return db.users.filter((user) => user.id === id);
}

function operators(db: MockDb): MockUser[] {
  return db.users.filter((user) => user.role === 'OPERATOR');
}

function groupExecutors(db: MockDb, groupId: number | null): MockUser[] {
  return db.users.filter(
    (user) => user.role === 'EXECUTOR' && groupId !== null && user.groupIds.includes(groupId),
  );
}

function assigneeOrGroup(db: MockDb, t: MockTicket): MockUser[] {
  return t.assigneeId === null ? groupExecutors(db, t.groupId) : userById(db, t.assigneeId);
}

/** Уведомления о событиях заявки: получатели и каналы по plan_backend 11. */
export function notifyTicketEvent(db: MockDb, now: Date, actorId: number | null, event: NotifyEvent): void {
  const { ticket } = event;
  const send = (
    code: NotificationType,
    recipients: MockUser[],
    extra: Record<string, string> = {},
    channels: Channels = BOTH,
    includeActor = false,
  ): void => deliver(db, now, code, ticket, recipients, extra, channels, actorId, includeActor);
  const requester = userById(db, ticket.requesterId);

  switch (event.kind) {
    case 'created':
      send('TICKET_CREATED_REQUESTER', requester, {}, EMAIL_ONLY, true);
      send('TICKET_CREATED_OPERATOR', operators(db));
      if (ticket.assigneeId !== null || ticket.groupId !== null) {
        send('TICKET_ASSIGNED_EXECUTOR', assigneeOrGroup(db, ticket));
      }
      break;
    case 'assigned':
      if (ticket.assigneeId !== null) {
        if (ticket.assigneeId !== event.prevAssigneeId) {
          send('TICKET_ASSIGNED_EXECUTOR', userById(db, ticket.assigneeId));
        }
      } else if (ticket.groupId !== event.prevGroupId) {
        send('TICKET_ASSIGNED_EXECUTOR', groupExecutors(db, ticket.groupId));
      }
      break;
    case 'status': {
      const comment = event.comment ?? '';
      if (ticket.status === 'RESOLVED') {
        send('TICKET_RESOLVED_REQUESTER', requester);
      } else if (ticket.status === 'CLOSED') {
        send('TICKET_CLOSED_REQUESTER', requester);
      } else {
        send('TICKET_STATUS_CHANGED_REQUESTER', requester, { comment });
      }
      if (event.from === 'RESOLVED' && ticket.status === 'IN_PROGRESS') {
        send('TICKET_REOPENED_STAFF', [...userById(db, ticket.assigneeId), ...operators(db)], { comment });
      }
      break;
    }
    case 'comment': {
      const { internal, authorId, body } = event.comment;
      if (internal) {
        break;
      }
      if (authorId === ticket.requesterId) {
        const assigned = userById(db, ticket.assigneeId);
        send('TICKET_COMMENT_STAFF', assigned.length ? assigned : operators(db), { comment: body });
      } else {
        send('TICKET_COMMENT_REQUESTER', requester, { comment: body });
      }
      break;
    }
    case 'escalated':
      // Причина - внутренний комментарий: получателями остаются только сотрудники.
      send('TICKET_ESCALATED', [...assigneeOrGroup(db, ticket), ...operators(db)].filter(isStaff), {
        comment: event.reason,
      });
      break;
  }
}
