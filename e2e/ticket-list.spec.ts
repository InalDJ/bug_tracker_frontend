import { loginAs } from './support/auth';
import { expect, test } from './support/fixtures';
import { createTicket } from './support/tickets';

test('shows the list as cards at 375', async ({ page }) => {
  const title = 'Не открывается сетевая папка';
  await page.setViewportSize({ width: 375, height: 812 });
  await loginAs(page, 'user');
  await createTicket(page, title);

  await page.goto('/tickets');

  const link = page.getByRole('link', { name: title, exact: true });
  await expect(page.getByRole('listitem').filter({ has: link })).toBeVisible();
  await expect(page.getByRole('table')).toHaveCount(0);
});

test('restores the list filters after a reload', async ({ page }) => {
  await loginAs(page, 'admin');
  await page.goto('/tickets?view=all');

  const status = page.getByRole('combobox', { name: 'Статус', exact: true });
  await status.click();
  await page.getByRole('option', { name: 'Новая', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/status=NEW/);

  const search = page.getByRole('searchbox', { name: 'Поиск' });
  await search.fill('принтер');
  await expect(page).toHaveURL(/[?&]q=/);
  const url = page.url();

  await page.reload();

  await expect(page).toHaveURL(url);
  await expect(search).toHaveValue('принтер');
  await expect(status).toContainText('Новая');
  await expect(page.getByRole('button', { name: /^Статус: Новая/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Ничего не найдено', exact: true })).toBeVisible();
});
