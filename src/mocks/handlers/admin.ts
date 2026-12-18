import type { ApiEndpoint } from '../endpoints';
import type { MockHandler } from '../router';
import { ADMIN_CATALOG_HANDLERS } from './admin-catalog';
import { ADMIN_JOURNAL_HANDLERS } from './admin-journal';
import { ADMIN_SETTINGS_HANDLERS } from './admin-settings';
import { ADMIN_TEMPLATE_HANDLERS } from './admin-templates';
import { ADMIN_USER_HANDLERS } from './admin-users';

export const ADMIN_HANDLERS: Partial<Record<ApiEndpoint, MockHandler>> = {
  ...ADMIN_USER_HANDLERS,
  ...ADMIN_CATALOG_HANDLERS,
  ...ADMIN_SETTINGS_HANDLERS,
  ...ADMIN_TEMPLATE_HANDLERS,
  ...ADMIN_JOURNAL_HANDLERS,
};
