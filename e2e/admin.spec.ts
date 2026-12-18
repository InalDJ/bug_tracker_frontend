import { Locator, Page, expect, test } from '@playwright/test';

import { openAdminTab, uniq } from './support/admin';
import { loginAs, logout } from './support/auth';

const NEW_PASSWORD = 'Newpass2026';
const PREVIEW_TITLE = 'Не печатает принтер в бухгалтерии';

const dialogNamed = (page: Page, name: string) => page.getByRole('dialog', { name, exact: true });

const button = (scope: Page | Locator, name: string) => scope.getByRole('button', { name, exact: true });

const textbox = (scope: Page | Locator, name: string) => scope.getByRole('textbox', { name, exact: true });

const categoryRow = (page: Page, name: string) =>
  page.getByRole('row').filter({ has: button(page, `Действия: ${name}`) });

async function fillHours(dialog: Locator, legend: string, hours: string): Promise<void> {
  const group = dialog.getByRole('group', { name: legend, exact: true });
  await group.getByRole('spinbutton', { name: 'Часы', exact: true }).fill(hours);
  await group.getByRole('spinbutton', { name: 'Минуты', exact: true }).fill('0');
}

async function fillRootCategory(page: Page, name: string): Promise<Locator> {
  await button(page, 'Создать категорию').click();
  const dialog = dialogNamed(page, 'Новая категория');
  // Отложенный автофокус диалога иначе уводит фокус посреди заполнения других полей.
  await expect(textbox(dialog, 'Название')).toBeFocused();
  await textbox(dialog, 'Название').fill(name);
  await fillHours(dialog, 'Норматив реакции', '2');
  await fillHours(dialog, 'Норматив решения', '8');
  await button(dialog, 'Создать').click();
  return dialog;
}

async function insertTitle(page: Page): Promise<void> {
  await textbox(page, 'Текст').evaluate((el: HTMLTextAreaElement) => {
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  });
  await button(page, 'Вставить переменную title').click();
}

