import { mkdirSync } from 'node:fs';

import { Locator, Page, Response, expect, test as base } from '@playwright/test';

import { openAdminTab, uniq, ADMIN_HEADINGS } from './support/admin';
import type { AdminTab } from './support/admin';
import { loginAs, logout, submitLogin } from './support/auth';
import {
  act,
  createTicket,
  details,
  expectCard,
  expectStatus,
  fillDialog,
  fillStepOne,
} from './support/tickets';

/**
 * Click-through of the UI against the REAL backend (dev profile, demo data).
 * Runs only with E2E_TARGET=integration, chromium project only.
 */

const SHOTS_DIR = '/private/tmp/claude-501/s/119365429823/scratchpad/shots';

/** Collects console errors, page errors and failing /api responses for one test. */
class Watch {
  private readonly problems: string[] = [];
  private readonly pending: Promise<void>[] = [];
  private readonly allowed: { status: number; url: RegExp }[] = [];

  constructor(page: Page) {
    page.on('console', (message) => {
      // Network failures are reported by the response listener below with the problem detail.
      if (message.type() === 'error' && !message.text().startsWith('Failed to load resource')) {
        this.problems.push(`console.error on ${page.url()}: ${message.text()}`);
      }
    });
    page.on('pageerror', (error) => this.problems.push(`pageerror on ${page.url()}: ${error.message}`));
    page.on('response', (response) => this.pending.push(this.inspect(response)));
  }

  /** Marks responses with this status (and URL) as expected for the current test. */
  allow(status: number, url = /./): void {
    this.allowed.push({ status, url });
  }

  private async inspect(response: Response): Promise<void> {
    const url = response.url();
    const status = response.status();
    if (!url.includes('/api') || status < 400) {
      return;
    }
    if (this.allowed.some((item) => item.status === status && item.url.test(url))) {
      return;
    }
    let detail: string;
    try {
      detail = (await response.text()).slice(0, 400);
    } catch {
      detail = '<no body>';
    }
    this.problems.push(`${response.request().method()} ${url} -> ${status}: ${detail}`);
  }

  async assertClean(): Promise<void> {
    await Promise.all(this.pending);
    expect(this.problems, `Unexpected browser/API problems:\n${this.problems.join('\n')}`).toEqual([]);
  }
}

const test = base.extend<{ watch: Watch }>({
  watch: async ({ page }, use) => {
    const watch = new Watch(page);
    await use(watch);
    await watch.assertClean();
  },
});

// Playwright requires an object destructuring pattern as the first argument, so an empty one is unavoidable.
// eslint-disable-next-line no-empty-pattern
test.beforeEach(({}, testInfo) => {
  test.skip(process.env['E2E_TARGET'] !== 'integration', 'integration target only');
  test.skip(testInfo.project.name !== 'chromium', 'chromium only');
});

async function shot(page: Page, role: string, name: string): Promise<void> {
  mkdirSync(SHOTS_DIR, { recursive: true });
  await page.waitForLoadState('networkidle').catch(() => undefined);
  await page.screenshot({ path: `${SHOTS_DIR}/${role}-${name}.png`, fullPage: true });
}

/** Runs a scenario step; a failure is recorded softly so later steps still run. */
async function step(page: Page, name: string, body: () => Promise<void>): Promise<void> {
  try {
    await test.step(name, body);
  } catch (error) {
    expect.soft(String(error instanceof Error ? error.message : error), `step failed: ${name}`).toBe('');
    // Close anything left open by the failed step.
    await page.keyboard.press('Escape').catch(() => undefined);
  }
}

const send = (page: Page) => page.getByRole('button', { name: 'Отправить', exact: true });
const button = (scope: Page | Locator, name: string | RegExp) => scope.getByRole('button', { name });
const textbox = (scope: Page | Locator, name: string) => scope.getByRole('textbox', { name, exact: true });
const dialogNamed = (page: Page, name: string) => page.getByRole('dialog', { name, exact: true });
const heading1 = (page: Page) => page.getByRole('heading', { level: 1 }).first();

