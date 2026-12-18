import { formatBytes } from './bytes';

describe('formatBytes', () => {
  it.each([
    [0, '0 Б'],
    [1023, '1023 Б'],
    [1024, '1 КБ'],
    [1536, '2 КБ'],
    [1024 * 1024, '1 МБ'],
    [1.5 * 1024 * 1024, '1,5 МБ'],
    [10 * 1024 * 1024, '10 МБ'],
  ])('formats %d as "%s"', (bytes, expected) => {
    expect(formatBytes(bytes)).toBe(expected);
  });
});
