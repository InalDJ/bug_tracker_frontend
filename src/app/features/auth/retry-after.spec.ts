import { retryAfterSeconds } from './retry-after';

describe('retryAfterSeconds', () => {
  const now = Date.parse('2026-06-09T12:00:00Z');

  it('reads delta-seconds', () => {
    expect(retryAfterSeconds('540', now)).toBe(540);
  });

  it('reads an HTTP-date', () => {
    expect(retryAfterSeconds(new Date(now + 120_000).toUTCString(), now)).toBe(120);
  });

  it('returns null for a missing or unreadable value', () => {
    expect(retryAfterSeconds('abc', now)).toBeNull();
    expect(retryAfterSeconds(null, now)).toBeNull();
  });

  it('never goes below zero', () => {
    expect(retryAfterSeconds('-5', now)).toBe(0);
    expect(retryAfterSeconds(new Date(now - 60_000).toUTCString(), now)).toBe(0);
  });
});
