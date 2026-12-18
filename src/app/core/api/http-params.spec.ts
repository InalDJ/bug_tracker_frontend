import { fromIsoDate, toHttpParams, toIsoDate } from './http-params';

describe('toHttpParams', () => {
  it('repeats the key for arrays', () => {
    const params = toHttpParams({ status: ['NEW', 'RESOLVED'] });
    expect(params.getAll('status')).toEqual(['NEW', 'RESOLVED']);
    expect(params.toString()).toBe('status=NEW&status=RESOLVED');
  });

  it('skips undefined, null, empty strings and empty arrays', () => {
    const params = toHttpParams({ a: undefined, b: null, c: '', d: [], e: 'x' });
    expect(params.keys()).toEqual(['e']);
  });

  it('serialises booleans and numbers, keeping false and 0', () => {
    const params = toHttpParams({ mine: true, overdue: false, page: 0 });
    expect(params.get('mine')).toBe('true');
    expect(params.get('overdue')).toBe('false');
    expect(params.get('page')).toBe('0');
  });
});

describe('toIsoDate', () => {
  it('uses local date parts right after midnight', () => {
    expect(toIsoDate(new Date(2026, 0, 1, 0, 0, 0))).toBe('2026-01-01');
  });

  it('uses local date parts right before midnight', () => {
    expect(toIsoDate(new Date(2026, 11, 31, 23, 59, 59))).toBe('2026-12-31');
  });
});

describe('fromIsoDate', () => {
  it('parses a local date', () => {
    expect(fromIsoDate('2026-06-09')).toEqual(new Date(2026, 5, 9));
  });

  it.each([null, '', '2026-6-9', '09.06.2026', '2026-06-09T00:00:00Z', '2026-02-31', '2026-13-01'])(
    'rejects %s',
    (value) => {
      expect(fromIsoDate(value)).toBeNull();
    },
  );
});
