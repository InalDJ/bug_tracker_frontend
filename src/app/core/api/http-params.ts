import { HttpParams } from '@angular/common/http';

import type { IsoDate } from './models';

export function toHttpParams(q: object): HttpParams {
  let params = new HttpParams();
  for (const [key, value] of Object.entries(q) as [string, unknown][]) {
    const items: unknown[] = Array.isArray(value) ? value : [value];
    for (const item of items) {
      if (item !== undefined && item !== null && item !== '') {
        params = params.append(key, String(item));
      }
    }
  }
  return params;
}

export function toIsoDate(d: Date): IsoDate {
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${month}-${day}`;
}

export function fromIsoDate(s: string | null): Date | null {
  if (s === null || !/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    return null;
  }
  const [year, month, day] = s.split('-').map(Number) as [number, number, number];
  const date = new Date(year, month - 1, day);
  return toIsoDate(date) === s ? date : null;
}
