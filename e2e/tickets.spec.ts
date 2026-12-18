import { readFile } from 'node:fs/promises';

import { Page } from '@playwright/test';

import { loginAs, logout } from './support/auth';
import { expect, test } from './support/fixtures';
import {
  act,
  createTicket,
  details,
  expectCard,
  expectStatus,
  fillDialog,
  fillStepOne,
  pickCategory,
} from './support/tickets';

const send = (page: Page) => page.getByRole('button', { name: 'Отправить', exact: true });

async function postComment(page: Page, text: string): Promise<void> {
  const field = page.getByRole('textbox', { name: 'Комментарий', exact: true });
  await field.fill(text);
  await send(page).click();
  await expect(field).toHaveValue('');
  await expect(page.getByText(text, { exact: true })).toBeVisible();
}

test('S1: a requester creates a ticket from the first step', async ({ page }) => {
  const title = 'Не работает клавиатура';
  await loginAs(page, 'user');
  await page
    .getByRole('navigation', { name: 'Основное меню' })
    .getByRole('link', { name: 'Новая заявка', exact: true })
    .click();
  await fillStepOne(page, title);
  await send(page).click();

  await expectCard(page, title);
  await expect(details(page).getByText('Без категории', { exact: true })).toBeVisible();
  await expect(details(page).getByText('Новая', { exact: true })).toBeVisible();
  await expect(page.locator('mat-snack-bar-container')).toContainText('Заявка №');
});

test('S2: a requester creates a ticket with a category, priority and file', async ({ page }) => {
  const title = 'Плоттер печатает с полосами';
  const buffer = Buffer.from('Журнал печати');
  await loginAs(page, 'user');
  await page.goto('/tickets/new');
  await fillStepOne(page, title);
  await page.getByRole('button', { name: 'Далее: уточнить', exact: true }).click();
  await pickCategory(page, 'Принтеры', 'Рабочая станция и периферия / Принтеры и плоттеры');
  await page.getByRole('radio', { name: 'Высокий', exact: true }).check();
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'report.txt', mimeType: 'text/plain', buffer });
  await send(page).click();

  await expectCard(page, title);
  await expect(
    details(page).getByText('Рабочая станция и периферия / Принтеры и плоттеры', { exact: true }),
  ).toBeVisible();
  await expect(details(page).getByText('Высокий', { exact: true })).toBeVisible();

  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Скачать report.txt', exact: true }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe('report.txt');
  expect(await readFile(await download.path())).toEqual(buffer);
});

test('S3: a ticket goes through clarification, rework, confirmation and rating', async ({ page }) => {
  const title = 'Не открывается почта';
  const resolve = async () => {
    await act(page, 'Отметить решенной');
    await fillDialog(page, 'Отметить решенной', 'Решение', 'Почта настроена заново', 'Отметить решенной');
    await expectStatus(page, 'Решена');
  };
  await loginAs(page, 'user');
  await createTicket(page, title);
  const url = page.url();
  await logout(page);

  await loginAs(page, 'operator');
  await page.goto('/tickets?view=queue');
  await page.getByRole('link', { name: title, exact: true }).click();
  await expectCard(page, title);
  await act(page, 'Принять и запросить уточнение');
  await fillDialog(
    page,
    'Принять и запросить уточнение',
    'Вопрос заявителю',
    'Какую ошибку показывает почта?',
    'Отправить вопрос',
  );
  await expectStatus(page, 'Ожидание');
  await logout(page);

  await loginAs(page, 'user');
  await page.goto(url);
  await expect(page.getByText('Исполнитель ждет вашего ответа')).toBeVisible();
  await postComment(page, 'Пишет, что пароль неверный');
  await expectStatus(page, 'В работе');
  await logout(page);

  await loginAs(page, 'operator');
  await page.goto(url);
  await resolve();
  await logout(page);

  await loginAs(page, 'user');
  await page.goto(url);
  await act(page, 'Проблема не решена');
  await fillDialog(
    page,
    'Проблема не решена',
    'Что не устранено',
    'Письма не отправляются',
    'Вернуть в работу',
  );
  await expectStatus(page, 'В работе');
  await logout(page);

  await loginAs(page, 'operator');
  await page.goto(url);
  await resolve();
  await logout(page);

  await loginAs(page, 'user');
  await page.goto(url);
  await act(page, 'Подтвердить решение');
  await page
    .getByRole('dialog', { name: 'Подтвердить решение', exact: true })
    .getByRole('button', { name: 'Подтвердить', exact: true })
    .click();
  await expectStatus(page, 'Закрыта');
  // Сама радиокнопка скрыта визуально, поэтому нажимается ее подпись.
  await page.locator('label[for="hd-rating-5"]').click();
  await expect(page.getByRole('radio', { name: '5 из 5', exact: true })).toBeChecked();
  await page.getByRole('button', { name: 'Отправить оценку', exact: true }).click();
  await expect(page.getByText('Оценка: 5 из 5', { exact: true })).toBeVisible();
});

