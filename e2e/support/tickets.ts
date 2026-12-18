import { Page, expect } from '@playwright/test';

export const details = (page: Page) => page.getByRole('complementary', { name: 'Свойства заявки' });

/** Нажимает кнопку в панели действий карточки. */
export async function act(page: Page, label: string): Promise<void> {
  await page
    .getByRole('group', { name: 'Действия с заявкой', exact: true })
    .getByRole('button', { name: label, exact: true })
    .click();
}

export async function fillDialog(
  page: Page,
  title: string,
  fieldLabel: string,
  text: string,
  confirm: string,
): Promise<void> {
  const dialog = page.getByRole('dialog', { name: title, exact: true });
  const field = dialog.getByRole('textbox', { name: fieldLabel, exact: true });
  await expect(field).toBeFocused();
  await field.fill(text);
  await dialog.getByRole('button', { name: confirm, exact: true }).click();
  await expect(dialog).toBeHidden();
}

export async function expectStatus(page: Page, label: string): Promise<void> {
  // «Решена» и «Закрыта» есть и среди подписей дат, поэтому проверяется значение после «Статус».
  await expect(details(page).locator('dt:text-is("Статус") + dd')).toHaveText(label);
}

export async function fillStepOne(page: Page, title: string): Promise<void> {
  await page.getByRole('textbox', { name: 'Тема', exact: true }).fill(title);
  await page.getByRole('textbox', { name: 'Описание', exact: true }).fill('Подробности проблемы');
}

export async function pickCategory(page: Page, query: string, option: string): Promise<void> {
  await page.getByRole('combobox', { name: 'Категория', exact: true }).fill(query);
  await page.getByRole('option', { name: option, exact: true }).click();
}

export async function expectCard(page: Page, title: string): Promise<void> {
  await expect(page).toHaveURL(/\/tickets\/\d+$/);
  await expect(page.getByRole('heading', { level: 1, name: title, exact: true })).toBeVisible();
}

/** Создает заявку мастером с первого шага и оставляет открытой ее карточку. */
export async function createTicket(page: Page, title: string): Promise<void> {
  await page.goto('/tickets/new');
  await fillStepOne(page, title);
  await page.getByRole('button', { name: 'Отправить', exact: true }).click();
  await expectCard(page, title);
}
