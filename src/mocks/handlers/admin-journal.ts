import type {
  EmailOutboxDto,
  EmailStatus,
  SecurityEventDto,
  SecurityEventType,
} from '@core/api/admin-models';
import { toIsoDate } from '@core/api/http-params';
import type { PageResponse } from '@core/api/models';

import type { ApiEndpoint } from '../endpoints';
import { MockProblem } from '../problem';
import type { MockContext, MockHandler, MockResult } from '../router';
import { isRealDate, notFound, paginate } from '../rules/admin-validation';
import { logFromContext } from '../rules/security-log';
import { malformed, requireUser } from './validation';

const EVENT_TYPES: readonly string[] = [
  'LOGIN_SUCCESS',
  'LOGIN_FAILURE',
  'LOGIN_LOCKED',
  'ACCESS_DENIED',
  'TOKEN_REJECTED',
  'PASSWORD_CHANGED',
  'PASSWORD_RESET',
  'USER_CREATED',
  'USER_UPDATED',
  'SETTINGS_CHANGED',
] satisfies SecurityEventType[];
const EMAIL_STATUSES: readonly string[] = ['PENDING', 'SENT', 'FAILED'] satisfies EmailStatus[];

function newestFirst(a: { id: number; createdAt: string }, b: { id: number; createdAt: string }): number {
  return b.createdAt.localeCompare(a.createdAt) || b.id - a.id;
}

function dateParameter(ctx: MockContext, name: string): string | null {
  const value = ctx.query.get(name);
  if (value !== null && !isRealDate(value)) {
    throw malformed(name);
  }
  return value;
}

function securityEvents(ctx: MockContext): MockResult {
  requireUser(ctx);
  const { db, query } = ctx;
  const type = query.get('type');
  if (type !== null && !EVENT_TYPES.includes(type)) {
    throw malformed('type');
  }
  const from = dateParameter(ctx, 'from');
  const to = dateParameter(ctx, 'to');
  const q = query.get('q')?.trim().toLowerCase() ?? '';
  const found = db.securityEvents
    .filter((event) => {
      // Локальный день события: границы `from` и `to` включительны.
      const day = toIsoDate(new Date(event.createdAt));
      return (
        (type === null || event.type === type) &&
        (from === null || day >= from) &&
        (to === null || day <= to) &&
        (!q || (event.username?.toLowerCase().includes(q) ?? false))
      );
    })
    .sort(newestFirst);
  return { status: 200, body: paginate(found, query) satisfies PageResponse<SecurityEventDto> };
}

function emailOutbox(ctx: MockContext): MockResult {
  requireUser(ctx);
  const { db, query } = ctx;
  const status = query.get('status');
  if (status !== null && !EMAIL_STATUSES.includes(status)) {
    throw malformed('status');
  }
  const found = db.outbox.filter((email) => status === null || email.status === status).sort(newestFirst);
  return { status: 200, body: paginate(found, query) satisfies PageResponse<EmailOutboxDto> };
}

function retry(ctx: MockContext): MockResult {
  const actor = requireUser(ctx);
  const email = ctx.db.outbox.find((item) => item.id === Number(ctx.params['id']));
  if (!email) {
    throw notFound();
  }
  if (email.status !== 'FAILED') {
    throw new MockProblem(422, 'EMAIL_NOT_FAILED', 'Повторить можно только письмо со статусом «Ошибка».');
  }
  email.status = 'PENDING';
  email.attempts = 0;
  logFromContext(ctx, 'SETTINGS_CHANGED', actor.username, `Повторная отправка письма ${email.id}`);
  return { status: 204, body: null };
}

export const ADMIN_JOURNAL_HANDLERS: Partial<Record<ApiEndpoint, MockHandler>> = {
  'GET /api/admin/security-events': securityEvents,
  'GET /api/admin/email-outbox': emailOutbox,
  'POST /api/admin/email-outbox/:id/retry': retry,
};
