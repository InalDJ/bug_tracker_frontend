import { fromIsoDate } from '@core/api/http-params';

import { mockStore } from '../db';
import { seedAdminDemo } from './admin-demo';
import { buildDemoData } from './demo-tickets';

const NOW = new Date(2026, 5, 10, 15, 0);

describe('admin demo seed', () => {
  beforeAll(() => {
    mockStore.reset(false);
    const db = mockStore.db();
    buildDemoData(db, NOW);
    seedAdminDemo(db, NOW);
  });

  afterAll(() => mockStore.reset(false));

  it('has valid sorted calendar exceptions with a working Saturday', () => {
    const { exceptions } = mockStore.db();
    const dates = exceptions.map((item) => item.date);

    expect(dates.every((date) => fromIsoDate(date) !== null)).toBe(true);
    expect(dates).toEqual([...dates].sort());
    expect(exceptions.filter((item) => item.working).map((item) => item.date)).toEqual(['2026-11-07']);
  });

  it('has chronological security events in the past', () => {
    const times = mockStore.db().securityEvents.map((event) => Date.parse(event.createdAt));

    expect(times).toHaveLength(12);
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(times.every((time) => time < NOW.getTime())).toBe(true);
  });

  it('has sent, pending and failed emails', () => {
    const { outbox } = mockStore.db();
    const count = (status: string): number => outbox.filter((item) => item.status === status).length;

    expect([count('SENT'), count('PENDING'), count('FAILED')]).toEqual([3, 1, 2]);
  });

  it('does not leak passwords', () => {
    const db = mockStore.db();
    const texts = [...db.securityEvents.map((e) => e.details), ...db.outbox.map((e) => e.lastError)];

    expect(texts.some((text) => text?.includes('Demo2026'))).toBe(false);
  });
});
