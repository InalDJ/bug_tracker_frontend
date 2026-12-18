import type { CommentDto, StatusHistoryDto, TicketDto, TicketEventDto, UserShortDto } from '@core/api/models';

import { buildFeed, eventIcon, eventText, filterFeed } from './feed';

const AUTHOR: UserShortDto = { id: 5, fullName: 'Елена Павлова', role: 'EXECUTOR' };
const AT = '2026-06-17T15:30:00Z';

const TICKET = {
  id: 1,
  createdAt: AT,
  requester: { id: 7, fullName: 'Иван Петров', role: 'REQUESTER' },
} as TicketDto;

const comment = (id: number, createdAt = AT) => ({ id, createdAt, body: `c${id}` }) as CommentDto;

const history = (commentId: number | null): StatusHistoryDto => ({
  id: 3,
  fromStatus: 'NEW',
  toStatus: 'IN_PROGRESS',
  changedBy: AUTHOR,
  changedAt: AT,
  comment: commentId === null ? null : 'Беру в работу',
  commentId,
});

const event = (patch: Partial<TicketEventDto>): TicketEventDto => ({
  id: 4,
  type: 'ESCALATED',
  actor: null,
  oldValue: null,
  newValue: null,
  createdAt: AT,
  ...patch,
});

describe('buildFeed', () => {
  it('orders equal times as created, status, event, comment', () => {
    const feed = buildFeed(TICKET, [comment(9), comment(8)], [history(null)], [event({})]);

    expect(feed.map((item) => item.key)).toEqual([
      'created',
      'status-3',
      'event-4',
      'comment-8',
      'comment-9',
    ]);
  });

  it('sorts by time first', () => {
    const feed = buildFeed(TICKET, [comment(8, '2026-06-17T15:00:00Z')], [], []);

    expect(feed.map((item) => item.key)).toEqual(['comment-8', 'created']);
  });

  it('shows a status comment only inside the status item', () => {
    const feed = buildFeed(TICKET, [comment(8)], [history(8)], []);

    expect(feed.map((item) => item.kind)).toEqual(['created', 'status']);
    expect(feed[1]).toMatchObject({
      text: 'Елена Павлова: статус «Новая» изменен на «В работе»',
      note: 'Беру в работу',
    });
  });

  it('filters comments and history', () => {
    const feed = buildFeed(TICKET, [comment(8)], [history(null)], [event({})]);

    expect(filterFeed(feed, 'all')).toHaveLength(4);
    expect(filterFeed(feed, 'comments').map((item) => item.kind)).toEqual(['comment']);
    expect(filterFeed(feed, 'history').map((item) => item.kind)).toEqual(['created', 'status', 'event']);
  });
});

describe('eventText', () => {
  it('prefixes the actor and translates priorities', () => {
    const text = eventText(
      event({ type: 'PRIORITY_CHANGED', actor: AUTHOR, oldValue: 'LOW', newValue: 'HIGH' }),
    );

    expect(text).toBe('Елена Павлова: Приоритет изменен. Было: Низкий. Стало: Высокий.');
  });

  it('names missing values', () => {
    expect(eventText(event({ type: 'ASSIGNEE_CHANGED', newValue: 'Сергей Морозов' }))).toBe(
      'Исполнитель изменен. Было: Не назначен. Стало: Сергей Морозов.',
    );
    expect(eventText(event({ type: 'ROUTING_FAILED' }))).toBe(
      'Автоназначение не выполнено: нет подходящего исполнителя',
    );
  });

  it('names the SLA target and picks an icon', () => {
    expect(eventText(event({ type: 'SLA_WARNING', newValue: 'RESPONSE' }))).toBe('Срок реакции под угрозой');
    expect(eventText(event({ type: 'SLA_BREACHED', newValue: 'RESOLUTION' }))).toBe('Срок решения нарушен');
    expect(eventIcon('ROUTING_FAILED')).toBe('person_off');
  });
});
