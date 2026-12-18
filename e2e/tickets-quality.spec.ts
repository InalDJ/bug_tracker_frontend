import AxeBuilder from '@axe-core/playwright';
import { Page } from '@playwright/test';

import { loginAs, logout } from './support/auth';
import { expect, test } from './support/fixtures';
import { act, createTicket, expectStatus } from './support/tickets';

const TITLE = 'Не запускается 1С';

const VIEWPORTS = [
  { width: 1366, height: 768 },
  { width: 768, height: 1024 },
  { width: 375, height: 812 },
];

async function seriousViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  return violations
    .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
    .map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target.join(' ')) }));
}

async function open(page: Page, url: string, heading: string): Promise<void> {
  await page.goto(url);
  await expect(page.getByRole('heading', { level: 1, name: heading, exact: true })).toBeVisible();
  await page.waitForLoadState('networkidle');
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
}

/** Создает заявку и возвращает три проверяемые страницы. */
async function preparePages(page: Page) {
  await loginAs(page, 'user');
  await createTicket(page, TITLE);
  return [
    { url: '/tickets', heading: 'Мои заявки' },
    { url: '/tickets/new', heading: 'Новая заявка' },
    { url: new URL(page.url()).pathname, heading: TITLE },
  ];
}

for (const colorScheme of ['light', 'dark'] as const) {
  test(`ticket pages have no serious violations in the ${colorScheme} theme`, async ({ page }) => {
    // Без анимаций axe не видит промежуточных цветов.
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });

    for (const { url, heading } of await preparePages(page)) {
      await open(page, url, heading);
      expect(await seriousViolations(page), url).toEqual([]);
    }
  });

  test(`the resolve dialog has no serious violations in the ${colorScheme} theme`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await loginAs(page, 'user');
    await createTicket(page, TITLE);
    const url = page.url();
    await logout(page);

    await loginAs(page, 'operator');
    await page.goto(url);
    await act(page, 'Принять в работу');
    await expectStatus(page, 'В работе');
    await act(page, 'Отметить решенной');
    await expect(page.getByRole('dialog', { name: 'Отметить решенной', exact: true })).toBeVisible();

    expect(await seriousViolations(page)).toEqual([]);
  });
}

for (const viewport of VIEWPORTS) {
  test(`ticket pages have no horizontal scroll at ${viewport.width}x${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);

    for (const { url, heading } of await preparePages(page)) {
      await open(page, url, heading);
      const { scrollWidth, innerWidth } = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(scrollWidth, url).toBeLessThanOrEqual(innerWidth);
    }
  });
}
