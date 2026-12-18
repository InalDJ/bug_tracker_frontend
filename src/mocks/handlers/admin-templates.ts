import type {
  NotificationTemplateDto,
  TemplatePreviewResponse,
  TemplateUpdateRequest,
} from '@core/api/admin-models';

import type { ApiEndpoint } from '../endpoints';
import { MockProblem } from '../problem';
import type { MockContext, MockHandler, MockResult } from '../router';
import { notFound, str, trimmedIn } from '../rules/admin-validation';
import { logFromContext } from '../rules/security-log';
import { renderTemplate, unknownVariables } from '../rules/template-render';
import { TEMPLATE_SAMPLE } from '../seed/templates';
import { toIsoDateTime } from '../time';
import { requireUser, validationFailed } from './validation';

function findTemplate(ctx: MockContext): NotificationTemplateDto {
  const template = ctx.db.templates.find((item) => item.code === ctx.params['code']);
  if (!template) {
    throw notFound();
  }
  return template;
}

function validateTemplate(template: NotificationTemplateDto, body: unknown): TemplateUpdateRequest {
  const request = (body ?? {}) as Record<string, unknown>;
  const subject = str(request['subject']).trim();
  const text = str(request['body']);
  const errors = [
    ...(trimmedIn(request['subject'], 1, 255)
      ? []
      : [{ field: 'subject', message: 'Тема: от 1 до 255 символов' }]),
    ...(text.length >= 1 && text.length <= 10000
      ? []
      : [{ field: 'body', message: 'Текст: от 1 до 10000 символов' }]),
    ...(typeof request['enabled'] === 'boolean' ? [] : [{ field: 'enabled', message: 'Укажите статус' }]),
  ];
  if (errors.length) {
    throw validationFailed(errors);
  }
  const unknown = Object.entries({ subject, body: text }).flatMap(([field, value]) => {
    const names = unknownVariables(value, template.variables);
    return names.length
      ? [{ field, message: `Неизвестные переменные: ${names.map((n) => '{{' + n + '}}').join(', ')}` }]
      : [];
  });
  if (unknown.length) {
    throw new MockProblem(
      422,
      'UNKNOWN_TEMPLATE_VARIABLE',
      'Шаблон содержит неизвестные переменные.',
      unknown,
    );
  }
  return { subject, body: text, enabled: request['enabled'] as boolean };
}

function list(ctx: MockContext): MockResult {
  requireUser(ctx);
  return { status: 200, body: structuredClone(ctx.db.templates) satisfies NotificationTemplateDto[] };
}

function update(ctx: MockContext): MockResult {
  const actor = requireUser(ctx);
  const template = findTemplate(ctx);
  Object.assign(template, validateTemplate(template, ctx.body), { updatedAt: toIsoDateTime(ctx.now) });
  logFromContext(ctx, 'SETTINGS_CHANGED', actor.username, `Изменен шаблон ${template.code}`);
  return { status: 200, body: structuredClone(template) satisfies NotificationTemplateDto };
}

function preview(ctx: MockContext): MockResult {
  requireUser(ctx);
  const request = validateTemplate(findTemplate(ctx), ctx.body);
  const body = {
    subject: renderTemplate(request.subject, TEMPLATE_SAMPLE),
    body: renderTemplate(request.body, TEMPLATE_SAMPLE),
  };
  return { status: 200, body: body satisfies TemplatePreviewResponse };
}

export const ADMIN_TEMPLATE_HANDLERS: Partial<Record<ApiEndpoint, MockHandler>> = {
  'GET /api/admin/notification-templates': list,
  'PUT /api/admin/notification-templates/:code': update,
  'POST /api/admin/notification-templates/:code/preview': preview,
};
