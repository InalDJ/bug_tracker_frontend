import type {
  CalendarExceptionDto,
  PriorityMatrixDto,
  PriorityMatrixEntry,
  SettingsDto,
  WorkDayDto,
  WorkScheduleDto,
} from '@core/api/admin-models';
import type { ImpactLevel, TicketPriority } from '@core/api/models';

import type { ApiEndpoint } from '../endpoints';
import type { MockContext, MockHandler, MockResult } from '../router';
import {
  fieldProblem,
  intIn,
  isRealDate,
  notFound,
  slaErrors,
  str,
  timeRuleErrors,
} from '../rules/admin-validation';
import { logFromContext } from '../rules/security-log';
import { malformed, requireUser, validationFailed } from './validation';

const PRIORITIES: readonly TicketPriority[] = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
const LEVELS: readonly ImpactLevel[] = ['HIGH', 'MEDIUM', 'LOW'];

function record(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
}

function logChange(ctx: MockContext, username: string, details: string): void {
  logFromContext(ctx, 'SETTINGS_CHANGED', username, details);
}

function settings(ctx: MockContext): MockResult {
  requireUser(ctx);
  return { status: 200, body: structuredClone(ctx.db.settings) satisfies SettingsDto };
}

function validFactor(value: unknown): boolean {
  return (
    typeof value === 'number' &&
    value >= 0.1 &&
    value <= 10 &&
    Math.abs(value * 10 - Math.round(value * 10)) < 1e-9
  );
}

function updateSettings(ctx: MockContext): MockResult {
  const { db } = ctx;
  const actor = requireUser(ctx);
  const request = record(ctx.body);
  const factors = record(request['priorityFactors']);
  const intError = (field: string, min: number, max: number) =>
    intIn(request[field], min, max) ? [] : [{ field, message: `От ${min} до ${max}` }];
  const errors = [
    ...intError('slaWarningThresholdPercent', 50, 95),
    ...slaErrors(
      request['slaDefaultResponseMinutes'],
      request['slaDefaultResolutionMinutes'],
      'slaDefaultResponseMinutes',
      'slaDefaultResolutionMinutes',
    ),
    ...PRIORITIES.filter((p) => !validFactor(factors[p])).map((p) => ({
      field: `priorityFactors.${p}`,
      message: 'От 0,1 до 10 с шагом 0,1',
    })),
    ...(Object.keys(factors).every((key) => (PRIORITIES as readonly string[]).includes(key))
      ? []
      : [{ field: 'priorityFactors', message: 'Неизвестный приоритет' }]),
    ...intError('autoCloseWorkingDays', 1, 30),
    ...intError('maxAssignmentsPerExecutor', 1, 1000),
  ];
  if (errors.length) {
    throw validationFailed(errors);
  }
  db.settings = {
    slaWarningThresholdPercent: request['slaWarningThresholdPercent'] as number,
    slaDefaultResponseMinutes: request['slaDefaultResponseMinutes'] as number,
    slaDefaultResolutionMinutes: request['slaDefaultResolutionMinutes'] as number,
    priorityFactors: { ...(factors as Record<TicketPriority, number>) },
    autoCloseWorkingDays: request['autoCloseWorkingDays'] as number,
    maxAssignmentsPerExecutor: request['maxAssignmentsPerExecutor'] as number,
    timezone: db.settings.timezone,
  };
  logChange(ctx, actor.username, 'Изменены параметры SLA');
  return { status: 200, body: structuredClone(db.settings) satisfies SettingsDto };
}

function matrix(ctx: MockContext): MockResult {
  requireUser(ctx);
  return { status: 200, body: { entries: structuredClone(ctx.db.matrix) } satisfies PriorityMatrixDto };
}

function updateMatrix(ctx: MockContext): MockResult {
  const { db } = ctx;
  const actor = requireUser(ctx);
  const raw = record(ctx.body)['entries'];
  const entries = Array.isArray(raw) ? raw.map(record) : [];
  const canonical: PriorityMatrixEntry[] = [];
  for (const impact of LEVELS) {
    for (const urgency of LEVELS) {
      const found = entries.find((e) => e['impact'] === impact && e['urgency'] === urgency);
      const priority = found?.['priority'] as TicketPriority;
      if (PRIORITIES.includes(priority)) {
        canonical.push({ impact, urgency, priority });
      }
    }
  }
  if (entries.length !== 9 || canonical.length !== 9) {
    throw validationFailed([{ field: 'entries', message: 'Матрица должна содержать 9 ячеек с приоритетом' }]);
  }
  db.matrix = canonical;
  logChange(ctx, actor.username, 'Изменена матрица приоритетов');
  return { status: 200, body: { entries: structuredClone(db.matrix) } satisfies PriorityMatrixDto };
}

function schedule(ctx: MockContext): MockResult {
  requireUser(ctx);
  return { status: 200, body: { days: structuredClone(ctx.db.schedule) } satisfies WorkScheduleDto };
}

