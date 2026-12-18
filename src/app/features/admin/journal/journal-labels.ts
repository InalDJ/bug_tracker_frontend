import type { EmailStatus, SecurityEventType } from '@core/api/admin-models';

export const SECURITY_EVENT_LABEL: Record<SecurityEventType, string> = {
  LOGIN_SUCCESS: 'Успешный вход',
  LOGIN_FAILURE: 'Неудачный вход',
  LOGIN_LOCKED: 'Вход заблокирован',
  ACCESS_DENIED: 'Отказ в доступе',
  TOKEN_REJECTED: 'Токен отклонен',
  PASSWORD_CHANGED: 'Смена пароля',
  PASSWORD_RESET: 'Сброс пароля',
  USER_CREATED: 'Создан пользователь',
  USER_UPDATED: 'Изменен пользователь',
  SETTINGS_CHANGED: 'Изменены настройки',
};

export const EMAIL_STATUS_META: Record<EmailStatus, { label: string; icon: string }> = {
  PENDING: { label: 'В очереди', icon: 'schedule' },
  SENT: { label: 'Отправлено', icon: 'check_circle' },
  FAILED: { label: 'Ошибка', icon: 'error' },
};
