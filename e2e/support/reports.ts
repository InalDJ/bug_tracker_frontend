import { Page } from '@playwright/test';

/** Локальная дата `YYYY-MM-DD` со сдвигом от сегодня: Node и браузер работают в одном часовом поясе. */
export function isoDay(offset: number): string {
  const now = new Date();
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
}

export const kpi = (page: Page, label: string) =>
  page
    .locator('dl.kpis > div')
    .filter({ has: page.getByText(label, { exact: true }) })
    .locator('dd.value');

/** Выбирает пресет «30 дней». */
export async function pickLast30Days(page: Page): Promise<void> {
  // В 30-й день месяца пресет уже выбран (период по умолчанию), и повторный клик не меняет URL.
  await page.getByRole('radio', { name: '7 дней', exact: true }).click();
  await page.getByRole('radio', { name: '30 дней', exact: true }).click();
}

export const gridColumns = (page: Page, selector: string): Promise<number> =>
  page.locator(selector).evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length);

export const noHorizontalScroll = (page: Page): Promise<boolean> =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

/** Прокручиваемые по горизонтали области, до которых нельзя добраться с клавиатуры. */
export const unreachableScrollAreas = (page: Page): Promise<number> =>
  page.evaluate(
    () =>
      Array.from(document.querySelectorAll('.scroll')).filter(
        (el) => el.scrollWidth > el.clientWidth && !el.hasAttribute('tabindex'),
      ).length,
  );
