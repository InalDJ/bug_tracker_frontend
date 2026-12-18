import { SEED_FLAG_KEY, demoSeedEnabled, load, mockStore } from './db';

describe('mock db load', () => {
  it.each(['{broken', 'null', '{}'])('drops the corrupted state %s', (raw) => {
    sessionStorage.setItem('hd.mock.db.v4', raw);

    expect(load()).toBeNull();
    expect(sessionStorage.getItem('hd.mock.db.v4')).toBeNull();
  });
});

describe('mock db seed', () => {
  it('has settings, a week schedule and no tickets without demo data', () => {
    mockStore.reset(false);
    const db = mockStore.db();

    expect(db.settings.slaWarningThresholdPercent).toBe(80);
    expect(db.schedule).toHaveLength(7);
    expect(db.tickets).toEqual([]);
    expect(sessionStorage.getItem('hd.mock.db.v4')).not.toBeNull();
  });

  it('has no notifications without demo data', () => {
    mockStore.reset(false);

    expect(mockStore.db().notifications).toEqual([]);
  });

  it('adds demo notifications without e-mails on request', () => {
    mockStore.reset(true);
    const db = mockStore.db();
    const idOf = (username: string) => db.users.find((user) => user.username === username)?.id;
    const rowsOf = (username: string) => db.notifications.filter((item) => item.userId === idOf(username));

    expect(rowsOf('operator')).toHaveLength(db.tickets.length + 1);
    for (const username of ['analyst', 'newbie', 'blocked']) {
      expect(rowsOf(username), username).toEqual([]);
    }
    expect(db.notifications.every((item) => db.users.some((user) => user.id === item.userId))).toBe(true);
    expect(db.notifications.every((item) => Date.parse(item.createdAt) <= Date.now())).toBe(true);
    expect(db.outbox).toHaveLength(6);

    mockStore.reset(false);
  });

  it('has templates but no admin demo data without demo data', () => {
    mockStore.reset(false);
    const db = mockStore.db();

    expect(db.templates).toHaveLength(13);
    expect(db.exceptions).toEqual([]);
    expect(db.securityEvents).toEqual([]);
    expect(db.outbox).toEqual([]);
  });

  it('adds admin demo data on request', () => {
    mockStore.reset(true);
    const db = mockStore.db();
    const year = String(new Date().getFullYear());

    expect(db.exceptions.length).toBeGreaterThan(0);
    expect(db.exceptions.every((item) => item.date.startsWith(year))).toBe(true);
    expect(db.securityEvents).toHaveLength(12);
    expect(db.outbox).toHaveLength(6);
    expect(db.outbox.filter((item) => item.status === 'FAILED')).toHaveLength(2);

    mockStore.reset(false);
  });

  it('adds demo tickets on request', () => {
    mockStore.reset(true);

    expect(mockStore.db().tickets).toHaveLength(30);

    mockStore.reset(false);
  });

  it('follows the seed flag', () => {
    try {
      localStorage.setItem(SEED_FLAG_KEY, 'empty');
      expect(demoSeedEnabled()).toBe(false);

      localStorage.removeItem(SEED_FLAG_KEY);
      expect(demoSeedEnabled()).toBe(true);
    } finally {
      localStorage.setItem(SEED_FLAG_KEY, 'empty');
    }
  });
});
