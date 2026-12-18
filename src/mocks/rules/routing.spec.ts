import { MockDb, MockTicket, mockStore } from '../db';
import { route } from './routing';

const NOW = new Date('2026-06-08T12:00:00Z');
const EXEC_WS = 4;
const SECOND = 11;

function ticket(overrides: Partial<MockTicket> = {}): MockTicket {
  return {
    id: 100,
    number: '20260608-0001',
    title: 'Тема',
    description: 'Описание',
    status: 'NEW',
    priority: 'MEDIUM',
    impact: null,
    urgency: null,
    categoryId: 10,
    requesterId: 7,
    assigneeId: null,
    groupId: null,
    resolution: null,
    createdAt: '2026-06-08T11:59:00Z',
    updatedAt: '2026-06-08T11:59:00Z',
    resolvedAt: null,
    closedAt: null,
    autoCloseAt: null,
    firstResponseAt: null,
    responseWarningAt: '2026-06-08T13:00:00Z',
    responseDueAt: '2026-06-08T14:00:00Z',
    resolutionWarningAt: '2026-06-09T10:00:00Z',
    resolutionDueAt: '2026-06-09T12:00:00Z',
    responseBreachedAt: null,
    resolutionBreachedAt: null,
    rating: null,
    version: 0,
    ...overrides,
  };
}

function user(db: MockDb, id: number) {
  return db.users.find((item) => item.id === id)!;
}

function addSecondExecutor(db: MockDb): void {
  db.users.push({ ...user(db, EXEC_WS), id: SECOND, username: 'exec.ws2', groupIds: [2] });
}

describe('route', () => {
  let db: MockDb;

  beforeEach(() => {
    mockStore.reset(false);
    db = mockStore.db();
  });

  it('fails without a category', () => {
    const t = ticket({ categoryId: null });

    route(db, t, NOW);

    expect(t.assigneeId).toBeNull();
    expect(db.events).toEqual([
      expect.objectContaining({
        type: 'ROUTING_FAILED',
        newValue: 'Не указана категория',
        createdAt: t.createdAt,
      }),
    ]);
  });

  it('uses the parent group for a subcategory and updates lastAssignedAt', () => {
    const t = ticket();

    route(db, t, NOW);

    expect(t).toMatchObject({ assigneeId: EXEC_WS, groupId: 2 });
    expect(user(db, EXEC_WS).lastAssignedAt).toBe('2026-06-08T12:00:00Z');
    expect(db.events[0]).toMatchObject({
      type: 'AUTO_ASSIGNED',
      actorId: null,
      newValue: 'Сергей Морозов (Рабочие станции)',
    });
  });

  it('prefers the least loaded executor', () => {
    addSecondExecutor(db);
    db.tickets.push(ticket({ id: 1, status: 'IN_PROGRESS', assigneeId: EXEC_WS }));
    const t = ticket();

    route(db, t, NOW);

    expect(t.assigneeId).toBe(SECOND);
  });

  it('breaks a tie by lastAssignedAt with never assigned first', () => {
    addSecondExecutor(db);
    user(db, EXEC_WS).lastAssignedAt = '2026-06-01T09:00:00Z';
    const t = ticket();

    route(db, t, NOW);

    expect(t.assigneeId).toBe(SECOND);
  });

  it('breaks a full tie by id', () => {
    addSecondExecutor(db);
    const t = ticket();

    route(db, t, NOW);

    expect(t.assigneeId).toBe(EXEC_WS);
  });

  it('fails when everyone is at the maximum', () => {
    db.settings.maxAssignmentsPerExecutor = 1;
    db.tickets.push(ticket({ id: 1, assigneeId: EXEC_WS }));
    const t = ticket();

    route(db, t, NOW);

    expect(t.assigneeId).toBeNull();
    expect(db.events[0]).toMatchObject({ type: 'ROUTING_FAILED', newValue: 'Нет доступных исполнителей' });
  });

  it('skips an inactive executor', () => {
    addSecondExecutor(db);
    user(db, EXEC_WS).active = false;
    const t = ticket();

    route(db, t, NOW);

    expect(t.assigneeId).toBe(SECOND);
  });
});
