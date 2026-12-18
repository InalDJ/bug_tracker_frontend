import type { UserRole } from '../api/models';

export const TICKET_ROLES: readonly UserRole[] = ['REQUESTER', 'OPERATOR', 'EXECUTOR', 'ADMIN'];
export const REPORT_ROLES: readonly UserRole[] = ['ANALYST', 'ADMIN'];
export const ADMIN_ROLES: readonly UserRole[] = ['ADMIN'];
export const NOTIFICATION_ROLES: readonly UserRole[] = TICKET_ROLES;

export const START_URL: Record<UserRole, string> = {
  REQUESTER: '/tickets',
  OPERATOR: '/tickets?view=queue',
  EXECUTOR: '/tickets?view=mine',
  ANALYST: '/analytics',
  ADMIN: '/tickets?view=all',
};
