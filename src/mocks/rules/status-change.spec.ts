import type { TicketStatus } from '@core/api/models';

import { hdMock } from '../control';
import { MockDb, MockTicket, mockStore } from '../db';
import type { MockUser } from '../seed/users';
import { toIsoDateTime } from '../time';
import { changeStatus, checkVersion } from './status-change';

describe('mock status change', () => {
  const now = new Date(2026, 5, 1, 11, 0);
  const at = toIsoDateTime(now);
  const later = toIsoDateTime(new Date(2026, 5, 30, 18, 0));
  const earlier = toIsoDateTime(new Date(2026, 4, 25, 10, 0));
  let db: MockDb;

  beforeEach(() => {
    hdMock.reset(false);
    db = mockStore.db();
  });

  function user(username: string): MockUser {
    const found = db.users.find((candidate) => candidate.username === username);
    if (!found) {
      throw new Error(`No user "${username}" in the seed`);
    }
    return found;
  }

  function ticket(status: TicketStatus, overrides: Partial<MockTicket> = {}): MockTicket {
    const item: MockTicket = {
      id: 1,
      number: 'HD-1',
      title: 'Нет сети',
      description: 'Пропал доступ',
      status,
      priority: 'MEDIUM',
      impact: null,
      urgency: null,
      categoryId: null,
      requesterId: user('user').id,
      assigneeId: null,
      groupId: null,
      resolution: null,
      createdAt: earlier,
      updatedAt: earlier,
      resolvedAt: null,
      closedAt: null,
      autoCloseAt: null,
      firstResponseAt: null,
      responseDueAt: later,
      responseWarningAt: later,
      resolutionDueAt: later,
      resolutionWarningAt: later,
      responseBreachedAt: null,
      resolutionBreachedAt: null,
      rating: null,
      version: 0,
      ...overrides,
    };
    db.tickets.push(item);
    return item;
  }

  function run(
    t: MockTicket,
    username: string,
    status: TicketStatus,
    texts: { comment?: string; resolution?: string } = {},
  ): void {
    changeStatus(db, t, user(username), { status, ...texts }, now);
  }

  function expectProblem(action: () => void, status: number, code: string): void {
    expect(action).toThrow(expect.objectContaining({ status, code }));
  }

  it('accepts a new ticket and assigns the operator', () => {
    const t = ticket('NEW');

    run(t, 'operator', 'IN_PROGRESS');

    const operator = user('operator');
    expect(t).toMatchObject({
      status: 'IN_PROGRESS',
      assigneeId: operator.id,
      firstResponseAt: at,
      updatedAt: at,
      version: 1,
    });
    expect(operator.lastAssignedAt).toBe(at);
    expect(db.history).toMatchObject([{ fromStatus: 'NEW', toStatus: 'IN_PROGRESS', commentId: null }]);
    expect(db.events).toMatchObject([
      { type: 'ASSIGNEE_CHANGED', actorId: operator.id, oldValue: null, newValue: operator.fullName },
    ]);
  });

  it('does not assign the admin on accept', () => {
    const t = ticket('NEW');

    run(t, 'admin', 'IN_PROGRESS');

    expect(t.assigneeId).toBeNull();
    expect(db.events).toEqual([]);
  });

  it('lets the owner cancel a new ticket without a reason', () => {
    const t = ticket('NEW');

    run(t, 'user', 'CANCELLED');

    expect(t.status).toBe('CANCELLED');
    expect(db.comments).toEqual([]);
  });

  it('asks the requester with a public comment referenced by the history', () => {
    const t = ticket('IN_PROGRESS');

    run(t, 'operator', 'AWAITING_REQUESTER', { comment: 'Уточните' });

    expect(t.status).toBe('AWAITING_REQUESTER');
    expect(db.comments).toMatchObject([{ body: 'Уточните', internal: false }]);
    expect(db.history[0]?.commentId).toBe(db.comments[0]?.id);
  });

  it('resolves in time', () => {
    const t = ticket('IN_PROGRESS');

    run(t, 'operator', 'RESOLVED', { resolution: 'Заменили кабель' });

    expect(t).toMatchObject({
      status: 'RESOLVED',
      resolution: 'Заменили кабель',
      resolvedAt: at,
      resolutionBreachedAt: null,
    });
    expect(t.autoCloseAt).not.toBeNull();
  });

  it('marks a late resolution', () => {
    const t = ticket('IN_PROGRESS', { resolutionDueAt: earlier });

    run(t, 'operator', 'RESOLVED', { resolution: 'Готово' });

    expect(t.resolutionBreachedAt).toBe(earlier);
  });

  it('cancels a ticket in progress with a reason', () => {
    const t = ticket('IN_PROGRESS');

    run(t, 'operator', 'CANCELLED', { comment: 'Дубликат' });

    expect(t.status).toBe('CANCELLED');
  });

  it('resumes the work', () => {
    const t = ticket('AWAITING_REQUESTER');

    run(t, 'operator', 'IN_PROGRESS');

    expect(t.status).toBe('IN_PROGRESS');
    expect(t.assigneeId).toBeNull();
  });

  it('closes a resolved ticket', () => {
    const t = ticket('RESOLVED', { resolution: 'Готово', resolvedAt: earlier, autoCloseAt: later });

    run(t, 'user', 'CLOSED');

    expect(t).toMatchObject({ status: 'CLOSED', closedAt: at, autoCloseAt: null, firstResponseAt: null });
  });

  it('reopens, keeping the resolution and the breach mark', () => {
    const t = ticket('RESOLVED', {
      resolution: 'Готово',
      resolvedAt: earlier,
      autoCloseAt: later,
      resolutionBreachedAt: earlier,
    });

    run(t, 'user', 'IN_PROGRESS', { comment: 'Не помогло' });

    expect(t).toMatchObject({
      status: 'IN_PROGRESS',
      resolution: 'Готово',
      resolvedAt: null,
      autoCloseAt: null,
      resolutionBreachedAt: earlier,
    });
  });

  it.each([
    ['IN_PROGRESS', 'AWAITING_REQUESTER', 'operator'],
    ['NEW', 'CANCELLED', 'operator'],
    ['IN_PROGRESS', 'CANCELLED', 'admin'],
    ['RESOLVED', 'IN_PROGRESS', 'user'],
  ] as const)('requires a comment for %s -> %s', (from, to, username) => {
    const t = ticket(from);

    expectProblem(() => run(t, username, to, { comment: '  ' }), 422, 'COMMENT_REQUIRED');
    expect(t.version).toBe(0);
  });

  it('requires a resolution', () => {
    const t = ticket('IN_PROGRESS');

    expectProblem(() => run(t, 'operator', 'RESOLVED', { resolution: ' ' }), 422, 'RESOLUTION_REQUIRED');
  });

  it('answers 422 for an impossible transition and 403 for a forbidden one', () => {
    const t = ticket('NEW');

    expectProblem(() => run(t, 'user', 'CLOSED'), 422, 'INVALID_STATUS_TRANSITION');
    expectProblem(() => run(t, 'user', 'IN_PROGRESS'), 403, 'FORBIDDEN');
  });

  it('limits the text length', () => {
    const t = ticket('IN_PROGRESS');

    expectProblem(
      () => run(t, 'operator', 'AWAITING_REQUESTER', { comment: 'а'.repeat(4001) }),
      400,
      'VALIDATION_FAILED',
    );
  });

  it('checks the version', () => {
    const t = ticket('NEW');

    expect(() => checkVersion(t, undefined)).not.toThrow();
    expect(() => checkVersion(t, 0)).not.toThrow();
    expectProblem(() => checkVersion(t, 1), 409, 'VERSION_CONFLICT');
    expectProblem(() => checkVersion(t, '0'), 400, 'MALFORMED_REQUEST');
  });
});
