import AxeBuilder from '@axe-core/playwright';
import { Page, expect, test } from '@playwright/test';

import { loginAs } from './support/auth';
import { gridColumns, isoDay, noHorizontalScroll, unreachableScrollAreas } from './support/reports';

// Период в URL: на текущем месяце по умолчанию часть графиков в его начале может быть пустой.
const PERIOD = `start=${isoDay(-29)}&end=${isoDay(0)}`;
const ANALYTICS_URL = `/analytics?${PERIOD}`;
const REPORTS_URL = `/reports?${PERIOD}&compareStart=${isoDay(-59)}&compareEnd=${isoDay(-30)}`;

const VIEWPORTS = [
  { width: 1366, height: 768, charts: 3, kpis: 3 },
  { width: 1024, height: 768, charts: 2 },
  { width: 768, height: 1024, charts: 2 },
  { width: 375, height: 812, charts: 1, kpis: 2 },
];

const FIREFOX_AXE_CRASH = 'AxeBuilder.analyze() crashes the page in Firefox on report pages';

async function seriousViolations(page: Page) {
  const builder = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']);
  const { violations } = await builder.analyze();
  return violations
    .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
    .map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target.join(' ')) }));
}

async function settle(page: Page): Promise<void> {
  await page.waitForLoadState('networkidle');
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
}

async function openAnalytics(page: Page): Promise<void> {
  await page.goto(ANALYTICS_URL);
  await expect(page.locator('dl.kpis')).toBeVisible();
  await expect(page.locator('hd-chart canvas')).toHaveCount(5);
  await settle(page);
}

async function openReports(page: Page): Promise<void> {
  await page.goto(REPORTS_URL);
  await expect(page.getByRole('table', { name: 'Сводка показателей', exact: true })).toBeVisible();
  await settle(page);
}

for (const colorScheme of ['light', 'dark'] as const) {
  test(`/analytics has no serious violations in the ${colorScheme} theme`, async ({ page, browserName }) => {
    test.skip(browserName === 'firefox', FIREFOX_AXE_CRASH);
    // Без анимаций axe не видит промежуточных цветов.
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await loginAs(page, 'analyst');

    await openAnalytics(page);
    await page.getByRole('region', { name: 'По статусам', exact: true }).locator('summary').click();
    expect(await seriousViolations(page)).toEqual([]);
  });

  test(`/reports has no serious violations in the ${colorScheme} theme`, async ({ page, browserName }) => {
    test.skip(browserName === 'firefox', FIREFOX_AXE_CRASH);
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await loginAs(page, 'analyst');

    await openReports(page);
    expect(await seriousViolations(page)).toEqual([]);
  });
}

for (const { width, height, charts, kpis } of VIEWPORTS) {
  test(`report pages fit ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await loginAs(page, 'analyst');

    await openAnalytics(page);
    expect(await gridColumns(page, '.charts')).toBe(charts);
    if (kpis) expect(await gridColumns(page, 'dl.kpis')).toBe(kpis);
    expect(await noHorizontalScroll(page), '/analytics').toBe(true);
    await page.getByRole('region', { name: 'По категориям', exact: true }).locator('summary').click();
    expect(await unreachableScrollAreas(page), '/analytics').toBe(0);

    await openReports(page);
    expect(await noHorizontalScroll(page), '/reports').toBe(true);
    expect(await unreachableScrollAreas(page), '/reports').toBe(0);
  });
}

test('charts survive a runtime theme switch', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await loginAs(page, 'analyst');
  await openAnalytics(page);

  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.emulateMedia({ colorScheme: 'dark' });
  // Пиксели графиков не сравниваются: это нестабильно, перечитывание палитры покрыто unit-тестом.
  await settle(page);

  await expect(page.locator('hd-chart canvas')).toHaveCount(5);
  expect(errors).toEqual([]);
});
