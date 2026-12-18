import type { UserRole } from '@core/api/models';
import { ADMIN_ROLES, NOTIFICATION_ROLES, REPORT_ROLES, TICKET_ROLES } from '@core/auth/access';

export interface NavItem {
  path: string;
  label: string;
  icon: string;
  roles: readonly UserRole[];
  /** Подписи, отличающиеся от `label` для отдельных ролей. */
  labels?: Partial<Record<UserRole, string>>;
}

export const NAV_ITEMS: NavItem[] = [
  {
    path: '/tickets',
    label: 'Заявки',
    icon: 'inbox',
    roles: TICKET_ROLES,
    labels: { REQUESTER: 'Мои заявки' },
  },
  { path: '/tickets/new', label: 'Новая заявка', icon: 'add', roles: TICKET_ROLES },
  { path: '/analytics', label: 'Аналитика', icon: 'analytics', roles: REPORT_ROLES },
  { path: '/reports', label: 'Отчеты', icon: 'description', roles: REPORT_ROLES },
  { path: '/admin', label: 'Администрирование', icon: 'admin_panel_settings', roles: ADMIN_ROLES },
  { path: '/notifications', label: 'Уведомления', icon: 'notifications', roles: NOTIFICATION_ROLES },
];

export function navItemsFor(role: UserRole | undefined): Pick<NavItem, 'path' | 'label' | 'icon'>[] {
  if (!role) {
    return [];
  }
  return NAV_ITEMS.filter((item) => item.roles.includes(role)).map(({ path, label, icon, labels }) => ({
    path,
    label: labels?.[role] ?? label,
    icon,
  }));
}

/** Активен один пункт: с самым длинным путем, совпадающим с началом адреса. */
export function activeNavPath(url: string): string | undefined {
  const path = url.split(/[?#]/)[0] ?? '';
  return NAV_ITEMS.filter((item) => path === item.path || path.startsWith(`${item.path}/`)).sort(
    (a, b) => b.path.length - a.path.length,
  )[0]?.path;
}
