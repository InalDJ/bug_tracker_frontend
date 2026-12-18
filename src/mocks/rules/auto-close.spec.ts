import type { CalendarExceptionDto, WorkDayDto } from '@core/api/admin-models';

import { autoCloseAt } from './auto-close';

const SCHEDULE = [1, 2, 3, 4, 5].map(
  (dayOfWeek) =>
    ({
      dayOfWeek,
      working: true,
      startTime: '09:00',
      endTime: '18:00',
      breakStart: '13:00',
      breakEnd: '14:00',
    }) as WorkDayDto,
);

/** Июнь 2026: 1-е число - понедельник. */
const june = (day: number, hours: number, minutes = 0) => new Date(2026, 5, day, hours, minutes);

describe('autoCloseAt', () => {
  it.each([
    ['Monday 11:00 + 3', june(1, 11), 3, june(4, 11)],
    ['Friday 17:00 + 3', june(5, 17), 3, june(10, 17)],
    ['Saturday 10:00 + 1', june(6, 10), 1, june(9, 9)],
    ['a break moves the start to 14:00', june(1, 13, 30), 1, june(2, 14)],
  ])('%s', (_, resolvedAt, days, expected) => {
    expect(autoCloseAt(resolvedAt, days, SCHEDULE, [])).toEqual(expected);
  });

  it('skips a holiday', () => {
    const holiday = { date: '2026-06-02', working: false } as CalendarExceptionDto;

    expect(autoCloseAt(june(1, 11), 3, SCHEDULE, [holiday])).toEqual(june(5, 11));
  });
});
