import type { CalendarExceptionDto } from '@core/api/admin-models';

import { SEED_SCHEDULE } from '../seed/reference';
import { addWorkingMinutes } from './working-time';

/** Июнь 2026: 1, 8 - понедельники, 5 - пятница, 6 - суббота. */
function june(day: number, hours: number, minutes = 0): Date {
  return new Date(2026, 5, day, hours, minutes);
}

function exception(date: string, working: boolean): CalendarExceptionDto {
  return {
    date,
    working,
    startTime: working ? '10:00' : null,
    endTime: working ? '15:00' : null,
    breakStart: null,
    breakEnd: null,
    description: null,
  };
}

describe('addWorkingMinutes', () => {
  it.each([
    ['inside an interval', june(8, 10), 60, june(8, 11)],
    ['across lunch', june(8, 12, 30), 60, june(8, 14, 30)],
    ['across the end of the day', june(8, 17, 30), 60, june(9, 9, 30)],
    ['across the weekend', june(5, 17), 120, june(8, 10)],
    ['from Saturday', june(6, 12), 60, june(8, 10)],
    ['from before opening', june(8, 7), 30, june(8, 9, 30)],
  ])('counts %s', (_name, start, minutes, expected) => {
    expect(addWorkingMinutes(start, minutes, SEED_SCHEDULE, [])).toEqual(expected);
  });

  it('skips a holiday on a weekday', () => {
    const result = addWorkingMinutes(june(8, 17, 30), 60, SEED_SCHEDULE, [exception('2026-06-09', false)]);

    expect(result).toEqual(june(10, 9, 30));
  });

  it('uses a working Saturday', () => {
    const result = addWorkingMinutes(june(5, 17, 30), 60, SEED_SCHEDULE, [exception('2026-06-06', true)]);

    expect(result).toEqual(june(6, 10, 30));
  });

  it('throws for an empty calendar', () => {
    expect(() => addWorkingMinutes(june(8, 10), 60, [], [])).toThrow();
  });
});
