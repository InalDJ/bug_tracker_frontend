import { formatDuration, formatHours } from './duration';

describe('formatDuration', () => {
  it.each([
    [0, '0 мин'],
    [35, '35 мин'],
    [59, '59 мин'],
    [60, '1 ч'],
    [80, '1 ч 20 мин'],
    [1439, '23 ч 59 мин'],
    [1440, '1 д'],
    [1499, '1 д'],
    [3060, '2 д 3 ч'],
  ])('formats %i minutes as "%s"', (minutes, expected) => {
    expect(formatDuration(minutes)).toBe(expected);
  });
});

describe('formatHours', () => {
  it('uses one decimal and a comma', () => {
    expect(formatHours(270)).toBe('4,5');
    expect(formatHours(0)).toBe('0,0');
  });

  it('shows a dash for null', () => {
    expect(formatHours(null)).toBe('-');
  });
});
