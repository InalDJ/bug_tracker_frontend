import type { NotificationTemplateDto } from '@core/api/admin-models';
import type { NotificationType } from '@core/api/models';

import { toIsoDateTime } from '../time';

export const TEMPLATE_BASE_VARIABLES: readonly string[] = [
  'ticketNumber',
  'title',
  'requesterName',
  'createdAt',
  'category',
  'priority',
  'status',
  'ticketUrl',
  'recipientName',
];

type SeedTemplate = Omit<NotificationTemplateDto, 'updatedAt'>;

function template(
  code: NotificationType,
  name: string,
  extras: string[],
  subject: string,
  body: string,
): SeedTemplate {
  return { code, name, subject, body, enabled: true, variables: [...TEMPLATE_BASE_VARIABLES, ...extras] };
}

export const SEED_TEMPLATES: readonly SeedTemplate[] = [
  template(
    'TICKET_CREATED_REQUESTER',
    'Заявка создана (заявителю)',
    ['responseDueAt', 'resolutionDueAt'],
    'Заявка {{ticketNumber}} зарегистрирована',
    'Здравствуйте, {{recipientName}}!\n\nВаша заявка {{ticketNumber}} «{{title}}» зарегистрирована {{createdAt}}.\nКатегория: {{category}}. Приоритет: {{priority}}.\nСрок первой реакции: {{responseDueAt}}. Срок решения: {{resolutionDueAt}}.\n\nСледить за заявкой: {{ticketUrl}}',
  ),
  template(
    'TICKET_CREATED_OPERATOR',
    'Новая заявка (операторам)',
    ['routingResult', 'assigneeName', 'groupName'],
    'Новая заявка {{ticketNumber}}: {{title}}',
    'Поступила заявка {{ticketNumber}} «{{title}}» от {{requesterName}} ({{createdAt}}).\nКатегория: {{category}}. Приоритет: {{priority}}.\nМаршрутизация: {{routingResult}}.\n\nОткрыть заявку: {{ticketUrl}}',
  ),
  template(
    'TICKET_ASSIGNED_EXECUTOR',
    'Назначение исполнителя',
    ['assigneeName', 'groupName', 'responseDueAt', 'resolutionDueAt'],
    'Вам назначена заявка {{ticketNumber}}',
    'Здравствуйте, {{recipientName}}!\n\nЗаявка {{ticketNumber}} «{{title}}» назначена: исполнитель {{assigneeName}}, группа {{groupName}}.\nЗаявитель: {{requesterName}}. Приоритет: {{priority}}.\nСрок первой реакции: {{responseDueAt}}. Срок решения: {{resolutionDueAt}}.\n\nОткрыть заявку: {{ticketUrl}}',
  ),
  template(
    'TICKET_STATUS_CHANGED_REQUESTER',
    'Изменение статуса (заявителю)',
    ['comment'],
    'Заявка {{ticketNumber}}: статус «{{status}}»',
    'Здравствуйте, {{recipientName}}!\n\nСтатус заявки {{ticketNumber}} «{{title}}» изменен: {{status}}.\n{{comment}}\n\nПодробности: {{ticketUrl}}',
  ),
  template(
    'TICKET_RESOLVED_REQUESTER',
    'Заявка решена (заявителю)',
    ['resolution'],
    'Заявка {{ticketNumber}} решена: подтвердите решение',
    'Здравствуйте, {{recipientName}}!\n\nПо заявке {{ticketNumber}} «{{title}}» выполнено решение:\n{{resolution}}\n\nПодтвердите решение или сообщите, что проблема не решена: {{ticketUrl}}\nБез ответа заявка закроется автоматически.',
  ),
  template(
    'TICKET_CLOSED_REQUESTER',
    'Заявка закрыта (заявителю)',
    ['resolution'],
    'Заявка {{ticketNumber}} закрыта',
    'Здравствуйте, {{recipientName}}!\n\nЗаявка {{ticketNumber}} «{{title}}» закрыта.\nРешение: {{resolution}}\n\nОцените, пожалуйста, качество решения: {{ticketUrl}}',
  ),
  template(
    'TICKET_COMMENT_REQUESTER',
    'Комментарий сотрудника (заявителю)',
    ['comment'],
    'Новый комментарий к заявке {{ticketNumber}}',
    'Здравствуйте, {{recipientName}}!\n\nК заявке {{ticketNumber}} «{{title}}» добавлен комментарий:\n{{comment}}\n\nОтветить: {{ticketUrl}}',
  ),
  template(
    'TICKET_COMMENT_STAFF',
    'Комментарий заявителя (сотрудникам)',
    ['comment', 'assigneeName'],
    'Заявитель ответил по заявке {{ticketNumber}}',
    '{{requesterName}} добавил(а) комментарий к заявке {{ticketNumber}} «{{title}}»:\n{{comment}}\n\nОткрыть заявку: {{ticketUrl}}',
  ),
  template(
    'TICKET_REOPENED_STAFF',
    'Заявка возвращена в работу',
    ['comment', 'assigneeName'],
    'Заявка {{ticketNumber}} возвращена в работу',
    'Заявитель {{requesterName}} сообщил(а), что проблема по заявке {{ticketNumber}} «{{title}}» не решена.\nКомментарий: {{comment}}\nИсполнитель: {{assigneeName}}.\n\nОткрыть заявку: {{ticketUrl}}',
  ),
  template(
    'TICKET_ESCALATED',
    'Эскалация заявки',
    ['comment', 'assigneeName', 'groupName'],
    'Эскалация: заявка {{ticketNumber}}',
    'Заявка {{ticketNumber}} «{{title}}» эскалирована администратором.\nПричина: {{comment}}\nИсполнитель: {{assigneeName}}, группа: {{groupName}}. Приоритет: {{priority}}.\n\nОткрыть заявку: {{ticketUrl}}',
  ),
  template(
    'SLA_WARNING',
    'Угроза нарушения SLA',
    ['assigneeName', 'responseDueAt', 'resolutionDueAt'],
    'SLA под угрозой: заявка {{ticketNumber}}',
    'По заявке {{ticketNumber}} «{{title}}» приближается срок SLA.\nСрок первой реакции: {{responseDueAt}}. Срок решения: {{resolutionDueAt}}.\nИсполнитель: {{assigneeName}}.\n\nОткрыть заявку: {{ticketUrl}}',
  ),
  template(
    'SLA_BREACHED',
    'Нарушение SLA',
    ['assigneeName', 'responseDueAt', 'resolutionDueAt'],
    'Нарушен SLA: заявка {{ticketNumber}}',
    'По заявке {{ticketNumber}} «{{title}}» нарушен срок SLA.\nСрок первой реакции: {{responseDueAt}}. Срок решения: {{resolutionDueAt}}.\nИсполнитель: {{assigneeName}}. Приоритет: {{priority}}.\n\nОткрыть заявку: {{ticketUrl}}',
  ),
  {
    code: 'SLA_DIGEST_OPERATOR',
    name: 'Сводка по SLA (операторам)',
    subject: 'Сводка по срокам SLA',
    body: 'Здравствуйте, {{recipientName}}!\n\nЗаявки с угрозой или нарушением SLA:\n{{ticketsList}}',
    enabled: true,
    variables: ['recipientName', 'ticketsList'],
  },
];

