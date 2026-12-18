import { Page, expect, test } from '@playwright/test';

import { loginAs, submitLogin } from './support/auth';

const mockOnly = process.env['E2E_TARGET'] === 'integration';

interface HdMockWindow {
  hdMock: {
    setLatency(min: number, max: number): void;
    setTokenTtl(seconds: number): void;
    failNext(key: string, status: number, code?: string): void;
  };
}

const REQUESTER_NAV = ['Мои заявки', 'Новая заявка', 'Уведомления'];
const STAFF_NAV = ['Заявки', 'Новая заявка', 'Уведомления'];

const ROLES = [
  { username: 'user', url: '/tickets', heading: 'Мои заявки', nav: REQUESTER_NAV },
  { username: 'operator', url: '/tickets?view=queue', heading: 'Заявки', nav: STAFF_NAV },
  { username: 'exec.net', url: '/tickets?view=mine', heading: 'Заявки', nav: STAFF_NAV },
  { username: 'analyst', url: '/analytics', heading: 'Аналитика', nav: ['Аналитика', 'Отчеты'] },
  {
    username: 'admin',
    url: '/tickets?view=all',
    heading: 'Заявки',
    nav: ['Заявки', 'Новая заявка', 'Аналитика', 'Отчеты', 'Администрирование', 'Уведомления'],
  },
];

function heading(page: Page, name: string) {
  return page.getByRole('heading', { level: 1, name, exact: true });
}

function loginAlert(page: Page, text: string | RegExp) {
  return page.getByRole('alert').filter({ hasText: text });
}

async function logoutViaMenu(page: Page): Promise<void> {
  await page.getByRole('button', { name: /Иван Петров/ }).click();
  await page.getByRole('menuitem', { name: 'Выйти' }).click();
}

for (const role of ROLES) {
  test(`${role.username} lands on the start page with the role navigation`, async ({ page }) => {
    await loginAs(page, role.username);

    await expect(page).toHaveURL(role.url);
    await expect(heading(page, role.heading)).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Основное меню' }).getByRole('link')).toHaveText(
      role.nav,
    );
  });
}

for (const credentials of [
  // user2: неудачные попытки не должны блокировать user в интеграции.
  { title: 'a wrong password', username: 'user2', password: 'Wrong2026' },
  { title: 'a blocked account', username: 'blocked', password: undefined },
]) {
  test(`rejects ${credentials.title}`, async ({ page }) => {
    await page.goto('/login');
    await submitLogin(page, credentials.username, credentials.password);

    await expect(loginAlert(page, 'Неверный логин или пароль')).toBeVisible();
    await expect(page).toHaveURL('/login');
  });
}

test('reports too many login attempts', async ({ page }) => {
  test.skip(mockOnly, 'needs window.hdMock');
  await page.goto('/login');
  await expect(heading(page, 'Вход в систему')).toBeVisible();
  await page.evaluate(() => (window as unknown as HdMockWindow).hdMock.setLatency(0, 0));

  for (let attempt = 0; attempt < 5; attempt++) {
    await submitLogin(page, 'user', 'Wrong2026');
    // Пароль очищается после ответа 401.
    await expect(page.getByLabel('Пароль', { exact: true })).toHaveValue('');
  }
  await submitLogin(page, 'user', 'Wrong2026');

  await expect(loginAlert(page, /Слишком много попыток\. Повторите через \d+ мин/)).toBeVisible();
});

for (const denied of [
  { username: 'user', url: '/admin' },
  { username: 'analyst', url: '/tickets' },
]) {
  test(`forbids ${denied.url} for ${denied.username}`, async ({ page }) => {
    await loginAs(page, denied.username);
    await page.goto(denied.url);

    await expect(page).toHaveURL('/forbidden');
    await expect(heading(page, 'Нет доступа')).toBeVisible();
  });
}

test('returns to the requested page after login', async ({ page }) => {
  await page.goto('/tickets?view=all');
  await expect(page).toHaveURL('/login?returnUrl=%2Ftickets%3Fview%3Dall');

  await submitLogin(page, 'admin');

  await expect(page).toHaveURL('/tickets?view=all');
});

for (const returnUrl of ['%2F%2Fevil.example', 'https%3A%2F%2Fevil.example']) {
  test(`ignores the external returnUrl ${returnUrl}`, async ({ page }) => {
    await page.goto(`/login?returnUrl=${returnUrl}`);
    await submitLogin(page, 'user');

    await expect(page).toHaveURL('/tickets');
  });
}

test('ends the session when the token expires', async ({ page }) => {
  test.skip(mockOnly, 'needs window.hdMock');
  await page.goto('/login');
  await expect(heading(page, 'Вход в систему')).toBeVisible();
  // Настройки мока живут до перезагрузки, поэтому дальше без goto.
  await page.evaluate(() => (window as unknown as HdMockWindow).hdMock.setTokenTtl(4));
  await submitLogin(page, 'user');

  await expect(page).toHaveURL('/login?returnUrl=%2Ftickets', { timeout: 10_000 });
  await expect(page.locator('mat-snack-bar-container')).toContainText('Сессия истекла. Войдите снова.');

  await page.evaluate(() => (window as unknown as HdMockWindow).hdMock.setTokenTtl(86400));
  await submitLogin(page, 'user');
  await expect(page).toHaveURL('/tickets');
});

