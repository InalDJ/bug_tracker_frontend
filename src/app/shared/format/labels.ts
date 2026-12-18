import type { SlaState, TicketPriority, TicketStatus, UserRole } from '@core/api/models';

export type Tone = 'info' | 'primary' | 'warning' | 'success' | 'danger' | 'neutral';

export interface LabelMeta {
  label: string;
  icon: string;
  tone: Tone;
}

export const STATUS_META: Record<TicketStatus, LabelMeta> = {
  NEW: { label: 'Новая', icon: 'fiber_new', tone: 'info' },
  IN_PROGRESS: { label: 'В работе', icon: 'autorenew', tone: 'primary' },
  AWAITING_REQUESTER: { label: 'Ожидание', icon: 'hourglass_top', tone: 'warning' },
  RESOLVED: { label: 'Решена', icon: 'task_alt', tone: 'success' },
  CLOSED: { label: 'Закрыта', icon: 'check_circle', tone: 'neutral' },
  CANCELLED: { label: 'Отменена', icon: 'block', tone: 'neutral' },
};

export const PRIORITY_META: Record<TicketPriority, LabelMeta> = {
  CRITICAL: { label: 'Критический', icon: 'keyboard_double_arrow_up', tone: 'danger' },
  HIGH: { label: 'Высокий', icon: 'keyboard_arrow_up', tone: 'warning' },
  MEDIUM: { label: 'Средний', icon: 'drag_handle', tone: 'info' },
  LOW: { label: 'Низкий', icon: 'keyboard_arrow_down', tone: 'neutral' },
};

export const SLA_META: Record<SlaState, LabelMeta> = {
  OK: { label: 'В норме', icon: 'timer', tone: 'success' },
  WARNING: { label: 'Под угрозой', icon: 'warning', tone: 'warning' },
  BREACHED: { label: 'Нарушен', icon: 'error', tone: 'danger' },
  MET: { label: 'Выполнен', icon: 'check', tone: 'neutral' },
  NOT_APPLICABLE: { label: '-', icon: 'schedule', tone: 'neutral' },
};

export const ROLE_LABEL: Record<UserRole, string> = {
  REQUESTER: 'Заявитель',
  OPERATOR: 'Оператор',
  EXECUTOR: 'Исполнитель',
  ANALYST: 'Аналитик',
  ADMIN: 'Администратор',
};