/** Значения для предпросмотра. */
export const TEMPLATE_SAMPLE: Readonly<Record<string, string>> = {
  ticketNumber: '20260610-0042',
  title: 'Не печатает принтер в бухгалтерии',
  requesterName: 'Иван Петров',
  recipientName: 'Иван Петров',
  createdAt: '10.06.2026 09:15',
  category: 'Рабочая станция и периферия / Принтеры и плоттеры',
  priority: 'Средний',
  status: 'В работе',
  assigneeName: 'Сергей Морозов',
  groupName: 'Рабочие станции',
  responseDueAt: '10.06.2026 13:15',
  resolutionDueAt: '11.06.2026 14:15',
  resolution: 'Заменен картридж, печать проверена.',
  comment: 'Уточните, пожалуйста, модель принтера.',
  ticketUrl: 'https://helpdesk.example.local/tickets/42',
  routingResult: 'назначено группе «Рабочие станции», исполнитель Сергей Морозов',
  ticketsList:
    '- 20260610-0042 «Не печатает принтер в бухгалтерии»: решить до 11.06.2026 14:15 (под угрозой)\n- 20260610-0043 «Нет доступа к сетевой папке»: решить до 10.06.2026 18:00 (нарушен)',
};

export function seedTemplates(now: Date): NotificationTemplateDto[] {
  return SEED_TEMPLATES.map((item) => ({ ...structuredClone(item), updatedAt: toIsoDateTime(now) }));
}
