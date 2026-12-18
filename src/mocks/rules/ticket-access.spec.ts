import type { TicketStatus } from '@core/api/models';

import { MockTicket, mockStore } from '../db';
import { allowedTransitionsFor, canSee, permissionsFor, requireVisible } from './ticket-access';

const ADMIN = 1;
const OPERATOR = 2;
const EXEC_NET = 3;
const EXEC_WS = 4;
const ANALYST = 6;
const OWNER = 7;
const OTHER = 8;

function ticket(overrides: Partial<MockTicket> = {}): MockTicket {
  return {
    id: 1,
    number: '20260608-0001',
    title: 'Тема',
    description: 'Описание',
    status: 'NEW',
    priority: 'MEDIUM',
    impact: null,
    urgency: null,
    categoryId: 3,
    requesterId: OWNER,
    assigneeId: EXEC_NET,
    groupId: 1,
    resolution: null,
    createdAt: '2026-06-08T08:00:00Z',
    updatedAt: '2026-06-08T08:00:00Z',
    resolvedAt: null,
    closedAt: null,
    autoCloseAt: null,
    firstResponseAt: null,
    responseWarningAt: '2026-06-08T10:00:00Z',
    responseDueAt: '2026-06-08T11:00:00Z',
    resolutionWarningAt: '2026-06-08T14:00:00Z',
    resolutionDueAt: '2026-06-08T16:00:00Z',
    responseBreachedAt: null,
    resolutionBreachedAt: null,
    rating: null,
    version: 0,
    ...overrides,
  };
}

function user(id: number) {
  return mockStore.db().users.find((item) => item.id === id)!;
}

describe('ticket access', () => {
  beforeEach(() => mockStore.reset(false));

  it.each([
    [OWNER, true],
    [OTHER, false],
    [OPERATOR, true],
    [ADMIN, true],
    [EXEC_NET, true],
    [EXEC_WS, false],
    [ANALYST, false],
  ])('visibility of user %i is %s', (id, expected) => {
    expect(canSee(user(id), ticket())).toBe(expected);
  });

  it('lets an executor see tickets of the group and own requests', () => {
    expect(canSee(user(EXEC_WS), ticket({ groupId: 2, assigneeId: null }))).toBe(true);
    expect(canSee(user(EXEC_WS), ticket({ requesterId: EXEC_WS }))).toBe(true);
  });

  it('distinguishes a missing ticket from an invisible one', () => {
    const db = mockStore.db();
    db.tickets.push(ticket());

    expect(() => requireVisible(db, user(OWNER), '2')).toThrow(expect.objectContaining({ status: 404 }));
    expect(() => requireVisible(db, user(OTHER), '1')).toThrow(expect.objectContaining({ status: 403 }));
    expect(requireVisible(db, user(OWNER), '1').id).toBe(1);
  });

  it('grants permissions in an open ticket and none in a closed one', () => {
    expect(permissionsFor(user(ADMIN), ticket())).toEqual({
      canComment: true,
      canCommentInternal: true,
      canAssign: true,
      canClassify: true,
      canRate: false,
      canAttach: true,
      canEscalate: true,
    });
    expect(permissionsFor(user(OWNER), ticket())).toMatchObject({
      canComment: true,
      canCommentInternal: false,
      canAssign: false,
    });
    expect(Object.values(permissionsFor(user(ADMIN), ticket({ status: 'CLOSED' })))).not.toContain(true);
    expect(permissionsFor(user(OWNER), ticket({ status: 'CLOSED' })).canRate).toBe(true);
  });

  const manager: Record<TicketStatus, TicketStatus[]> = {
    NEW: ['IN_PROGRESS', 'CANCELLED'],
    IN_PROGRESS: ['AWAITING_REQUESTER', 'RESOLVED', 'CANCELLED'],
    AWAITING_REQUESTER: ['IN_PROGRESS'],
    RESOLVED: ['IN_PROGRESS', 'CLOSED'],
    CLOSED: [],
    CANCELLED: [],
  };

  it.each<[string, number, Record<TicketStatus, TicketStatus[]>]>([
    [
      'requester owner',
      OWNER,
      {
        NEW: ['CANCELLED'],
        IN_PROGRESS: [],
        AWAITING_REQUESTER: [],
        RESOLVED: ['IN_PROGRESS', 'CLOSED'],
        CLOSED: [],
        CANCELLED: [],
      },
    ],
    [
      'other requester',
      OTHER,
      { NEW: [], IN_PROGRESS: [], AWAITING_REQUESTER: [], RESOLVED: [], CLOSED: [], CANCELLED: [] },
    ],
    ['operator', OPERATOR, manager],
    ['admin', ADMIN, manager],
    [
      'executor',
      EXEC_NET,
      {
        NEW: ['IN_PROGRESS'],
        IN_PROGRESS: ['AWAITING_REQUESTER', 'RESOLVED'],
        AWAITING_REQUESTER: ['IN_PROGRESS'],
        RESOLVED: [],
        CLOSED: [],
        CANCELLED: [],
      },
    ],
  ])('lists transitions for %s', (_name, id, expected) => {
    for (const [status, transitions] of Object.entries(expected) as [TicketStatus, TicketStatus[]][]) {
      expect(allowedTransitionsFor(user(id), ticket({ status }))).toEqual(transitions);
    }
  });
});
