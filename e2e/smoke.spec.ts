import { expect, test } from '@playwright/test';

import { loginAs } from './support/auth';

test('opens /dev/ui without console errors and shows the demo banner', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(message.text());
    }
  });
  page.on('pageerror', (error) => errors.push(error.message));

  await loginAs(page, 'admin');
  await page.goto('/dev/ui');

  await expect(page.getByRole('heading', { level: 1, name: 'UI-кит' })).toBeVisible();
  await expect(page.getByText('Демо-режим: данные не сохраняются на сервере')).toBeVisible();
  // Спрайт иконок загружается после первого рендера.
  await page.waitForLoadState('networkidle');
  expect(errors).toEqual([]);
});

test('keeps the dark theme after a reload without a flash', async ({ page }) => {
  await loginAs(page, 'admin');
  await page.goto('/dev/ui');
  await page.getByRole('button', { name: 'Тема оформления' }).click();
  await page.getByRole('menuitemradio', { name: 'Темная', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

  await page.reload({ waitUntil: 'domcontentloaded' });

  // Без ожидания: атрибут обязан быть уже на domcontentloaded.
  expect(await page.locator('html').getAttribute('data-theme')).toBe('dark');
});

test('shows the not found page for an unknown path', async ({ page }) => {
  await page.goto('/no-such-page');

  await expect(page.getByRole('heading', { level: 1, name: 'Страница не найдена' })).toBeVisible();
});
