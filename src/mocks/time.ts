import type { IsoDateTime } from '@core/api/models';

/** Формат моментов времени контракта: без миллисекунд. */
export function toIsoDateTime(date: Date): IsoDateTime {
  return date.toISOString().replace(/\.\d{3}Z$/, 'Z');
}