async function postComment(page: Page, text: string): Promise<void> {
  const field = page.getByRole('textbox', { name: 'Комментарий', exact: true });
  await field.fill(text);
  await send(page).click();
  await expect(field).toHaveValue('');
  await expect(page.getByText(text, { exact: true })).toBeVisible();
}

async function visit(page: Page, role: string, name: string, path: string): Promise<void> {
  await page.goto(path);
  await expect(heading1(page)).toBeVisible();
  await shot(page, role, name);
}

async function assignToExecutor(page: Page): Promise<void> {
  await button(page, 'Назначение').click();
  const assignment = dialogNamed(page, 'Назначение');
  const executor = assignment.getByRole('combobox', { name: 'Исполнитель', exact: true });
  await expect(executor).toBeFocused();
  await executor.fill('Дмитрий');
  await page
    .getByRole('option', { name: /Дмитрий Волков/ })
    .first()
    .click();
  await assignment.getByRole('button', { name: 'Назначить', exact: true }).click();
  await expect(assignment).toBeHidden();
  await expect(details(page).getByText('Дмитрий Волков', { exact: true })).toBeVisible();
}

async function resolveTicket(page: Page, text: string): Promise<void> {
  await act(page, 'Отметить решенной');
  await fillDialog(page, 'Отметить решенной', 'Решение', text, 'Отметить решенной');
  await expectStatus(page, 'Решена');
}

/** Requester creates a ticket; leaves the session logged out and returns the card URL. */
async function prepareCreated(page: Page, title: string): Promise<string> {
  await loginAs(page, 'user');
  await createTicket(page, title);
  const url = page.url();
  await logout(page);
  return url;
}

async function prepareAssigned(page: Page, title: string): Promise<string> {
  const url = await prepareCreated(page, title);
  await loginAs(page, 'operator');
  await page.goto(url);
  await assignToExecutor(page);
  await logout(page);
  return url;
}

async function prepareResolved(page: Page, title: string): Promise<string> {
  const url = await prepareAssigned(page, title);
  await loginAs(page, 'exec.net');
  await page.goto(url);
  await act(page, 'Принять в работу');
  await expectStatus(page, 'В работе');
  await resolveTicket(page, 'Решено в рамках e2e');
  await logout(page);
  return url;
}

const stamp = (label: string) => `E2E ${label} ${Date.now()}`;

test.describe('login', () => {
  test('wrong password shows an error', async ({ page, watch }) => {
    watch.allow(401);
    await page.goto('/login');
    await shot(page, 'guest', 'login');
    await submitLogin(page, 'user', 'WrongPass1');
    await expect(page).toHaveURL(/\/login/);
    await expect(
      page.locator('[role=alert], mat-error, .mat-mdc-form-field-error, mat-snack-bar-container').first(),
    ).toBeVisible();
    await shot(page, 'guest', 'login-error');
  });

  test('locked user cannot sign in', async ({ page, watch }) => {
    // The backend may answer 401, 403 or 423 for a locked account.
    watch.allow(401);
    watch.allow(403);
    watch.allow(423);
    await page.goto('/login');
    await submitLogin(page, 'blocked');
    await expect(page).toHaveURL(/\/login/);
    await expect(
      page.locator('[role=alert], mat-error, .mat-mdc-form-field-error, mat-snack-bar-container').first(),
    ).toBeVisible();
    await shot(page, 'blocked', 'login-error');
  });

  test('newbie is forced to change the password', async ({ page }) => {
    await loginAs(page, 'newbie');
    await expect(page).toHaveURL(/\/change-password/);
    await shot(page, 'newbie', 'change-password');
    // Navigation elsewhere must stay blocked.
    await page.goto('/tickets');
    await expect(page).toHaveURL(/\/change-password/);
  });

  test('logout works', async ({ page }) => {
    await loginAs(page, 'user');
    await logout(page);
    await page.goto('/tickets');
    await expect(page).toHaveURL(/\/login/);
  });
});

