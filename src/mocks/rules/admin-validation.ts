import type { HttpParams } from '@angular/common/http';

import { toIsoDate } from '@core/api/http-params';
import type { ApiProblem, PageResponse } from '@core/api/models';

import { malformed, validationFailed } from '../handlers/validation';
import { MockProblem } from '../problem';

export const USERNAME_RE = /^[A-Za-z0-9._-]{3,100}$/;
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

type FieldErrors = NonNullable<ApiProblem['errors']>;

export function str(v: unknown): string {
  return typeof v === 'string' ? v : '';
}

export function trimmedIn(v: unknown, min: number, max: number): boolean {
  const length = str(v).trim().length;
  return typeof v === 'string' && length >= min && length <= max;
}

export function intIn(v: unknown, min: number, max: number): boolean {
  return Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
}

export function isIdArray(v: unknown): v is number[] {
  return Array.isArray(v) && v.every((item) => Number.isInteger(item));
}

export function isRealDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return !!match && toIsoDate(new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))) === value;
}

export function fieldProblem(
  status: 409 | 422,
  code: string,
  detail: string,
  field: string,
  message: string,
): MockProblem {
  return new MockProblem(status, code, detail, [{ field, message }]);
}

export function notFound(): MockProblem {
  return new MockProblem(404, 'NOT_FOUND', 'Ресурс не найден.');
}

export function slaErrors(resp: unknown, resol: unknown, respField: string, resolField: string): FieldErrors {
  const range = 'От 1 минуты до 365 дней';
  const respValid = intIn(resp, 1, 525600);
  const resolValid = intIn(resol, 1, 525600);
  return [
    ...(respValid ? [] : [{ field: respField, message: range }]),
    ...(resolValid ? [] : [{ field: resolField, message: range }]),
    ...(respValid && resolValid && (resol as number) < (resp as number)
      ? [{ field: resolField, message: 'Норматив решения не меньше норматива реакции' }]
      : []),
  ];
}

/** Правила рабочего дня; времена `HH:mm` сравниваются лексикографически. */
export function timeRuleErrors(rule: Record<string, unknown>, prefix: string): FieldErrors {
  const errors: FieldErrors = [];
  const add = (field: string, message: string): void => {
    errors.push({ field: `${prefix}${field}`, message });
  };
  const start = str(rule['startTime']);
  const end = str(rule['endTime']);
  for (const field of ['startTime', 'endTime']) {
    if (!TIME_RE.test(str(rule[field]))) {
      add(field, 'Укажите время');
    }
  }
  const ordered = TIME_RE.test(start) && TIME_RE.test(end) && start < end;
  if (TIME_RE.test(start) && TIME_RE.test(end) && !ordered) {
    add('endTime', 'Начало раньше конца');
  }
  const breakStart = rule['breakStart'] ?? null;
  const breakEnd = rule['breakEnd'] ?? null;
  if ((breakStart === null) !== (breakEnd === null)) {
    add('breakStart', 'Укажите начало и конец перерыва');
  } else if (breakStart !== null) {
    const from = str(breakStart);
    const to = str(breakEnd);
    if (!TIME_RE.test(from) || !TIME_RE.test(to)) {
      add('breakStart', 'Укажите начало и конец перерыва');
    } else if (ordered && !(start <= from && from < to && to <= end)) {
      add('breakStart', 'Перерыв внутри рабочего дня');
    }
  }
  return errors;
}

/** Разбор `page`/`size` повторяет `GET /api/tickets`. */
export function paginate<T>(items: T[], query: HttpParams): PageResponse<T> {
  const rawPage = query.get('page');
  if (rawPage !== null && !/^\d+$/.test(rawPage)) {
    throw malformed('page');
  }
  const page = Number(rawPage ?? 0);
  const rawSize = query.get('size') ?? '20';
  const size = Number(rawSize);
  if (!/^\d+$/.test(rawSize) || size < 1 || size > 100) {
    throw validationFailed([{ field: 'size', message: 'От 1 до 100' }]);
  }
  return {
    content: items.slice(page * size, (page + 1) * size),
    page,
    size,
    totalElements: items.length,
    totalPages: Math.ceil(items.length / size),
  };
}
