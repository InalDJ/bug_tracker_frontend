import type { CalendarExceptionDto, WorkDayDto } from '@core/api/admin-models';

import { intervalsFor } from './working-time';

const DAY_LIMIT = 3660;
const dayOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const nextDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);

/** Момент автозакрытия по plan_backend 10. */
export function autoCloseAt(
  resolvedAt: Date,
  days: number,
  schedule: WorkDayDto[],
  exceptions: CalendarExceptionDto[],
): Date {
  const t0 = resolvedAt.getTime();
  let start: number | null = null;
  let day = dayOf(resolvedAt);
  for (let i = 0; i < DAY_LIMIT && start === null; i++, day = nextDay(day)) {
    const iv = intervalsFor(day, schedule, exceptions).find((x) => x.to > t0);
    if (iv) start = Math.max(t0, iv.from);
  }
  if (start === null) throw new Error('Рабочий календарь не содержит рабочего времени');
  const s = new Date(start);
  let d = dayOf(s);
  for (let n = 0; n < days; n++) {
    let guard = 0;
    do {
      d = nextDay(d);
    } while (intervalsFor(d, schedule, exceptions).length === 0 && ++guard < DAY_LIMIT);
  }
  const ivs = intervalsFor(d, schedule, exceptions);
  const wanted = new Date(
    d.getFullYear(),
    d.getMonth(),
    d.getDate(),
    s.getHours(),
    s.getMinutes(),
    s.getSeconds(),
  ).getTime();
  return new Date(Math.min(Math.max(wanted, ivs[0]!.from), ivs[ivs.length - 1]!.to));
}
