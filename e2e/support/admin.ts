import { Page, expect } from '@playwright/test';

/** Подпись вкладки -> заголовок h2 ее страницы. */
export const ADMIN_HEADINGS = {
  Пользователи: 'Пользователи',
  Категории: 'Категории',
  Группы: 'Группы исполнителей',
  'SLA и приоритеты': 'SLA и приоритеты',
  Календарь: 'Рабочий календарь',
  Шаблоны: 'Шаблоны уведомлений',
  Журнал: 'Журнал',
} as const;

export type AdminTab = keyof typeof ADMIN_HEADINGS;

export async function openAdminTab(page: Page, label: AdminTab): Promise<void> {
  await page.getByRole('tab', { name: label, exact: true }).click();
  await expect(
    page.getByRole('heading', { level: 2, name: ADMIN_HEADINGS[label], exact: true }),
  ).toBeVisible();
}

export const uniq = (): string => Date.now().toString(36);
