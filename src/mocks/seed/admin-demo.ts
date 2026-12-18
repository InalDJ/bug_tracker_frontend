import type { CalendarExceptionDto, EmailStatus, SecurityEventType } from '@core/api/admin-models';
import { toIsoDate } from '@core/api/http-params';

import type { MockDb, MockTicket } from '../db';
import { renderTemplate } from '../rules/template-render';
import { toIsoDateTime } from '../time';
import { SEED_TEMPLATES } from './templates';

const HOUR = 3_600_000;
const MINUTE = 60_000;

/** Месяц (1-12), день, описание. */
const HOLIDAYS: readonly (readonly [number, number, string])[] = [
  [1, 1, 'Новогодние каникулы'],
  [1, 2, 'Новогодние каникулы'],
  [1, 3, 'Новогодние каникулы'],
  [1, 4, 'Новогодние каникулы'],
  [1, 5, 'Новогодние каникулы'],
  [1, 6, 'Новогодние каникулы'],
  [1, 7, 'Рождество Христово'],
  [1, 8, 'Новогодние каникулы'],
  [2, 23, 'День защитника Отечества'],
  [3, 9, 'Перенос выходного дня'],
  [5, 1, 'Праздник Весны и Труда'],
  [5, 11, 'День Победы (перенос)'],
  [6, 12, 'День России'],
  [11, 4, 'День народного единства'],
];

function exceptions(year: number): CalendarExceptionDto[] {
  const holidays: CalendarExceptionDto[] = HOLIDAYS.map(([month, day, description]) => ({
    date: toIsoDate(new Date(year, month - 1, day)),
    working: false,
    startTime: null,
    endTime: null,
    breakStart: null,
    breakEnd: null,
    description,
  }));
  let saturday = 1 + ((6 - new Date(year, 10, 1).getDay() + 7) % 7);
  // 4 ноября - праздник: берется следующая суббота, чтобы даты не повторялись.
  if (saturday === 4) {
    saturday += 7;
  }
  const working: CalendarExceptionDto = {
    date: toIsoDate(new Date(year, 10, saturday)),
    working: true,
    startTime: '09:00',
    endTime: '18:00',
    breakStart: '13:00',
    breakEnd: '14:00',
    description: 'Перенесенный рабочий день',
  };
  return [...holidays, working].sort((a, b) => a.date.localeCompare(b.date));
}

interface SeedEvent {
  hoursAgo: number;
  type: SecurityEventType;
  username: string | null;
  method: string;
  path: string;
  details?: string;
}

function securityEvents(db: MockDb, now: Date): MockDb['securityEvents'] {
  const userId = (username: string): number | undefined =>
    db.users.find((user) => user.username === username)?.id;
  const login = { method: 'POST', path: '/api/auth/login' };
  const items: SeedEvent[] = [
    { hoursAgo: 140, type: 'LOGIN_SUCCESS', username: 'admin', ...login },
    { hoursAgo: 128, type: 'LOGIN_SUCCESS', username: 'operator', ...login },
    {
      hoursAgo: 116,
      type: 'LOGIN_FAILURE',
      username: 'user',
      details: 'Неверный логин или пароль',
      ...login,
    },
    {
      hoursAgo: 115,
      type: 'LOGIN_FAILURE',
      username: 'user',
      details: 'Неверный логин или пароль',
      ...login,
    },
    {
      hoursAgo: 100,
      type: 'LOGIN_FAILURE',
      username: 'blocked',
      details: 'Учетная запись отключена',
      ...login,
    },
    {
      hoursAgo: 88,
      type: 'ACCESS_DENIED',
      username: 'user',
      method: 'GET',
      path: '/api/admin/users',
      details: 'Недостаточно прав',
    },
    {
      hoursAgo: 76,
      type: 'TOKEN_REJECTED',
      username: null,
      method: 'GET',
      path: '/api/tickets',
      details: 'Срок действия токена истек',
    },
    {
      hoursAgo: 64,
      type: 'PASSWORD_CHANGED',
      username: 'user2',
      method: 'POST',
      path: '/api/auth/change-password',
    },
    {
      hoursAgo: 52,
      type: 'USER_UPDATED',
      username: 'admin',
      method: 'PUT',
      path: `/api/admin/users/${userId('blocked')}`,
      details: 'Пользователь blocked деактивирован',
    },
    {
      hoursAgo: 40,
      type: 'PASSWORD_RESET',
      username: 'admin',
      method: 'POST',
      path: `/api/admin/users/${userId('newbie')}/reset-password`,
      details: 'Сброшен пароль пользователя newbie',
    },
    {
      hoursAgo: 28,
      type: 'SETTINGS_CHANGED',
      username: 'admin',
      method: 'PUT',
      path: '/api/admin/settings',
      details: 'Изменены параметры SLA',
    },
    { hoursAgo: 4, type: 'LOGIN_SUCCESS', username: 'analyst', ...login },
  ];
  return items.map((item, index) => ({
    id: index + 1,
    type: item.type,
    username: item.username,
    ip: '127.0.0.1',
    method: item.method,
    path: item.path,
    details: item.details ?? null,
    createdAt: toIsoDateTime(new Date(now.getTime() - item.hoursAgo * HOUR)),
  }));
}

const OUTBOX_STATES: readonly { status: EmailStatus; attempts: number; lastError: string | null }[] = [
  { status: 'SENT', attempts: 1, lastError: null },
  { status: 'SENT', attempts: 1, lastError: null },
  { status: 'SENT', attempts: 1, lastError: null },
  { status: 'PENDING', attempts: 2, lastError: 'SMTP: Connection timed out' },
  { status: 'FAILED', attempts: 10, lastError: 'SMTP: 550 Mailbox unavailable' },
  { status: 'FAILED', attempts: 10, lastError: 'SMTP: Connection refused (smtp.example.local:25)' },
];

function outbox(db: MockDb): MockDb['outbox'] {
  const subjectOf = (code: string, ticket: MockTicket): string =>
    renderTemplate(SEED_TEMPLATES.find((item) => item.code === code)!.subject, {
      ticketNumber: ticket.number,
    });
  const emailOf = (id: number | null): string | undefined => db.users.find((user) => user.id === id)?.email;
  return [...db.tickets]
    .sort((a, b) => a.id - b.id)
    .slice(0, OUTBOX_STATES.length)
    .map((ticket, index) => {
      const assigned = index >= 4;
      const state = OUTBOX_STATES[index]!;
      return {
        id: index + 1,
        recipientEmail: (assigned ? emailOf(ticket.assigneeId) : undefined) ?? emailOf(ticket.requesterId)!,
        subject: subjectOf(assigned ? 'TICKET_ASSIGNED_EXECUTOR' : 'TICKET_CREATED_REQUESTER', ticket),
        ...state,
        createdAt: ticket.createdAt,
        sentAt:
          state.status === 'SENT'
            ? toIsoDateTime(new Date(new Date(ticket.createdAt).getTime() + MINUTE))
            : null,
      };
    });
}

/** Демонстрационные данные администрирования; вызывается после buildDemoData. */
export function seedAdminDemo(db: MockDb, now: Date): void {
  db.exceptions = exceptions(now.getFullYear());
  db.securityEvents = securityEvents(db, now);
  db.outbox = outbox(db);
}
