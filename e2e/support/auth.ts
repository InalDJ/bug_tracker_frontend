import { Page, expect } from '@playwright/test';

export const DEMO_PASSWORD = 'Demo2026';

/** Заполняет и отправляет форму входа на уже открытой странице. */
export async function submitLogin(page: Page, username: string, password = DEMO_PASSWORD): Promise<void> {
  await page.getByLabel('Логин').fill(username);
  // exact: подпись кнопки показа тоже содержит «пароль».
  await page.getByLabel('Пароль', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Войти' }).click();
}

export async function loginAs(page: Page, username: string, password = DEMO_PASSWORD): Promise<void> {
  await page.goto('/login');
  await submitLogin(page, username, password);
  await expect(page).not.toHaveURL(/\/login/);
}

export async function logout(page: Page): Promise<void> {
  // Имя кнопки меню пользователя зависит от ФИО и роли, поэтому она ищется по классу.
  await page.getByRole('banner').locator('button.who').click();
  await page.getByRole('menuitem', { name: 'Выйти', exact: true }).click();
  await expect(page).toHaveURL(/\/login/);
}
