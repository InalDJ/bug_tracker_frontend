import { Page } from '@playwright/test';

import { loginAs, logout } from './support/auth';
import { expect, test } from './support/fixtures';
import { createTicket, expectCard, fillStepOne } from './support/tickets';

const titleField = (page: Page) => page.getByRole('textbox', { name: 'Тема', exact: true });
const descriptionField = (page: Page) => page.getByRole('textbox', { name: 'Описание', exact: true });
const search = (page: Page) => page.getByRole('searchbox', { name: 'Поиск', exact: true });
const restored = (page: Page) => page.getByText('Восстановлен черновик');
const toast = (page: Page) => page.locator('mat-snack-bar-container');
const userMenu = (page: Page) => page.getByRole('banner').locator('button.who');
const shortcutsItem = (page: Page) => page.getByRole('menuitemcheckbox', { name: /Горячие клавиши/ });

async function waitForDraft(page: Page): Promise<void> {
  await page.waitForFunction(() =>
    Object.keys(localStorage).some((key) => key.startsWith('hd.ticketDraft.')),
  );
}

async function jumpTo(page: Page, number: string): Promise<void> {
  await expect(page.getByRole('heading', { level: 1, name: 'Заявки', exact: true })).toBeVisible();
  await page.keyboard.press('/');
  await expect(search(page)).toBeFocused();
  await page.keyboard.type(number);
  await page.keyboard.press('Enter');
}

test('the draft survives a reload and is gone after the ticket is created', async ({ page }) => {
  const title = 'Не работает сканер';
  await loginAs(page, 'user');
  await page.goto('/tickets/new');
  await fillStepOne(page, title);
  await waitForDraft(page);

  await page.reload();

  await expect(titleField(page)).toHaveValue(title);
  await expect(descriptionField(page)).toHaveValue('Подробности проблемы');
  await expect(restored(page)).toBeVisible();
  await page.getByRole('button', { name: 'Отправить', exact: true }).click();
  await expectCard(page, title);

  await page.goto('/tickets/new');
  await expect(titleField(page)).toHaveValue('');
  await expect(descriptionField(page)).toHaveValue('');
  await expect(restored(page)).toHaveCount(0);
});

test('an explicit logout removes the draft', async ({ page }) => {
  await loginAs(page, 'user');
  await page.goto('/tickets/new');
  await fillStepOne(page, 'Не работает мышь');
  await waitForDraft(page);

  await page.goto('/tickets');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await logout(page);
  await loginAs(page, 'user');
  await page.goto('/tickets/new');

  await expect(titleField(page)).toHaveValue('');
  await expect(restored(page)).toHaveCount(0);
});

test('hotkeys open the form and the search and can be turned off', async ({ page }) => {
  await loginAs(page, 'user');
  await page.goto('/tickets');
  await expect(page.getByRole('heading', { level: 1, name: 'Мои заявки', exact: true })).toBeVisible();
  await page.keyboard.press('c');
  await expect(page).toHaveURL(/\/tickets\/new$/);

  await titleField(page).press('c');
  await expect(titleField(page)).toHaveValue('c');
  await expect(page).toHaveURL(/\/tickets\/new$/);

  await createTicket(page, 'Не работает веб-камера');
  await page.keyboard.press('/');
  await expect(page).toHaveURL(/\/tickets$/);
  await expect(search(page)).toBeFocused();
  await expect(search(page)).toHaveValue('');

  await userMenu(page).click();
  await shortcutsItem(page).click();
  await expect(shortcutsItem(page)).toBeHidden();
  await page.keyboard.press('c');
  await userMenu(page).click();
  await expect(shortcutsItem(page)).toHaveAttribute('aria-checked', 'false');
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/\/tickets$/);
});

test('Enter with a full number opens the ticket only for those who see it', async ({ page }) => {
  const title = 'Не работает гарнитура';
  await loginAs(page, 'user');
  await createTicket(page, title);
  await expect(toast(page)).toContainText('Заявка №');
  const number = /№ (\d{8}-\d{4,})/.exec((await toast(page).textContent()) ?? '')?.[1] ?? '';
  expect(number).not.toBe('');
  await logout(page);

  await loginAs(page, 'operator');
  await page.goto('/tickets?view=queue');
  await jumpTo(page, number);
  await expectCard(page, title);
  await logout(page);

  // Новая заявка без категории этому исполнителю не видна.
  await loginAs(page, 'exec.net');
  await page.goto('/tickets');
  await jumpTo(page, number);
  await expect(toast(page)).toContainText('не найдена или недоступна');
  await expect(page).toHaveURL(/\/tickets(\?.*)?$/);
});