test.describe('requester', () => {
  test('lists, creates a ticket with a file, comments', async ({ page }) => {
    const title = stamp('заявка');
    await loginAs(page, 'user');
    await expect(page).toHaveURL(/\/tickets/);
    await expect(heading1(page)).toBeVisible();
    await shot(page, 'user', 'tickets');

    await page.goto('/tickets/new');
    await fillStepOne(page, title);
    await shot(page, 'user', 'tickets-new');
    await page.getByRole('button', { name: 'Далее: уточнить', exact: true }).click();
    await step(page, 'pick category', async () => {
      await page.getByRole('combobox', { name: 'Категория', exact: true }).fill('Принтеры');
      await page.getByRole('option').first().click();
    });
    await step(page, 'pick priority', async () => {
      await page.getByRole('radio', { name: 'Высокий', exact: true }).check();
    });
    await page.locator('input[type=file]').setInputFiles({
      name: 'e2e.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('E2E attachment'),
    });
    await send(page).click();
    await expectCard(page, title);
    await shot(page, 'user', 'ticket-card');
    const url = page.url();

    await step(page, 'attachment is listed', async () => {
      await expect(page.getByRole('button', { name: 'Скачать e2e.txt', exact: true })).toBeVisible();
    });
    await step(page, 'add a comment', async () => {
      await postComment(page, `Комментарий ${Date.now()}`);
    });
    await step(page, 'ticket is visible in the list', async () => {
      await page.goto('/tickets?view=all');
      await expect(page.getByRole('link', { name: title, exact: true })).toBeVisible();
      await page.goto(url);
      await expectCard(page, title);
    });
    await step(page, 'notifications and profile', async () => {
      await visit(page, 'user', 'notifications', '/notifications');
      await visit(page, 'user', 'profile', '/profile');
    });
  });

  test('forbidden pages redirect to /forbidden', async ({ page, watch }) => {
    watch.allow(403);
    await loginAs(page, 'user');
    for (const path of ['/admin', '/analytics', '/reports']) {
      await page.goto(path);
      await expect(page, `path ${path}`).toHaveURL(/\/forbidden/);
    }
    await shot(page, 'user', 'forbidden');
  });
});

test.describe('operator', () => {
  test('queue, classify, assign, change status', async ({ page }) => {
    const title = stamp('оператор');
    const url = await prepareCreated(page, title);

    await loginAs(page, 'operator');
    await expect(page).toHaveURL(/view=queue/);
    await expect(heading1(page)).toBeVisible();
    await shot(page, 'operator', 'queue');

    await page.goto('/tickets?view=queue');
    await page.getByRole('link', { name: title, exact: true }).click();
    await expectCard(page, title);
    await shot(page, 'operator', 'ticket-card');
    expect(page.url()).toBe(url);

    await step(page, 'classification', async () => {
      await button(page, 'Классификация').click();
      const dialog = dialogNamed(page, 'Классификация');
      await expect(dialog.getByRole('combobox', { name: 'Категория', exact: true })).toBeFocused();
      await dialog.getByRole('combobox', { name: 'Категория', exact: true }).fill('Рабочая станция');
      await page.getByRole('option').first().click();
      await dialog.getByRole('radio', { name: 'По матрице', exact: true }).check();
      await dialog.getByRole('combobox', { name: 'Воздействие', exact: true }).click();
      await page.getByRole('option', { name: 'Высокое', exact: true }).click();
      await dialog.getByRole('combobox', { name: 'Срочность', exact: true }).click();
      await page.getByRole('option', { name: 'Высокая', exact: true }).click();
      await button(dialog, 'Сохранить').click();
      await expect(dialog).toBeHidden();
      await expect(details(page).getByText('Критический', { exact: true })).toBeVisible();
    });
    await step(page, 'assignment', async () => {
      await assignToExecutor(page);
    });
    await step(page, 'status change', async () => {
      await act(page, 'Принять в работу');
      await expectStatus(page, 'В работе');
    });
    await shot(page, 'operator', 'ticket-after');
    await visit(page, 'operator', 'notifications', '/notifications');
  });
});

