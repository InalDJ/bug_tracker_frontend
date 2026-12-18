import type {
  CommentDto,
  IsoDateTime,
  StatusHistoryDto,
  TicketDto,
  TicketEventDto,
  TicketEventType,
  TicketPriority,
} from '@core/api/models';
import { PRIORITY_META, STATUS_META } from '@shared/format/labels';

interface FeedBase {
  at: IsoDateTime;
  key: string;
  id: number;
}

export type FeedItem = FeedBase &
  (
    | { kind: 'created' | 'event'; icon: string; text: string }
    | { kind: 'status'; icon: string; text: string; note: string | null }
    | { kind: 'comment'; comment: CommentDto }
  );

export type FeedFilter = 'all' | 'comments' | 'history';

const KIND_ORDER: Record<FeedItem['kind'], number> = { created: 0, status: 1, event: 2, comment: 3 };

const EVENT_ICON: Record<TicketEventType, string> = {
  AUTO_ASSIGNED: 'person',
  ROUTING_FAILED: 'person_off',
  ASSIGNEE_CHANGED: 'person',
  GROUP_CHANGED: 'group',
  CATEGORY_CHANGED: 'category',
  PRIORITY_CHANGED: 'flag',
  SLA_WARNING: 'warning',
  SLA_BREACHED: 'error',
  ATTACHMENT_ADDED: 'attach_file',
  RATED: 'star',
  ESCALATED: 'campaign',
};

export function eventIcon(type: TicketEventType): string {
  return EVENT_ICON[type];
}

function changed(subject: string, e: TicketEventDto, none: string, label = (value: string) => value): string {
  const show = (value: string | null) => (value === null ? none : label(value));
  return `${subject}. Было: ${show(e.oldValue)}. Стало: ${show(e.newValue)}.`;
}

const priorityLabel = (value: string) => PRIORITY_META[value as TicketPriority]?.label ?? value;

const slaTarget = (value: string | null) => (value === 'RESPONSE' ? 'реакции' : 'решения');

function eventBody(e: TicketEventDto): string {
  switch (e.type) {
    case 'AUTO_ASSIGNED':
      return `Автоназначение: ${e.newValue}`;
    case 'ROUTING_FAILED':
      return `Автоназначение не выполнено: ${e.newValue ?? 'нет подходящего исполнителя'}`;
    case 'ASSIGNEE_CHANGED':
      return changed('Исполнитель изменен', e, 'Не назначен');
    case 'GROUP_CHANGED':
      return changed('Группа изменена', e, '-');
    case 'CATEGORY_CHANGED':
      return changed('Категория изменена', e, 'Без категории');
    case 'PRIORITY_CHANGED':
      return changed('Приоритет изменен', e, '-', priorityLabel);
    case 'SLA_WARNING':
      return `Срок ${slaTarget(e.newValue)} под угрозой`;
    case 'SLA_BREACHED':
      return `Срок ${slaTarget(e.newValue)} нарушен`;
    case 'ATTACHMENT_ADDED':
      return `Добавлено вложение: ${e.newValue}`;
    case 'RATED':
      return `Оценка решения: ${e.newValue} из 5`;
    case 'ESCALATED':
      return 'Заявка эскалирована';
  }
}

export function eventText(e: TicketEventDto): string {
  return e.actor ? `${e.actor.fullName}: ${eventBody(e)}` : eventBody(e);
}

export function buildFeed(
  ticket: TicketDto,
  comments: readonly CommentDto[],
  history: readonly StatusHistoryDto[],
  events: readonly TicketEventDto[],
): FeedItem[] {
  const inHistory = new Set(history.map((h) => h.commentId));
  const items: FeedItem[] = [
    {
      kind: 'created',
      key: 'created',
      id: ticket.id,
      at: ticket.createdAt,
      icon: 'add',
      text: `Заявка создана. Заявитель: ${ticket.requester.fullName}`,
    },
    ...history.map((h): FeedItem => ({
      kind: 'status',
      key: `status-${h.id}`,
      id: h.id,
      at: h.changedAt,
      icon: STATUS_META[h.toStatus].icon,
      text: `${h.changedBy?.fullName ?? 'Система'}: статус «${STATUS_META[h.fromStatus].label}» изменен на «${STATUS_META[h.toStatus].label}»`,
      note: h.comment,
    })),
    ...events.map((e): FeedItem => ({
      kind: 'event',
      key: `event-${e.id}`,
      id: e.id,
      at: e.createdAt,
      icon: eventIcon(e.type),
      text: eventText(e),
    })),
    ...comments
      .filter((c) => !inHistory.has(c.id))
      .map((c): FeedItem => ({
        kind: 'comment',
        key: `comment-${c.id}`,
        id: c.id,
        at: c.createdAt,
        comment: c,
      })),
  ];
  return items.sort(
    (a, b) => Date.parse(a.at) - Date.parse(b.at) || KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.id - b.id,
  );
}

export function filterFeed(items: readonly FeedItem[], filter: FeedFilter): FeedItem[] {
  return items.filter((item) => filter === 'all' || (item.kind === 'comment') === (filter === 'comments'));
}
