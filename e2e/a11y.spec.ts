import AxeBuilder from '@axe-core/playwright';
import { Page, expect, test } from '@playwright/test';

import { loginAs, submitLogin } from './support/auth';

async function seriousViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  return violations
    .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
    .map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target.join(' ')) }));
}

async function openLogin(page: Page): Promise<void> {
  await page.goto('/login');
  await expect(page.getByRole('heading', { level: 1, name: 'Вход в систему' })).toBeVisible();
}

async function openProfile(page: Page): Promise<void> {
  await loginAs(page, 'user');
  await page.goto('/profile');
  await expect(page.getByRole('heading', { level: 1, name: 'Профиль' })).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  // Без анимаций axe не видит промежуточных цветов.
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
});

test.describe('/dev/ui', () => {
  // Firefox иногда роняет эту тяжелую страницу ("Page crashed" в frame.evaluate) при параллельных
  // воркерах: наблюдалось в фазах 1 и 2.
  test.describe.configure({ retries: 1 });

  test.beforeEach(async ({ page }) => {
    await loginAs(page, 'admin');
    await page.goto('/dev/ui');
    await expect(page.getByRole('heading', { level: 1, name: 'UI-кит' })).toBeVisible();
  });

  test('/dev/ui has no serious violations in the light theme', async ({ page }) => {
    expect(await seriousViolations(page)).toEqual([]);
  });

  test('/dev/ui has no serious violations in the dark theme', async ({ page }) => {
    await page.getByRole('button', { name: 'Тема оформления' }).click();
    await page.getByRole('menuitemradio', { name: 'Темная', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.getByRole('menu')).toBeHidden();

    expect(await seriousViolations(page)).toEqual([]);
  });

  test('the confirm dialog has no serious violations', async ({ page }) => {
    await page.getByRole('button', { name: 'Открыть подтверждение' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();

    expect(await seriousViolations(page)).toEqual([]);
  });
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`/login has no serious violations in the ${colorScheme} theme`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await openLogin(page);

    expect(await seriousViolations(page)).toEqual([]);
  });
}

test('/login with an error has no serious violations', async ({ page }) => {
  await openLogin(page);
  await submitLogin(page, 'user', 'Wrong2026');
  await expect(page.getByRole('alert').filter({ hasText: 'Неверный логин или пароль' })).toBeVisible();

  expect(await seriousViolations(page)).toEqual([]);
});

test('/change-password has no serious violations', async ({ page }) => {
  await loginAs(page, 'newbie');
  await expect(page.getByRole('heading', { level: 1, name: 'Смена пароля' })).toBeVisible();

  expect(await seriousViolations(page)).toEqual([]);
});

test('/profile has no serious violations in the light theme', async ({ page }) => {
  await openProfile(page);

  expect(await seriousViolations(page)).toEqual([]);
});

test('/profile has no serious violations in the dark theme', async ({ page }) => {
  await openProfile(page);
  await page.getByRole('radio', { name: 'Темная', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

  expect(await seriousViolations(page)).toEqual([]);
});