test.describe('executor', () => {
  test('mine view, take in work, comment, resolve', async ({ page }) => {
    const title = stamp('исполнитель');
    await prepareAssigned(page, title);

    await loginAs(page, 'exec.net');
    await expect(page).toHaveURL(/view=mine/);
    await expect(heading1(page)).toBeVisible();
    await shot(page, 'exec', 'mine');

    await page.getByRole('link', { name: title, exact: true }).click();
    await expectCard(page, title);
    await shot(page, 'exec', 'ticket-card');
    await step(page, 'take in work', async () => {
      await act(page, 'Принять в работу');
      await expectStatus(page, 'В работе');
    });
    await step(page, 'comment', async () => {
      await postComment(page, `Работаем ${Date.now()}`);
    });
    await step(page, 'resolve', async () => {
      await resolveTicket(page, 'Исправлено, проверьте');
    });
    await shot(page, 'exec', 'ticket-resolved');
  });
});

test.describe('requester confirmation', () => {
  test('confirms the resolution and rates the ticket', async ({ page }) => {
    const title = stamp('подтверждение');
    const url = await prepareResolved(page, title);

    await loginAs(page, 'user');
    await page.goto(url);
    await expectCard(page, title);
    await shot(page, 'user', 'ticket-resolved');
    await act(page, 'Подтвердить решение');
    await dialogNamed(page, 'Подтвердить решение')
      .getByRole('button', { name: 'Подтвердить', exact: true })
      .click();
    await expectStatus(page, 'Закрыта');
    await step(page, 'rating', async () => {
      await page.locator('label[for="hd-rating-5"]').click();
      await expect(page.getByRole('radio', { name: '5 из 5', exact: true })).toBeChecked();
      await button(page, 'Отправить оценку').click();
      await expect(page.getByText('Оценка: 5 из 5', { exact: true })).toBeVisible();
    });
    await shot(page, 'user', 'ticket-closed');
  });
});

test.describe('analyst', () => {
  test('analytics and reports load, export works', async ({ page }) => {
    await loginAs(page, 'analyst');
    await expect(page).toHaveURL(/\/analytics/);
    await expect(heading1(page)).toBeVisible();
    await shot(page, 'analyst', 'analytics');
    await visit(page, 'analyst', 'reports', '/reports');
    await visit(page, 'analyst', 'profile', '/profile');

    await step(page, 'export', async () => {
      await page.goto('/reports');
      await expect(heading1(page)).toBeVisible();
      const exporter = button(page, /Экспорт|Скачать|CSV|Excel|XLSX|PDF/i).first();
      if ((await exporter.count()) === 0) {
        test.info().annotations.push({ type: 'note', description: 'no export button found on /reports' });
        return;
      }
      const downloading = page.waitForEvent('download', { timeout: 30_000 });
      await exporter.click();
      const download = await downloading;
      expect(download.suggestedFilename()).not.toBe('');
    });
  });
});

