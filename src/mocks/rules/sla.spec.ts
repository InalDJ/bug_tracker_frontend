import type { TicketStatus } from '@core/api/models';

import { MockTicket, mockStore } from '../db';
import { breachMarks, effectiveMinutes, recordFirstResponse, slaBrief, slaState } from './sla';

function at(time: string): Date {
  return new Date(`2026-06-08T${time}:00Z`);
}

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
    categoryId: null,
    requesterId: 7,
    assigneeId: null,
    groupId: null,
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

const answered = { status: 'IN_PROGRESS' as TicketStatus, firstResponseAt: '2026-06-08T09:00:00Z' };

describe('effectiveMinutes', () => {
  beforeEach(() => mockStore.reset(false));

  it.each([
    ['own category values', 3, { response: 240, resolution: 1440 }],
    ['inherited parent values', 9, { response: 120, resolution: 480 }],
    ['defaults without a category', null, { response: 1440, resolution: 2400 }],
  ])('takes %s', (_name, categoryId, expected) => {
    expect(effectiveMinutes(mockStore.db(), categoryId, 'MEDIUM')).toEqual(expected);
  });

  it('applies the priority factor with rounding and a minimum of one minute', () => {
    const db = mockStore.db();
    db.settings.priorityFactors.HIGH = 0.333;
    db.settings.priorityFactors.CRITICAL = 0.0001;

    expect(effectiveMinutes(db, 9, 'HIGH')).toEqual({ response: 40, resolution: 160 });
    expect(effectiveMinutes(db, 9, 'CRITICAL')).toEqual({ response: 1, resolution: 1 });
  });
});

describe('sla state', () => {
  it.each([
    ['OK', ticket(), '09:00'],
    ['WARNING', ticket(), '10:30'],
    ['WARNING', ticket(answered), '14:30'],
    ['BREACHED', ticket(), '11:00'],
    ['BREACHED', ticket(answered), '16:00'],
    ['BREACHED', ticket({ status: 'RESOLVED', resolutionBreachedAt: '2026-06-08T16:00:00Z' }), '17:00'],
    ['MET', ticket({ status: 'RESOLVED' }), '17:00'],
    ['MET', ticket({ status: 'CLOSED' }), '17:00'],
    ['NOT_APPLICABLE', ticket({ status: 'CANCELLED', responseBreachedAt: '2026-06-08T11:00:00Z' }), '17:00'],
  ])('is %s', (expected, t, time) => {
    expect(slaState(t, at(time))).toBe(expected);
  });

  it('derives breach marks only for active tickets', () => {
    expect(breachMarks(ticket(), at('17:00'))).toEqual({
      responseBreachedAt: '2026-06-08T11:00:00Z',
      resolutionBreachedAt: '2026-06-08T16:00:00Z',
    });
    expect(breachMarks(ticket({ status: 'RESOLVED' }), at('17:00'))).toEqual({
      responseBreachedAt: null,
      resolutionBreachedAt: null,
    });
  });

  it('switches the active target after the first response', () => {
    expect(slaBrief(ticket(), at('09:00'))).toMatchObject({
      activeTarget: 'RESPONSE',
      activeDueAt: '2026-06-08T11:00:00Z',
    });
    expect(slaBrief(ticket(answered), at('09:30'))).toMatchObject({
      activeTarget: 'RESOLUTION',
      activeDueAt: '2026-06-08T16:00:00Z',
    });
    expect(slaBrief(ticket({ status: 'CLOSED' }), at('09:30'))).toMatchObject({
      activeTarget: null,
      activeDueAt: null,
    });
  });
});

describe('recordFirstResponse', () => {
  beforeEach(() => mockStore.reset(false));

  function user(id: number) {
    return mockStore.db().users.find((item) => item.id === id)!;
  }

  it('marks a late staff response as a breach and keeps the first one', () => {
    const t = ticket();

    recordFirstResponse(t, user(2), at('12:00'));
    recordFirstResponse(t, user(2), at('13:00'));

    expect(t.firstResponseAt).toBe('2026-06-08T12:00:00Z');
    expect(t.responseBreachedAt).toBe('2026-06-08T11:00:00Z');
  });

  it('ignores the requester', () => {
    const t = ticket();

    recordFirstResponse(t, user(7), at('09:00'));

    expect(t.firstResponseAt).toBeNull();
  });
});
