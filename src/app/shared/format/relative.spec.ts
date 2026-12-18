import { formatDateTime, formatDayTime, formatDue, formatRelative } from './relative';

const NOW = new Date('2026-06-10T12:00:00Z');

function shifted(minutes: number): string {
  return new Date(NOW.getTime() + minutes * 60_000).toISOString();
}

describe('formatRelative', () => {
  it.each([
    [0, 'только что'],
    [-0.5, 'только что'],
    [0.5, 'только что'],
    [-59, '59 минут назад'],
    [59, 'через 59 минут'],
    [-60, '1 час назад'],
    [60, 'через 1 час'],
    [-1439, '23 часа назад'],
    [1439, 'через 23 часа'],
    [-1440, 'вчера'],
    [1440, 'завтра'],
    [4320, 'через 3 дня'],
  ])('formats an offset of %d minutes as "%s"', (minutes, expected) => {
    expect(formatRelative(shifted(minutes), NOW)).toBe(expected);
  });
});

describe('formatDue', () => {
  it.each([
    [0, 'через 0 мин'],
    [59, 'через 59 мин'],
    [60, 'через 1 ч'],
    [1439, 'через 23 ч 59 мин'],
    [1440, 'через 1 д'],
    [-35, 'просрочено на 35 мин'],
    [-1440, 'просрочено на 1 д'],
  ])('formats an offset of %i minutes as "%s"', (minutes, expected) => {
    expect(formatDue(shifted(minutes), NOW)).toBe(expected);
  });
});

describe('date formats', () => {
  const iso = new Date(2026, 0, 5, 9, 7).toISOString();

  it('formats day and time in the local zone', () => {
    expect(formatDayTime(iso)).toBe('05.01 09:07');
    expect(formatDateTime(iso)).toBe('05.01.2026 09:07');
  });
});
