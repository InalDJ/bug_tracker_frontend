import { vi } from 'vitest';

import {
  TicketDraft,
  clearTicketDrafts,
  readTicketDraft,
  removeTicketDraft,
  writeTicketDraft,
} from './ticket-draft-storage';

const draft = (patch: Partial<TicketDraft> = {}): TicketDraft => ({
  title: 'Не печатает плоттер',
  description: 'Полосы на листе',
  categoryId: 3,
  priority: 'HIGH',
  savedAt: new Date().toISOString(),
  ...patch,
});

describe('ticket draft storage', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('writes, reads and removes a draft', () => {
    const value = draft();

    expect(writeTicketDraft(1, value)).toBe(true);
    expect(readTicketDraft(1)).toEqual(value);

    removeTicketDraft(1);
    expect(readTicketDraft(1)).toBeNull();
  });

  it('restores an over-long title and description as they are', () => {
    const value = draft({ title: 'a'.repeat(300), description: 'b'.repeat(2500) });
    writeTicketDraft(1, value);

    expect(readTicketDraft(1)).toEqual(value);
  });

  it('keeps the drafts of different users apart', () => {
    writeTicketDraft(1, draft({ title: 'Первый' }));

    expect(readTicketDraft(2)).toBeNull();
    writeTicketDraft(2, draft({ title: 'Второй' }));
    expect(readTicketDraft(1)?.title).toBe('Первый');
    expect(readTicketDraft(2)?.title).toBe('Второй');
  });

  it.each([
    ['broken JSON', '{'],
    ['a wrong shape', JSON.stringify({ v: 1, title: 5 })],
    ['another version', JSON.stringify({ ...draft(), v: 2 })],
    ['an unknown priority', JSON.stringify({ v: 1, ...draft(), priority: 'URGENT' })],
    ['an expired date', JSON.stringify({ v: 1, ...draft({ savedAt: '2020-01-01T00:00:00Z' }) })],
  ])('drops %s', (_name, raw) => {
    localStorage.setItem('hd.ticketDraft.1', raw);

    expect(readTicketDraft(1)).toBeNull();
    expect(localStorage.getItem('hd.ticketDraft.1')).toBeNull();
  });

  it('clears only the draft keys', () => {
    localStorage.setItem('hd.accessToken', 'token');
    localStorage.setItem('hd.mock.seed', 'empty');
    writeTicketDraft(1, draft());
    writeTicketDraft(2, draft());

    clearTicketDrafts();

    expect(readTicketDraft(1)).toBeNull();
    expect(readTicketDraft(2)).toBeNull();
    expect(localStorage.getItem('hd.accessToken')).toBe('token');
    expect(localStorage.getItem('hd.mock.seed')).toBe('empty');
  });

  it('reports a failed write', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });

    expect(writeTicketDraft(1, draft())).toBe(false);
  });
});