for (const broken of [
  { title: 'an expired stored session', key: 'hd.expiresAt', value: '2000-01-01T00:00:00.000Z' },
  { title: 'a rejected token', key: 'hd.accessToken', value: 'mock.broken.sig' },
]) {
  test(`asks to log in again after reload with ${broken.title}`, async ({ page }) => {
    await loginAs(page, 'user');
    await page.goto('/profile');
    await expect(heading(page, 'Профиль')).toBeVisible();

    await page.evaluate(({ key, value }) => localStorage.setItem(key, value), broken);
    await page.reload();

    await expect(page).toHaveURL('/login?returnUrl=%2Fprofile');
    await submitLogin(page, 'user');
    await expect(page).toHaveURL('/profile');
  });
}

test('forces a newbie to change the password', async ({ page }) => {
  test.skip(mockOnly, 'mutates seed newbie; enable after e2e 7 creates a fresh user');
  await loginAs(page, 'newbie');
  await expect(page).toHaveURL('/change-password');

  await page.goto('/tickets');
  await expect(page).toHaveURL('/change-password');

  const current = page.getByLabel('Текущий пароль', { exact: true });
  const next = page.getByLabel('Новый пароль', { exact: true });
  const confirm = page.getByLabel('Повторите новый пароль', { exact: true });
  await next.fill('short');
  await expect(page.getByRole('listitem').filter({ hasText: 'От 8 до 72 символов' })).toContainText(
    'не выполнено',
  );

  await next.fill('NewPass2026');
  await confirm.fill('NewPass2027');
  await confirm.blur();
  await expect(page.getByText('Пароли не совпадают')).toBeVisible();

  await current.fill('Demo2026');
  await confirm.fill('NewPass2026');
  await page.getByRole('button', { name: 'Сменить пароль' }).click();

  await expect(page.locator('mat-snack-bar-container')).toContainText('Пароль изменен');
  await expect(page).toHaveURL('/tickets');
  await page.reload();
  await expect(heading(page, 'Мои заявки')).toBeVisible();
  await expect(page).toHaveURL('/tickets');
});

test('ends a live session on 401', async ({ page }) => {
  test.skip(mockOnly, 'needs window.hdMock');
  await loginAs(page, 'user');
  await page.goto('/profile');
  await expect(heading(page, 'Профиль')).toBeVisible();
  await page.evaluate(() =>
    (window as unknown as HdMockWindow).hdMock.failNext('POST /api/auth/change-password', 401),
  );

  await page.getByLabel('Текущий пароль', { exact: true }).fill('Demo2026');
  await page.getByLabel('Новый пароль', { exact: true }).fill('NewPass2026');
  await page.getByLabel('Повторите новый пароль', { exact: true }).fill('NewPass2026');
  await page.getByRole('button', { name: 'Сменить пароль' }).click();

  await expect(page).toHaveURL('/login?returnUrl=%2Fprofile');
  await expect(page.locator('mat-snack-bar-container')).toContainText('Сессия завершена. Войдите снова.');
});

test('logs out from the user menu', async ({ page }) => {
  await loginAs(page, 'user');
  await logoutViaMenu(page);
  await expect(page).toHaveURL('/login');

  await page.goto('/tickets');
  await expect(page).toHaveURL('/login?returnUrl=%2Ftickets');
});

test('redirects a logged-in user away from the login page', async ({ page }) => {
  await loginAs(page, 'user');
  await page.goto('/login');

  await expect(page).toHaveURL('/tickets');
});

test('logs out in other tabs too', async ({ page, context }) => {
  await loginAs(page, 'user');
  const other = await context.newPage();
  await other.goto('/profile');
  await expect(heading(other, 'Профиль')).toBeVisible();

  await logoutViaMenu(page);

  await expect(other).toHaveURL('/login?returnUrl=%2Fprofile');
});

test('shows the profile, checks the current password and switches the theme', async ({ page }) => {
  await loginAs(page, 'user2');
  await page.goto('/profile');
  const account = page.getByRole('main').locator('dl');
  for (const value of ['Мария Орлова', 'user2', 'Заявитель']) {
    await expect(account.getByText(value, { exact: true })).toBeVisible();
  }

  await page.getByLabel('Текущий пароль', { exact: true }).fill('Wrong2026');
  await page.getByLabel('Новый пароль', { exact: true }).fill('NewPass2026');
  await page.getByLabel('Повторите новый пароль', { exact: true }).fill('NewPass2026');
  await page.getByRole('button', { name: 'Сменить пароль' }).click();
  await expect(page.locator('mat-form-field').filter({ hasText: 'Текущий пароль' })).toContainText(
    'Текущий пароль указан неверно.',
  );

  await page.getByRole('radio', { name: 'Темная', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});
