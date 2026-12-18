import AxeBuilder from '@axe-core/playwright';
import { Page, expect, test } from '@playwright/test';

import { ADMIN_HEADINGS, AdminTab } from './support/admin';
import { loginAs } from './support/auth';
import { noHorizontalScroll, unreachableScrollAreas } from './support/reports';

const TABS: { path: string; tab: AdminTab; ready: (page: Page) => ReturnType<Page['locator']> }[] = [
  {
    path: 'users',
    tab: 'Пользователи',
    ready: (page) => page.getByRole('rowheader', { name: 'admin', exact: true }),
  },
  {
    path: 'categories',
    tab: 'Категории',
    ready: (page) => page.getByRole('table', { name: 'Категории', exact: true }),
  },
  { path: 'groups', tab: 'Группы', ready: (page) => page.getByRole('heading', { level: 3 }).first() },
  {
    path: 'sla',
    tab: 'SLA и приоритеты',
    ready: (page) => page.getByRole('button', { name: 'Сохранить матрицу', exact: true }),
  },
  {
    path: 'calendar',
    tab: 'Календарь',
    ready: (page) => page.getByRole('table', { name: 'Исключения', exact: true }),
  },
  {
    path: 'templates',
    tab: 'Шаблоны',
    ready: (page) => page.getByRole('textbox', { name: 'Текст', exact: true }),
  },
  {
    path: 'journal',
    tab: 'Журнал',
    ready: (page) => page.getByRole('table', { name: 'Очередь писем', exact: true }),
  },
];

const NARROW = ['users', 'categories', 'calendar', 'journal'];

const FIREFOX_AXE_CRASH = 'AxeBuilder.analyze() crashes the page in Firefox on admin pages';

async function seriousViolations(page: Page) {
  const builder = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']);
  const { violations } = await builder.analyze();
  return violations
    .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
    .map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target.join(' ')) }));
}

async function openTab(page: Page, path: string): Promise<void> {
  const target = TABS.find((item) => item.path === path)!;
  await page.goto(`/admin/${path}`);
  await expect(
    page.getByRole('heading', { level: 2, name: ADMIN_HEADINGS[target.tab], exact: true }),
  ).toBeVisible();
  await expect(target.ready(page)).toBeVisible();
  await expect(page.locator('hd-skeleton')).toHaveCount(0);
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
}

/** Без анимаций axe не видит промежуточных цветов. */
async function signIn(page: Page, colorScheme: 'light' | 'dark' = 'light'): Promise<void> {
  await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
  await loginAs(page, 'admin');
}

test.describe('admin axe', () => {
  test.skip(({ browserName }) => browserName === 'firefox', FIREFOX_AXE_CRASH);

  for (const { path } of TABS) {
    test(`/admin/${path} has no serious violations`, async ({ page }) => {
      await signIn(page);
      await openTab(page, path);

      expect(await seriousViolations(page)).toEqual([]);
    });
  }

  test('the create user dialog has no serious violations', async ({ page }) => {
    await signIn(page);
    await openTab(page, 'users');
    await page.getByRole('button', { name: 'Создать пользователя', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Новый пользователь', exact: true })).toBeVisible();

    expect(await seriousViolations(page)).toEqual([]);
  });

  for (const { path } of TABS) {
    test(`/admin/${path} has no serious violations in the dark theme`, async ({ page }) => {
      await signIn(page, 'dark');
      await openTab(page, path);

      expect(await seriousViolations(page)).toEqual([]);
    });
  }
});

test('admin tables fit 375x812', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await loginAs(page, 'admin');

  for (const path of NARROW) {
    await openTab(page, path);
    expect(await noHorizontalScroll(page), path).toBe(true);
    expect(await unreachableScrollAreas(page), path).toBe(0);
  }
});
