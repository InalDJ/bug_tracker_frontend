import { Page, expect, test } from '@playwright/test';

import { loginAs } from './support/auth';

const VIEWPORTS = [
  { width: 1366, height: 768 },
  { width: 768, height: 1024 },
  { width: 375, height: 812 },
];

async function waitForPage(page: Page, heading: string): Promise<void> {
  await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
  await page.waitForLoadState('networkidle');
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
}

async function openDevUi(page: Page): Promise<void> {
  await loginAs(page, 'admin');
  await page.goto('/dev/ui');
  await waitForPage(page, 'UI-кит');
}

async function expectNoHorizontalScroll(page: Page): Promise<void> {
  const { scrollWidth, innerWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(scrollWidth).toBeLessThanOrEqual(innerWidth);
}

for (const viewport of VIEWPORTS) {
  test(`has no horizontal scroll at ${viewport.width}x${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await openDevUi(page);

    await expectNoHorizontalScroll(page);
  });

  test(`/login has no horizontal scroll at ${viewport.width}x${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('/login');
    await waitForPage(page, 'Вход в систему');

    await expectNoHorizontalScroll(page);
  });

  test(`/profile has no horizontal scroll at ${viewport.width}x${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await loginAs(page, 'user');
    await page.goto('/profile');
    await waitForPage(page, 'Профиль');

    await expectNoHorizontalScroll(page);
  });
}

test('opens the menu with the button at 375 and closes it with Escape', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await openDevUi(page);
  const menuButton = page.getByRole('button', { name: 'Меню', exact: true });
  const nav = page.getByRole('navigation', { name: 'Основное меню' });
  await expect(nav).toBeHidden();

  await menuButton.click();
  await expect(nav).toBeVisible();
  // Фокус переходит в панель после ее открытия; Escape слушает сама панель.
  await expect(nav.getByRole('link').first()).toBeFocused();
  await page.keyboard.press('Escape');

  await expect(nav).toBeHidden();
  await expect(menuButton).toBeFocused();
});