function updateSchedule(ctx: MockContext): MockResult {
  const { db } = ctx;
  const actor = requireUser(ctx);
  const raw = record(ctx.body)['days'];
  const days = Array.isArray(raw) ? raw.map(record) : [];
  const numbers = new Set(days.map((day) => day['dayOfWeek']).filter((n) => intIn(n, 1, 7)));
  if (days.length !== 7 || numbers.size !== 7) {
    throw validationFailed([{ field: 'days', message: 'Нужно 7 дней недели' }]);
  }
  const errors = days.flatMap((day, i) => {
    if (typeof day['working'] !== 'boolean') {
      return [{ field: `days[${i}].working`, message: 'Укажите тип дня' }];
    }
    return day['working'] ? timeRuleErrors(day, `days[${i}].`) : [];
  });
  if (errors.length) {
    throw validationFailed(errors);
  }
  if (!days.some((day) => day['working'])) {
    throw fieldProblem(
      422,
      'SCHEDULE_NO_WORKING_DAYS',
      'Нужен хотя бы один рабочий день.',
      'days',
      'Нужен хотя бы один рабочий день',
    );
  }
  db.schedule = days
    .map((day): WorkDayDto => {
      const working = day['working'] as boolean;
      const time = (field: string): string | null =>
        working ? ((day[field] as string | null) ?? null) : null;
      return {
        dayOfWeek: day['dayOfWeek'] as WorkDayDto['dayOfWeek'],
        working,
        startTime: time('startTime'),
        endTime: time('endTime'),
        breakStart: time('breakStart'),
        breakEnd: time('breakEnd'),
      };
    })
    .sort((a, b) => a.dayOfWeek - b.dayOfWeek);
  logChange(ctx, actor.username, 'Изменен недельный график');
  return { status: 200, body: { days: structuredClone(db.schedule) } satisfies WorkScheduleDto };
}

function exceptions(ctx: MockContext): MockResult {
  requireUser(ctx);
  const year = ctx.query.get('year') ?? String(ctx.now.getFullYear());
  if (!/^\d{4}$/.test(year)) {
    throw malformed('year');
  }
  const body = ctx.db.exceptions
    .filter((item) => item.date.startsWith(`${year}-`))
    .sort((a, b) => a.date.localeCompare(b.date));
  return { status: 200, body: structuredClone(body) satisfies CalendarExceptionDto[] };
}

function putException(ctx: MockContext): MockResult {
  const { db } = ctx;
  const actor = requireUser(ctx);
  const date = ctx.params['date'] ?? '';
  const request = record(ctx.body);
  const working = request['working'];
  const description = str(request['description']).trim();
  const dateError = !isRealDate(date)
    ? 'Неверная дата'
    : request['date'] !== date
      ? 'Дата не совпадает с адресом'
      : null;
  const errors = [
    ...(dateError ? [{ field: 'date', message: dateError }] : []),
    ...(typeof working === 'boolean' ? [] : [{ field: 'working', message: 'Укажите тип дня' }]),
    ...(working === true ? timeRuleErrors(request, '') : []),
    ...(description.length <= 255 ? [] : [{ field: 'description', message: 'До 255 символов' }]),
  ];
  if (errors.length) {
    throw validationFailed(errors);
  }
  const time = (field: string): string | null =>
    working ? ((request[field] as string | null) ?? null) : null;
  const dto: CalendarExceptionDto = {
    date,
    working: working as boolean,
    startTime: time('startTime'),
    endTime: time('endTime'),
    breakStart: time('breakStart'),
    breakEnd: time('breakEnd'),
    description: description || null,
  };
  db.exceptions = [...db.exceptions.filter((item) => item.date !== date), dto].sort((a, b) =>
    a.date.localeCompare(b.date),
  );
  logChange(ctx, actor.username, `Исключение календаря ${date}`);
  return { status: 200, body: { ...dto } satisfies CalendarExceptionDto };
}

function deleteException(ctx: MockContext): MockResult {
  const { db } = ctx;
  const actor = requireUser(ctx);
  const date = ctx.params['date'] ?? '';
  if (!db.exceptions.some((item) => item.date === date)) {
    throw notFound();
  }
  db.exceptions = db.exceptions.filter((item) => item.date !== date);
  logChange(ctx, actor.username, `Удалено исключение календаря ${date}`);
  return { status: 204, body: null };
}

export const ADMIN_SETTINGS_HANDLERS: Partial<Record<ApiEndpoint, MockHandler>> = {
  'GET /api/admin/settings': settings,
  'PUT /api/admin/settings': updateSettings,
  'GET /api/admin/priority-matrix': matrix,
  'PUT /api/admin/priority-matrix': updateMatrix,
  'GET /api/admin/calendar/schedule': schedule,
  'PUT /api/admin/calendar/schedule': updateSchedule,
  'GET /api/admin/calendar/exceptions': exceptions,
  'PUT /api/admin/calendar/exceptions/:date': putException,
  'DELETE /api/admin/calendar/exceptions/:date': deleteException,
};
