import { test as base, expect } from '@playwright/test';

export const test = base.extend({
  page: async ({ page }, use) => {
    if (process.env['E2E_TARGET'] !== 'integration') {
      await page.addInitScript(() => localStorage.setItem('hd.mock.seed', 'empty'));
    }
    await use(page);
  },
});

export { expect };
