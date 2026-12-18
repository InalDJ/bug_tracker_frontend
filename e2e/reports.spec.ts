import { readFile } from 'node:fs/promises';

import { expect, test } from '@playwright/test';

import { loginAs } from './support/auth';
import { isoDay, kpi, pickLast30Days } from './support/reports';

// Сценарии идут на демо-данных, поэтому фикстура с пустой базой здесь не используется.
test('scenario 6: an analyst reviews the dashboard, compares periods and exports a report', async ({
  page,
}) => {
  const start = isoDay(-29);
  const end = isoDay(0);
  const mainPeriod = new RegExp(`start=${start}&end=${end}`);

  await loginAs(page, 'analyst');
  await expect(page).toHaveURL(/\/analytics/);
  await expect(page.getByRole('heading', { level: 1, name: 'Аналитика', exact: true })).toBeVisible();

  await pickLast30Days(page);
  await expect(page).toHaveURL(mainPeriod);

  await expect(kpi(page, 'Всего заявок за период')).toHaveText('30');
  await expect(kpi(page, 'Закрыто')).toHaveText('5');
  await expect(kpi(page, 'Среднее время закрытия, ч')).toHaveText('1,5');
  await expect(kpi(page, 'В срок SLA, 4 из 5')).toHaveText('80,0%');
  await expect(kpi(page, 'Среднее время первой реакции, ч')).toHaveText('0,5');
  await expect(kpi(page, 'Средняя оценка из 2')).toHaveText('4,5');

  const statuses = page.getByRole('region', { name: 'По статусам', exact: true });
  await statuses.locator('summary').click();
  const closed = statuses
    .getByRole('row')
    .filter({ has: page.getByRole('rowheader', { name: 'Закрыта', exact: true }) });
  await expect(closed.getByRole('cell')).toHaveText(['5']);

  await expect(page.locator('hd-chart canvas')).toHaveCount(5);

  await page.getByRole('link', { name: 'Отчеты', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Отчеты', exact: true })).toBeVisible();
  // Ссылка меню не переносит параметры, поэтому период выбирается заново.
  await pickLast30Days(page);
  await expect(page).toHaveURL(mainPeriod);

  await page.getByRole('switch', { name: 'Сравнить с периодом', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`compareStart=${isoDay(-59)}&compareEnd=${isoDay(-30)}`));
  const total = page
    .getByRole('table', { name: 'Сводка показателей', exact: true })
    .getByRole('row')
    .filter({ has: page.getByRole('rowheader', { name: 'Всего заявок', exact: true }) });
  await expect(total.getByRole('cell')).toHaveText(['30', '0', '+30']);

  const downloadEvent = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Выгрузить в Excel', exact: true }).click();
  const download = await downloadEvent;
  expect(download.suggestedFilename()).toBe(
    `report_${start.replaceAll('-', '')}_${end.replaceAll('-', '')}.xlsx`,
  );
  const content = await readFile(await download.path());
  expect(content.subarray(0, 2).toString('latin1')).toBe('PK');

  await page.goto('/tickets');
  await expect(page).toHaveURL(/\/forbidden/);
});

test('a requester cannot open the analytics', async ({ page }) => {
  await loginAs(page, 'user');
  await page.goto('/analytics');
  await expect(page).toHaveURL(/\/forbidden/);
});
