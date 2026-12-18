import type { AttachmentDto } from '@core/api/models';

import { MockAttachment, nextId } from '../db';
import type { ApiEndpoint } from '../endpoints';
import { MockProblem } from '../problem';
import type { MockContext, MockHandler, MockResult } from '../router';
import { commentVisibleTo, isTerminal, permissionsFor, requireVisible } from '../rules/ticket-access';
import { toAttachmentDto } from '../rules/ticket-dto';
import { toIsoDateTime } from '../time';
import { malformed, requireUser, validationFailed } from './validation';

const MAX_FILES = 5;
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const EXTENSIONS: readonly string[] = [
  'png',
  'jpg',
  'jpeg',
  'gif',
  'webp',
  'pdf',
  'txt',
  'log',
  'csv',
  'zip',
  '7z',
  'docx',
  'xlsx',
  'dwg',
];
const INLINE_TYPES: readonly string[] = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];

function extension(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  return dot < 0 ? '' : fileName.slice(dot + 1).toLowerCase();
}

function upload(ctx: MockContext): MockResult {
  const { db, body, now } = ctx;
  const user = requireUser(ctx);
  if (!(body instanceof FormData)) {
    throw malformed('files');
  }
  const files = body.getAll('files').filter((value): value is File => value instanceof Blob);
  if (!files.length || files.length > MAX_FILES) {
    throw validationFailed([{ field: 'files', message: 'Прикрепите от 1 до 5 файлов' }]);
  }
  const ticket = requireVisible(db, user, ctx.params['id'] ?? '');
  if (isTerminal(ticket.status)) {
    throw new MockProblem(422, 'TICKET_CLOSED', 'Заявка закрыта.');
  }
  if (!permissionsFor(user, ticket).canAttach) {
    throw new MockProblem(403, 'FORBIDDEN', 'Недостаточно прав.');
  }
  if (files.some((file) => file.size > MAX_FILE_BYTES)) {
    throw new MockProblem(413, 'ATTACHMENT_TOO_LARGE', 'Файл больше 10 МБ');
  }
  if (files.some((file) => !EXTENSIONS.includes(extension(file.name)))) {
    throw new MockProblem(415, 'ATTACHMENT_TYPE_NOT_ALLOWED', 'Тип файла не поддерживается');
  }
  const commentId = body.get('commentId');
  const comment = db.comments.find(
    (c) => c.ticketId === ticket.id && String(c.id) === commentId && commentVisibleTo(user, c),
  );
  if (commentId !== null && !comment) {
    throw validationFailed([{ field: 'commentId', message: 'Комментарий не найден' }]);
  }

  const createdAt = toIsoDateTime(now);
  const created = files.map((file) => {
    const attachment: MockAttachment = {
      id: nextId(db.attachments),
      ticketId: ticket.id,
      commentId: comment?.id ?? null,
      fileName: file.name,
      contentType: file.type || 'application/octet-stream',
      sizeBytes: file.size,
      internal: comment?.internal ?? false,
      uploaderId: user.id,
      createdAt,
      content: file,
    };
    db.attachments.push(attachment);
    db.events.push({
      id: nextId(db.events),
      ticketId: ticket.id,
      type: 'ATTACHMENT_ADDED',
      actorId: user.id,
      oldValue: null,
      newValue: file.name,
      createdAt,
    });
    return toAttachmentDto(db, attachment, user);
  });
  return { status: 201, body: created satisfies AttachmentDto[] };
}

function list(ctx: MockContext): MockResult {
  const user = requireUser(ctx);
  const ticket = requireVisible(ctx.db, user, ctx.params['id'] ?? '');
  const body = ctx.db.attachments
    .filter((a) => a.ticketId === ticket.id && (user.role !== 'REQUESTER' || !a.internal))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id - b.id)
    .map((a) => toAttachmentDto(ctx.db, a, user));
  return { status: 200, body: body satisfies AttachmentDto[] };
}

function content(ctx: MockContext): MockResult {
  const user = requireUser(ctx);
  const attachment = ctx.db.attachments.find((a) => a.id === Number(ctx.params['id']));
  const notFound = new MockProblem(404, 'NOT_FOUND', 'Вложение не найдено.');
  if (!attachment) {
    throw notFound;
  }
  requireVisible(ctx.db, user, String(attachment.ticketId));
  if (attachment.internal && user.role === 'REQUESTER') {
    throw notFound;
  }
  const inline = ctx.query.get('inline') === 'true' && INLINE_TYPES.includes(attachment.contentType);
  return {
    status: 200,
    body: attachment.content,
    headers: {
      'Content-Type': attachment.contentType,
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(attachment.fileName)}`,
    },
  };
}

function remove(ctx: MockContext): MockResult {
  const { db } = ctx;
  const user = requireUser(ctx);
  const attachment = db.attachments.find((a) => a.id === Number(ctx.params['id']));
  const notFound = new MockProblem(404, 'NOT_FOUND', 'Вложение не найдено.');
  if (!attachment) {
    throw notFound;
  }
  const ticket = requireVisible(db, user, String(attachment.ticketId));
  if (attachment.internal && user.role === 'REQUESTER') {
    throw notFound;
  }
  if (isTerminal(ticket.status)) {
    throw new MockProblem(422, 'TICKET_CLOSED', 'Заявка закрыта.');
  }
  if (attachment.uploaderId !== user.id && user.role !== 'ADMIN') {
    throw new MockProblem(403, 'FORBIDDEN', 'Недостаточно прав.');
  }
  db.attachments.splice(db.attachments.indexOf(attachment), 1);
  return { status: 204 };
}

export const ATTACHMENT_HANDLERS: Partial<Record<ApiEndpoint, MockHandler>> = {
  'POST /api/tickets/:id/attachments': upload,
  'GET /api/tickets/:id/attachments': list,
  'GET /api/attachments/:id/content': content,
  'DELETE /api/attachments/:id': remove,
};
