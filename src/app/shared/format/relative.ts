import type { IsoDateTime } from '@core/api/models';

import { formatDuration } from './duration';

const relativeFormat = new Intl.RelativeTimeFormat('ru', { numeric: 'auto' });

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

export function formatRelative(iso: IsoDateTime, now: Date): string {
  const diff = Date.parse(iso) - now.getTime();
  const minutes = Math.floor(Math.abs(diff) / 60_000);
  if (minutes < 1) {
    return 'только что';
  }
  const sign = Math.sign(diff);
  if (minutes < 60) {
    return relativeFormat.format(sign * minutes, 'minute');
  }
  if (minutes < 1440) {
    return relativeFormat.format(sign * Math.floor(minutes / 60), 'hour');
  }
  return relativeFormat.format(sign * Math.floor(minutes / 1440), 'day');
}

export function formatDue(iso: IsoDateTime, now: Date): string {
  const diff = Date.parse(iso) - now.getTime();
  const duration = formatDuration(Math.floor(Math.abs(diff) / 60_000));
  return diff >= 0 ? `через ${duration}` : `просрочено на ${duration}`;
}

/** `dd.MM HH:mm` в локальном поясе. */
export function formatDayTime(iso: IsoDateTime): string {
  const d = new Date(iso);
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** `dd.MM.yyyy HH:mm` в локальном поясе. */
export function formatDateTime(iso: IsoDateTime): string {
  const d = new Date(iso);
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
