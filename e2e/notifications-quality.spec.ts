import AxeBuilder from '@axe-core/playwright';
import { Page, expect, test } from '@playwright/test';

import { loginAs } from './support/auth';

const FIREFOX_AXE_CRASH = 'AxeBuilder.analyze() crashes the page in Firefox on the notifications page';

async function seriousViolations(page: Page) {
  const builder = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']);
  const { violations } = await builder.analyze();
  return violations
    .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
    .map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target.join(' ')) }));
}

/** Демо-база: у оператора есть уведомления. Без анимаций axe не видит промежуточных цветов. */
async function openNotifications(page: Page, colorScheme: 'light' | 'dark'): Promise<void> {
  await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
  await loginAs(page, 'operator');
  await page.goto('/notifications');
  await expect(page.locator('li.item').first()).toBeVisible();
  await expect(page.locator('hd-skeleton')).toHaveCount(0);
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
}

for (const colorScheme of ['light', 'dark'] as const) {
  test(`/notifications has no serious violations in the ${colorScheme} theme`, async ({
    page,
    browserName,
  }) => {
    test.skip(browserName === 'firefox', FIREFOX_AXE_CRASH);
    await openNotifications(page, colorScheme);

    expect(await seriousViolations(page)).toEqual([]);
  });
}

test('the open notification menu has no serious violations', async ({ page, browserName }) => {
  test.skip(browserName === 'firefox', FIREFOX_AXE_CRASH);
  await openNotifications(page, 'light');
  await page
    .getByRole('banner')
    .getByRole('button', { name: /^Уведомления, непрочитанных: / })
    .click();
  const menu = page.getByRole('menu');
  await expect(menu.getByRole('menuitem', { name: 'Все уведомления', exact: true })).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: 'Загрузка…', exact: true })).toHaveCount(0);

  expect(await seriousViolations(page)).toEqual([]);
});