test('S4: an operator classifies a ticket and assigns an executor', async ({ page }) => {
  const title = 'Пропадает сеть на рабочем месте';
  await loginAs(page, 'user');
  await createTicket(page, title);
  const url = page.url();
  await logout(page);

  await loginAs(page, 'operator');
  await page.goto(url);
  await page.getByRole('button', { name: 'Классификация', exact: true }).click();
  const classification = page.getByRole('dialog', { name: 'Классификация', exact: true });
  await expect(classification.getByRole('combobox', { name: 'Категория', exact: true })).toBeFocused();
  await pickCategory(page, 'Рабочая станция', 'Рабочая станция и периферия');
  await classification.getByRole('radio', { name: 'По матрице', exact: true }).check();
  await classification.getByRole('combobox', { name: 'Воздействие', exact: true }).click();
  await page.getByRole('option', { name: 'Высокое', exact: true }).click();
  await classification.getByRole('combobox', { name: 'Срочность', exact: true }).click();
  await page.getByRole('option', { name: 'Высокая', exact: true }).click();
  await expect(classification.getByText('Критический', { exact: true })).toBeVisible();
  await classification.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await expect(classification).toBeHidden();
  for (const value of ['Высокое', 'Высокая', 'Критический', 'Рабочая станция и периферия']) {
    await expect(details(page).getByText(value, { exact: true })).toBeVisible();
  }

  await page.getByRole('button', { name: 'Назначение', exact: true }).click();
  const assignment = page.getByRole('dialog', { name: 'Назначение', exact: true });
  await expect(assignment.getByRole('combobox', { name: 'Исполнитель', exact: true })).toBeFocused();
  await assignment.getByRole('combobox', { name: 'Исполнитель', exact: true }).fill('Дмитрий');
  await page.getByRole('option', { name: 'Дмитрий Волков Исполнитель', exact: true }).click();
  await assignment.getByRole('combobox', { name: 'Группа', exact: true }).click();
  await page.getByRole('option', { name: 'Сеть', exact: true }).click();
  await assignment.getByRole('button', { name: 'Назначить', exact: true }).click();
  await expect(assignment).toBeHidden();
  await expect(details(page).getByText('Дмитрий Волков', { exact: true })).toBeVisible();
  await logout(page);

  await loginAs(page, 'exec.net');
  await page.goto('/tickets?view=mine');
  await expect(page.getByRole('link', { name: title, exact: true })).toBeVisible();
});

test('S5: internal comments are hidden from the requester', async ({ page }) => {
  const title = 'Не включается монитор';
  const publicText = 'Проверим кабель питания';
  const internalText = 'Монитор на замену со склада';
  await loginAs(page, 'user');
  await page.goto('/tickets/new');
  await fillStepOne(page, title);
  await page.getByRole('button', { name: 'Далее: уточнить', exact: true }).click();
  await pickCategory(page, 'Рабочая станция', 'Рабочая станция и периферия');
  await send(page).click();
  await expectCard(page, title);
  const url = page.url();
  await logout(page);

  // Мок-база живет в sessionStorage вкладки, поэтому все пользователи работают в одной странице.
  await loginAs(page, 'operator');
  await page.goto(url);
  await postComment(page, publicText);
  await page.getByRole('switch', { name: 'Внутренний комментарий' }).click();
  await postComment(page, internalText);
  await expect(page.getByText('Внутренний', { exact: true })).toBeVisible();
  await logout(page);

  await loginAs(page, 'exec.ws');
  await page.goto(url);
  await expect(page.getByText(publicText, { exact: true })).toBeVisible();
  await expect(page.getByText(internalText, { exact: true })).toBeVisible();
  await logout(page);

  await loginAs(page, 'user');
  await page.goto(url);
  await expect(page.getByText(publicText, { exact: true })).toBeVisible();
  await expect(page.getByText(internalText, { exact: true })).toHaveCount(0);
  await expect(page.getByText('Внутренний', { exact: true })).toHaveCount(0);
});