test.describe('admin', () => {
  test('every admin page loads', async ({ page }) => {
    await loginAs(page, 'admin');
    await page.goto('/admin');
    await expect(page).toHaveURL('/admin/users');
    for (const tab of Object.keys(ADMIN_HEADINGS) as AdminTab[]) {
      await step(page, `admin tab ${tab}`, async () => {
        await openAdminTab(page, tab);
        await shot(page, 'admin', `admin-${tab.replace(/\s+/g, '-')}`);
      });
    }
    await step(page, 'notifications and profile', async () => {
      await visit(page, 'admin', 'notifications', '/notifications');
      await visit(page, 'admin', 'profile', '/profile');
    });
    await step(page, 'analytics and reports', async () => {
      await visit(page, 'admin', 'analytics', '/analytics');
      await visit(page, 'admin', 'reports', '/reports');
    });
  });

  test('creates and edits a user', async ({ page }) => {
    const login = `e2e.${uniq()}`;
    await loginAs(page, 'admin');
    await page.goto('/admin/users');
    await button(page, 'Создать пользователя').click();
    const dialog = dialogNamed(page, 'Новый пользователь');
    await expect(textbox(dialog, 'Логин')).toBeFocused();
    await textbox(dialog, 'Логин').fill(login);
    await textbox(dialog, 'ФИО').fill('Тест Е2Е');
    await textbox(dialog, 'E-mail').fill(`${login}@example.com`);
    await dialog.getByRole('combobox', { name: 'Роль', exact: true }).click();
    await page.getByRole('option', { name: 'Заявитель', exact: true }).click();
    await button(dialog, 'Создать').click();
    const passwordDialog = dialogNamed(page, 'Временный пароль');
    await expect(passwordDialog.getByTestId('temporary-password')).toBeVisible();
    await button(passwordDialog, 'Готово').click();
    await page.getByRole('searchbox', { name: 'Поиск', exact: true }).fill(login);
    await expect(page.getByRole('rowheader', { name: login, exact: true })).toBeVisible();
    await shot(page, 'admin', 'user-created');

    const row = page
      .getByRole('row')
      .filter({ has: page.getByRole('rowheader', { name: login, exact: true }) });
    await step(page, 'edit the user', async () => {
      await button(row, /Действия|Изменить|Редактировать/)
        .first()
        .click();
      const item = page.getByRole('menuitem', { name: /Редактировать|Изменить/ }).first();
      if (await item.isVisible().catch(() => false)) {
        await item.click();
      }
      const edit = page.getByRole('dialog').first();
      await textbox(edit, 'ФИО').fill('Тест Е2Е изменен');
      await button(edit, 'Сохранить').click();
      await expect(edit).toBeHidden();
    });
    await step(page, 'deactivate the user', async () => {
      await button(row, /Действия/)
        .first()
        .click();
      await page
        .getByRole('menuitem', { name: /Деактивировать|Заблокировать|Отключить/ })
        .first()
        .click();
      const confirm = page.getByRole('dialog').first();
      if (await confirm.isVisible().catch(() => false)) {
        await confirm
          .getByRole('button', { name: /Деактивировать|Заблокировать|Отключить|Подтвердить|Да/ })
          .click();
        await expect(confirm).toBeHidden();
      }
    });
    await shot(page, 'admin', 'user-deactivated');
  });

  test('creates, edits and deactivates a category', async ({ page }) => {
    const name = `E2E ${uniq()}`;
    const renamed = `${name} изм`;
    const hours = async (dialog: Locator, legend: string, value: string) => {
      const group = dialog.getByRole('group', { name: legend, exact: true });
      await group.getByRole('spinbutton', { name: 'Часы', exact: true }).fill(value);
      await group.getByRole('spinbutton', { name: 'Минуты', exact: true }).fill('0');
    };
    const rowOf = (label: string) =>
      page.getByRole('row').filter({ has: button(page, `Действия: ${label}`) });

    await loginAs(page, 'admin');
    await page.goto('/admin/categories');
    await button(page, 'Создать категорию').click();
    const dialog = dialogNamed(page, 'Новая категория');
    await expect(textbox(dialog, 'Название')).toBeFocused();
    await textbox(dialog, 'Название').fill(name);
    await hours(dialog, 'Норматив реакции', '2');
    await hours(dialog, 'Норматив решения', '8');
    await button(dialog, 'Создать').click();
    await expect(dialog).toBeHidden();
    await expect(rowOf(name)).toBeVisible();
    await shot(page, 'admin', 'category-created');

    await step(page, 'edit the category', async () => {
      await button(page, `Действия: ${name}`).click();
      await page
        .getByRole('menuitem', { name: /Редактировать|Изменить/ })
        .first()
        .click();
      const edit = page.getByRole('dialog').first();
      await textbox(edit, 'Название').fill(renamed);
      await button(edit, 'Сохранить').click();
      await expect(edit).toBeHidden();
      await expect(rowOf(renamed)).toBeVisible();
    });
    await step(page, 'deactivate the category', async () => {
      await button(page, `Действия: ${renamed}`).click();
      await page
        .getByRole('menuitem', { name: /Деактивировать|Отключить|Архив|Скрыть/ })
        .first()
        .click();
      const confirm = page.getByRole('dialog').first();
      if (await confirm.isVisible().catch(() => false)) {
        await confirm.getByRole('button', { name: /Деактивировать|Отключить|Подтвердить|Да/ }).click();
        await expect(confirm).toBeHidden();
      }
    });
    await shot(page, 'admin', 'category-deactivated');
  });
});
