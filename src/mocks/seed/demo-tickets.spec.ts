import type { TicketStatus } from '@core/api/models';

import { MockDb, mockStore } from '../db';
import { slaState } from '../rules/sla';
import { buildDemoData } from './demo-tickets';

const NOW = new Date(2026, 5, 10, 15, 0);

describe('buildDemoData', () => {
  let db: MockDb;

  beforeEach(() => {
    mockStore.reset(false);
    db = mockStore.db();
    buildDemoData(db, NOW);
  });

  it('creates 30 tickets with unique numbers', () => {
    const numbers = db.tickets.map((t) => t.number);

    expect(db.tickets).toHaveLength(30);
    expect(new Set(numbers).size).toBe(30);
    for (const number of numbers) {
      expect(number).toMatch(/^\d{8}-\d{4}$/);
    }
  });

  it('has the planned number of tickets in every status', () => {
    const counts: Partial<Record<TicketStatus, number>> = {};
    for (const t of db.tickets) {
      counts[t.status] = (counts[t.status] ?? 0) + 1;
    }

    expect(counts).toEqual({
      NEW: 6,
      IN_PROGRESS: 9,
      AWAITING_REQUESTER: 4,
      RESOLVED: 4,
      CLOSED: 5,
      CANCELLED: 2,
    });
  });

  it('assigns only members of the ticket group', () => {
    for (const t of db.tickets.filter((item) => item.assigneeId !== null)) {
      const assignee = db.users.find((user) => user.id === t.assigneeId);

      expect(assignee?.groupIds).toContain(t.groupId);
    }
  });

  it('keeps the history consistent with the status', () => {
    for (const t of db.tickets) {
      const last = db.history.filter((row) => row.ticketId === t.id).at(-1);

      expect(last?.toStatus).toBe(t.status === 'NEW' ? undefined : t.status);
    }
  });

  it('guarantees warning and breached tickets', () => {
    const states = db.tickets.map((t) => slaState(t, NOW));

    expect(states.filter((state) => state === 'WARNING').length).toBeGreaterThanOrEqual(1);
    expect(states.filter((state) => state === 'BREACHED').length).toBeGreaterThanOrEqual(1);
  });

  it('has exactly one closed ticket resolved late', () => {
    const late = db.tickets.filter((t) => t.status === 'CLOSED' && t.resolutionBreachedAt !== null);

    expect(late).toHaveLength(1);
  });
});
