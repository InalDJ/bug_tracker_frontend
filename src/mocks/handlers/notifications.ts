import type { NotificationDto, PageResponse, UnreadCountDto } from '@core/api/models';

import type { MockNotification } from '../db';
import type { ApiEndpoint } from '../endpoints';
import type { MockContext, MockHandler, MockResult } from '../router';
import { notFound, paginate } from '../rules/admin-validation';
import { toIsoDateTime } from '../time';
import { malformed, requireUser } from './validation';

function ownRows(ctx: MockContext): MockNotification[] {
  const user = requireUser(ctx);
  return ctx.db.notifications.filter((item) => item.userId === user.id);
}

function unreadRows(ctx: MockContext): MockNotification[] {
  return ownRows(ctx).filter((item) => item.readAt === null);
}

function toDto(row: MockNotification): NotificationDto {
  const dto: NotificationDto & { userId?: number } = { ...row };
  delete dto.userId;
  return dto;
}

function list(ctx: MockContext): MockResult {
  const unreadOnly = ctx.query.get('unreadOnly');
  if (unreadOnly !== null && unreadOnly !== 'true' && unreadOnly !== 'false') {
    throw malformed('unreadOnly');
  }
  const rows = (unreadOnly === 'true' ? unreadRows(ctx) : ownRows(ctx)).sort(
    (a, b) => b.createdAt.localeCompare(a.createdAt) || b.id - a.id,
  );
  const page = paginate(rows, ctx.query);
  const body = { ...page, content: page.content.map(toDto) };
  return { status: 200, body: body satisfies PageResponse<NotificationDto> };
}

function unreadCount(ctx: MockContext): MockResult {
  const body = { count: unreadRows(ctx).length };
  return { status: 200, body: body satisfies UnreadCountDto };
}

function read(ctx: MockContext): MockResult {
  const row = ownRows(ctx).find((item) => item.id === Number(ctx.params['id']));
  if (!row) {
    throw notFound();
  }
  row.readAt ??= toIsoDateTime(ctx.now);
  return { status: 204 };
}

function readAll(ctx: MockContext): MockResult {
  const at = toIsoDateTime(ctx.now);
  for (const row of unreadRows(ctx)) {
    row.readAt = at;
  }
  return { status: 204 };
}

export const NOTIFICATION_HANDLERS: Partial<Record<ApiEndpoint, MockHandler>> = {
  'GET /api/notifications': list,
  'GET /api/notifications/unread-count': unreadCount,
  'POST /api/notifications/:id/read': read,
  'POST /api/notifications/read-all': readAll,
};
