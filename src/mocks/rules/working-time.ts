import type { CalendarExceptionDto, WorkDayDto } from '@core/api/admin-models';
import { toIsoDate } from '@core/api/http-params';

interface Interval {
  from: number;
  to: number;
}

/** Рабочие интервалы суток в локальной временной зоне. */
export function intervalsFor(
  day: Date,
  schedule: WorkDayDto[],
  exceptions: CalendarExceptionDto[],
): Interval[] {
  const iso = toIsoDate(day);
  const dow = ((day.getDay() + 6) % 7) + 1; // ISO, 1 = понедельник
  const rule = exceptions.find((e) => e.date === iso) ?? schedule.find((d) => d.dayOfWeek === dow);
  if (!rule?.working || !rule.startTime || !rule.endTime) {
    return [];
  }
  const at = (hm: string): number => {
    const [h, m] = hm.split(':').map(Number);
    return new Date(day.getFullYear(), day.getMonth(), day.getDate(), h ?? 0, m ?? 0).getTime();
  };
  const start = at(rule.startTime);
  const end = at(rule.endTime);
  return rule.breakStart && rule.breakEnd
    ? [
        { from: start, to: at(rule.breakStart) },
        { from: at(rule.breakEnd), to: end },
      ]
    : [{ from: start, to: end }];
}

export function addWorkingMinutes(
  start: Date,
  minutes: number,
  schedule: WorkDayDto[],
  exceptions: CalendarExceptionDto[],
): Date {
  let remaining = minutes * 60_000;
  let t = start.getTime();
  let day = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  for (let i = 0; i < 3660; i++) {
    for (const iv of intervalsFor(day, schedule, exceptions)) {
      if (t >= iv.to) {
        continue;
      }
      const s = Math.max(t, iv.from);
      if (remaining <= iv.to - s) {
        return new Date(s + remaining);
      }
      remaining -= iv.to - s;
    }
    day = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1);
    t = day.getTime();
  }
  throw new Error('Рабочий календарь не содержит рабочего времени');
}