// Одна страница на весь сценарий: база мока живет в sessionStorage этой вкладки.
test('admin sets up a user, categories, a group and a template', async ({ page }) => {
  const id = uniq();
  const login = `e2e.${id}`;
  const category = `E2E ${id}`;
  const child = `${category} sub`;
  const group = `E2E группа ${id}`;

  await loginAs(page, 'admin');
  await page.goto('/admin');
  await expect(page).toHaveURL('/admin/users');
  await expect(page.getByRole('heading', { level: 1, name: 'Администрирование', exact: true })).toBeVisible();

  await button(page, 'Создать пользователя').click();
  const userDialog = dialogNamed(page, 'Новый пользователь');
  await expect(textbox(userDialog, 'Логин')).toBeFocused();
  await textbox(userDialog, 'Логин').fill(login);
  await textbox(userDialog, 'ФИО').fill('Тест Е2Е');
  await textbox(userDialog, 'E-mail').fill(`${login}@example.com`);
  await userDialog.getByRole('combobox', { name: 'Роль', exact: true }).click();
  await page.getByRole('option', { name: 'Заявитель', exact: true }).click();
  await expect(
    userDialog.getByRole('radio', { name: 'Сгенерировать временный пароль', exact: true }),
  ).toBeChecked();
  await button(userDialog, 'Создать').click();

  const passwordDialog = dialogNamed(page, 'Временный пароль');
  const password = (await passwordDialog.getByTestId('temporary-password').textContent())!.trim();
  expect(password).toHaveLength(12);
  await button(passwordDialog, 'Готово').click();
  await page.getByRole('searchbox', { name: 'Поиск', exact: true }).fill(login);
  await expect(page.getByRole('rowheader', { name: login, exact: true })).toBeVisible();

  await logout(page);
  await loginAs(page, login, password);
  await expect(page).toHaveURL('/change-password');
  await page.getByLabel('Текущий пароль', { exact: true }).fill(password);
  await page.getByLabel('Новый пароль', { exact: true }).fill(NEW_PASSWORD);
  await page.getByLabel('Повторите новый пароль', { exact: true }).fill(NEW_PASSWORD);
  await button(page, 'Сменить пароль').click();
  await expect(page).toHaveURL('/tickets');

  await logout(page);
  await loginAs(page, 'admin');
  await page.goto('/admin');
  await openAdminTab(page, 'Категории');
  await expect(await fillRootCategory(page, category)).toBeHidden();
  const rootRow = categoryRow(page, category);
  await expect(rootRow.getByRole('cell', { name: '2 ч', exact: true })).toBeVisible();
  await expect(rootRow.getByRole('cell', { name: '8 ч', exact: true })).toBeVisible();

  await button(page, `Действия: ${category}`).click();
  await page.getByRole('menuitem', { name: 'Добавить подкатегорию', exact: true }).click();
  const childDialog = dialogNamed(page, 'Новая категория');
  await expect(textbox(childDialog, 'Название')).toBeFocused();
  await textbox(childDialog, 'Название').fill(child);
  await expect(
    childDialog.getByRole('checkbox', { name: 'Наследовать от родителя', exact: true }),
  ).toBeChecked();
  await button(childDialog, 'Создать').click();
  await expect(childDialog).toBeHidden();
  await expect(
    categoryRow(page, child).getByRole('cell', { name: 'наследуется: 2 ч', exact: true }),
  ).toBeVisible();

  const duplicate = await fillRootCategory(page, category);
  await expect(duplicate.locator('mat-form-field').filter({ hasText: 'Название' })).toContainText(
    'Категория с таким названием уже есть',
  );
  await button(duplicate, 'Отмена').click();
  await expect(duplicate).toBeHidden();

  await openAdminTab(page, 'Группы');
  await button(page, 'Создать группу').click();
  const groupDialog = dialogNamed(page, 'Новая группа');
  await expect(textbox(groupDialog, 'Название')).toBeFocused();
  await textbox(groupDialog, 'Название').fill(group);
  await groupDialog.getByRole('combobox', { name: 'Участники', exact: true }).click();
  await page.getByRole('option', { name: 'Дмитрий Волков', exact: true }).click();
  await page.keyboard.press('Escape');
  await groupDialog.getByRole('checkbox', { name: category, exact: true }).check();
  await button(groupDialog, 'Создать').click();
  await expect(groupDialog).toBeHidden();
  const card = page
    .getByRole('listitem')
    .filter({ has: page.getByRole('heading', { level: 3, name: group, exact: true }) });
  await expect(card.getByText('Дмитрий Волков', { exact: true })).toBeVisible();
  await expect(card.getByText(category, { exact: true })).toBeVisible();

  await openAdminTab(page, 'Шаблоны');
  await button(page, 'Заявка создана (заявителю)').click();
  const body = textbox(page, 'Текст');
  await insertTitle(page);
  await button(page, 'Предпросмотр').click();
  await expect(page.getByTestId('template-preview')).toContainText(PREVIEW_TITLE);
  await body.fill(`${await body.inputValue()} {{unknown}}`);
  await button(page, 'Сохранить').click();
  await expect(page.locator('mat-form-field').filter({ has: body })).toContainText(
    'Неизвестные переменные: {{unknown}}',
  );
  await button(page, 'Отменить изменения').click();
  await insertTitle(page);
  await button(page, 'Сохранить').click();
  await expect(page.locator('mat-snack-bar-container')).toContainText('Шаблон сохранен');

  await openAdminTab(page, 'Журнал');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('cell', { name: 'Создан пользователь', exact: true }).first()).toBeVisible();
});

test('forbids the admin templates for a requester', async ({ page }) => {
  await loginAs(page, 'user');
  await page.goto('/admin/templates');

  await expect(page).toHaveURL('/forbidden');
});
