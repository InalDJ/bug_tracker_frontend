import type { TicketPriority } from '@core/api/models';

export interface PriorityOption {
  value: TicketPriority | null;
  label: string;
  hint?: string;
}

export const PRIORITY_OPTIONS: readonly PriorityOption[] = [
  { value: null, label: 'Не знаю, определит служба поддержки' },
  { value: 'CRITICAL', label: 'Критический', hint: 'Работа полностью остановлена, дедлайн сегодня' },
  { value: 'HIGH', label: 'Высокий', hint: 'Работа серьезно затруднена, обходного пути нет' },
  { value: 'MEDIUM', label: 'Средний', hint: 'Работа возможна с неудобством, дедлайн не сегодня' },
  { value: 'LOW', label: 'Низкий', hint: 'Не мешает работе: вопрос, пожелание' },
];
