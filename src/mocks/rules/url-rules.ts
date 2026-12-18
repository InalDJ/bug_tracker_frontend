import type { UserRole } from '@core/api/models';

export type Access = 'public' | 'authenticated' | readonly UserRole[];

interface RoleRule {
  method?: string;
  path: RegExp;
  access: Access;
}

const NOT_ANALYST: readonly UserRole[] = ['REQUESTER', 'OPERATOR', 'EXECUTOR', 'ADMIN'];
const STAFF: readonly UserRole[] = ['OPERATOR', 'EXECUTOR', 'ADMIN'];

/** URL-правила plan_backend 15; действует первое подходящее. */
export const ROLE_RULES: readonly RoleRule[] = [
  { method: 'POST', path: /^\/api\/auth\/login$/, access: 'public' },
  { path: /^\/api\/admin\//, access: ['ADMIN'] },
  { path: /^\/api\/reports\//, access: ['ANALYST', 'ADMIN'] },
  { method: 'POST', path: /^\/api\/tickets\/\d+\/escalate$/, access: ['ADMIN'] },
  { path: /^\/api\/(tickets|attachments)(\/|$)/, access: NOT_ANALYST },
  { path: /^\/api\/(groups|users)$/, access: STAFF },
  { path: /^\/api\/priority-matrix$/, access: ['OPERATOR', 'ADMIN'] },
  { path: /^\/api\/(categories$|notifications(\/|$))/, access: NOT_ANALYST },
];

export function accessFor(method: string, path: string): Access {
  const rule = ROLE_RULES.find((item) => (!item.method || item.method === method) && item.path.test(path));
  return rule?.access ?? 'authenticated';
}
