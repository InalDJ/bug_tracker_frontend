import { Page } from '@playwright/test';

import { uniq } from './support/admin';
import { loginAs, logout } from './support/auth';
import { expect, test } from './support/fixtures';
import { act, createTicket, expectCard, expectStatus, fillDialog } from './support/tickets';

const bell = (page: Page, name: string | RegExp) =>
  page.getByRole('banner').getByRole('button', { name, exact: true });

const heading = (page: Page) => page.getByRole('heading', { level: 1, name: 'Уведомления', exact: true });

test('S10: notifications reach the operator and the requester', async ({ page }) => {
  const id = uniq();
  const title = `Уведомления ${id}`;
  const question = 'Уточните модель принтера';
  const secret = `Секрет ${id}`;
  await loginAs(page, 'user');
  await createTicket(page, title);
  await logout(page);

  await loginAs(page, 'operator');
  await bell(page, /^Уведомления, непрочитанных: 1$/).click();
  await page.getByRole('menuitem').filter({ hasText: title }).click();
  await expectCard(page, title);
  await expect(bell(page, 'Уведомления')).toBeVisible();

  await act(page, 'Принять и запросить уточнение');
  await fillDialog(page, 'Принять и запросить уточнение', 'Вопрос заявителю', question, 'Отправить вопрос');
  await expectStatus(page, 'Ожидание');
  await page.getByRole('switch', { name: 'Внутренний комментарий' }).click();
  const field = page.getByRole('textbox', { name: 'Комментарий', exact: true });
  await field.fill(secret);
  await page.getByRole('button', { name: 'Отправить', exact: true }).click();
  await expect(field).toHaveValue('');
  await expect(page.getByText(secret, { exact: true })).toBeVisible();
  await logout(page);

  await loginAs(page, 'user');
  await expect(bell(page, /^Уведомления, непрочитанных: 2$/)).toBeVisible();
  await page
    .getByRole('navigation', { name: 'Основное меню' })
    .getByRole('link', { name: 'Уведомления', exact: true })
    .click();
  await expect(heading(page)).toBeVisible();
  await expect(page.getByText(question)).toBeVisible();
  await expect(page.getByText(secret)).toHaveCount(0);

  await page.getByRole('switch', { name: 'Только непрочитанные', exact: true }).click();
  await expect(page).toHaveURL(/unread=true/);
  await expect(page.locator('li.item')).toHaveCount(2);
  await page
    .getByRole('main')
    .getByRole('button', { name: 'Отметить все прочитанными', exact: true })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Непрочитанных уведомлений нет', exact: true }),
  ).toBeVisible();
  await expect(bell(page, 'Уведомления')).toBeVisible();
});

test('signing out in one tab sends the notifications tab to the login page', async ({ page }) => {
  await loginAs(page, 'user');
  await page.goto('/tickets');
  // window.open копирует sessionStorage, поэтому вторая вкладка видит ту же мок-базу.
  const [popup] = await Promise.all([
    page.waitForEvent('popup'),
    page.evaluate(() => {
      window.open('/notifications', '_blank');
    }),
  ]);
  await expect(heading(popup)).toBeVisible();

  await logout(page);
  await expect(popup).toHaveURL(/\/login\?returnUrl=%2Fnotifications/);

  await loginAs(page, 'user');
  await expect(popup).toHaveURL(/\/notifications$/);
});

test('the notification menu works from the keyboard', async ({ page }) => {
  const title = `Уведомления ${uniq()}`;
  await loginAs(page, 'user');
  await createTicket(page, title);
  await logout(page);
  await loginAs(page, 'operator');
  await page.goto('/tickets');

  const trigger = bell(page, /^Уведомления, непрочитанных: 1$/);
  await trigger.focus();
  await page.keyboard.press('Enter');
  const menu = page.getByRole('menu');
  const items = menu.getByRole('menuitem');
  await expect(items.first()).toContainText(title);
  await expect(items.first()).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(items.nth(1)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(trigger).toBeFocused();
});
