import { Page, TestInfo, expect, test } from '@playwright/test';

import { uniq } from './support/admin';
import { loginAs } from './support/auth';
import { noHorizontalScroll, unreachableScrollAreas } from './support/reports';
import { createTicket } from './support/tickets';

const VIEWPORTS = [
  { width: 1366, height: 768 },
  { width: 768, height: 1024 },
  { width: 375, height: 812 },
];

const REQUESTER_VIEWPORTS = [
  { width: 360, height: 740 },
  { width: 320, height: 640 },
];

const h1 = (page: Page, name: string) => page.getByRole('heading', { level: 1, name, exact: true });

/** Снимок прикладывается к отчету; эталонных изображений нет. */
async function check(page: Page, testInfo: TestInfo, label: string): Promise<void> {
  await expect(page.locator('hd-skeleton')).toHaveCount(0);
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await testInfo.attach(label, {
    body: await page.screenshot({ fullPage: true }),
    contentType: 'image/png',
  });
  expect.soft(await noHorizontalScroll(page), label).toBe(true);
  expect.soft(await unreachableScrollAreas(page), label).toBe(0);
}

async function visit(
  page: Page,
  testInfo: TestInfo,
  url: string,
  ready: ReturnType<Page['locator']>,
): Promise<void> {
  await page.goto(url);
  await expect(ready).toBeVisible();
  await check(page, testInfo, url);
}

async function ticketPages(page: Page, testInfo: TestInfo, listHeading: string): Promise<void> {
  await visit(page, testInfo, '/tickets', h1(page, listHeading));
  await visit(page, testInfo, '/tickets/new', page.getByRole('textbox', { name: 'Тема', exact: true }));
  await createTicket(page, `Проверка ширины экрана ${uniq()}`);
  await check(page, testInfo, 'ticket card');
  const feedFilter = page.locator('mat-button-toggle-group');
  expect
    .soft(await feedFilter.evaluate((el) => el.scrollWidth <= el.clientWidth), 'feed filter fits')
    .toBe(true);
  await visit(page, testInfo, '/notifications', h1(page, 'Уведомления'));
}

for (const viewport of VIEWPORTS) {
  const size = `${viewport.width}x${viewport.height}`;

  test.describe(`at ${size}`, () => {
    test.use({ viewport });

    test(`operator pages fit ${size}`, async ({ page }, testInfo) => {
      await loginAs(page, 'operator');
      await ticketPages(page, testInfo, 'Заявки');

      await page
        .getByRole('banner')
        .getByRole('button', { name: /^Уведомления/ })
        .click();
      const menu = page.getByRole('menu');
      await expect(menu.getByRole('menuitem', { name: 'Все уведомления', exact: true })).toBeVisible();
      await expect(menu.getByRole('menuitem', { name: 'Загрузка…', exact: true })).toHaveCount(0);
      await check(page, testInfo, 'notification menu');
    });

    test(`analyst pages fit ${size}`, async ({ page }, testInfo) => {
      await loginAs(page, 'analyst');
      await visit(page, testInfo, '/analytics', page.locator('dl.kpis'));
      await visit(page, testInfo, '/reports', h1(page, 'Отчеты'));
    });

    test(`admin pages fit ${size}`, async ({ page }, testInfo) => {
      await loginAs(page, 'admin');
      await visit(
        page,
        testInfo,
        '/admin/users',
        page.getByRole('rowheader', { name: 'admin', exact: true }),
      );
      await visit(
        page,
        testInfo,
        '/admin/templates',
        page.getByRole('textbox', { name: 'Текст', exact: true }),
      );
    });

    test(`the profile fits ${size}`, async ({ page }, testInfo) => {
      await loginAs(page, 'user');
      await visit(page, testInfo, '/profile', h1(page, 'Профиль'));
    });
  });
}

for (const viewport of REQUESTER_VIEWPORTS) {
  const size = `${viewport.width}x${viewport.height}`;

  test.describe(`at ${size}`, () => {
    test.use({ viewport });

    test(`requester pages reflow at ${size}`, async ({ page }, testInfo) => {
      await loginAs(page, 'user');
      await ticketPages(page, testInfo, 'Мои заявки');
    });
  });
}
