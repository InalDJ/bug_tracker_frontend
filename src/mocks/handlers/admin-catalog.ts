import type { CategoryUpsertRequest, GroupUpsertRequest } from '@core/api/admin-models';
import type { CategoryDto, GroupDto, TicketPriority } from '@core/api/models';

import { MockDb, nextId } from '../db';
import type { ApiEndpoint } from '../endpoints';
import { MockProblem } from '../problem';
import type { MockContext, MockHandler, MockResult } from '../router';
import { fieldProblem, isIdArray, notFound, slaErrors, str, trimmedIn } from '../rules/admin-validation';
import { logFromContext } from '../rules/security-log';
import type { MockCategory, MockGroup } from '../seed/catalog';
import { categoryTree, groupDtos } from './catalog';
import { requireUser, validationFailed } from './validation';

const PRIORITIES: readonly unknown[] = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] satisfies TicketPriority[];

function findCategory(ctx: MockContext): MockCategory {
  const category = ctx.db.categories.find((item) => item.id === Number(ctx.params['id']));
  if (!category) {
    throw notFound();
  }
  return category;
}

function findGroup(ctx: MockContext): MockGroup {
  const group = ctx.db.groups.find((item) => item.id === Number(ctx.params['id']));
  if (!group) {
    throw notFound();
  }
  return group;
}

function parseCategory(db: MockDb, body: unknown): CategoryUpsertRequest {
  const request = (body ?? {}) as Record<string, unknown>;
  const parentId = request['parentId'] ?? null;
  const response = request['slaResponseMinutes'] ?? null;
  const resolution = request['slaResolutionMinutes'] ?? null;
  const defaultPriority = request['defaultPriority'] ?? null;

  const missing =
    parentId === null
      ? 'Укажите норматив'
      : (response === null) !== (resolution === null)
        ? 'Укажите оба норматива или наследуйте оба'
        : null;
  const own: Record<string, unknown> = { slaResponseMinutes: response, slaResolutionMinutes: resolution };
  const errors = [
    ...(trimmedIn(request['name'], 1, 100)
      ? []
      : [{ field: 'name', message: 'Название: от 1 до 100 символов' }]),
    ...(parentId === null || db.categories.some((item) => item.id === parentId)
      ? []
      : [{ field: 'parentId', message: 'Категория не найдена' }]),
    ...(missing === null
      ? []
      : Object.keys(own)
          .filter((field) => own[field] === null)
          .map((field) => ({ field, message: missing }))),
    ...slaErrors(response, resolution, 'slaResponseMinutes', 'slaResolutionMinutes').filter(
      (error) => own[error.field] !== null,
    ),
    ...(defaultPriority === null || PRIORITIES.includes(defaultPriority)
      ? []
      : [{ field: 'defaultPriority', message: 'Неизвестный приоритет' }]),
    ...(typeof request['active'] === 'boolean' ? [] : [{ field: 'active', message: 'Укажите статус' }]),
  ];
  if (errors.length) {
    throw validationFailed(errors);
  }
  return {
    name: str(request['name']).trim(),
    parentId: parentId as number | null,
    slaResponseMinutes: response as number | null,
    slaResolutionMinutes: resolution as number | null,
    defaultPriority: defaultPriority as TicketPriority | null,
    active: request['active'] as boolean,
  };
}

function checkCategory(db: MockDb, request: CategoryUpsertRequest, id: number | null): void {
  const key = request.name.toLowerCase();
  if (
    db.categories.some(
      (item) =>
        item.id !== id && item.parentId === request.parentId && item.name.trim().toLowerCase() === key,
    )
  ) {
    throw fieldProblem(
      409,
      'CATEGORY_NAME_TAKEN',
      'Категория с таким названием уже есть.',
      'name',
      'Категория с таким названием уже есть',
    );
  }
  if (request.parentId === null) {
    return;
  }
  const parent = db.categories.find((item) => item.id === request.parentId);
  const hasChildren = id !== null && db.categories.some((item) => item.parentId === id);
  if (parent?.parentId !== null || request.parentId === id || hasChildren) {
    throw fieldProblem(
      422,
      'CATEGORY_DEPTH_EXCEEDED',
      'Допускаются только два уровня категорий.',
      'parentId',
      'Допускаются только два уровня',
    );
  }
}

function categoryNode(db: MockDb, id: number): CategoryDto {
  const node = categoryTree(db, null, true)
    .flatMap((root) => [root, ...root.children])
    .find((item) => item.id === id);
  if (!node) {
    throw notFound();
  }
  return node;
}

function categories(ctx: MockContext): MockResult {
  requireUser(ctx);
  return { status: 200, body: categoryTree(ctx.db, null, true) satisfies CategoryDto[] };
}

function createCategory(ctx: MockContext): MockResult {
  const { db } = ctx;
  const actor = requireUser(ctx);
  const request = parseCategory(db, ctx.body);
  checkCategory(db, request, null);
  const category: MockCategory = { id: nextId(db.categories), ...request };
  db.categories.push(category);
  logFromContext(ctx, 'SETTINGS_CHANGED', actor.username, `Категория «${category.name}» создана`);
  return { status: 201, body: categoryNode(db, category.id) satisfies CategoryDto };
}

function updateCategory(ctx: MockContext): MockResult {
  const { db } = ctx;
  const actor = requireUser(ctx);
  const category = findCategory(ctx);
  const request = parseCategory(db, ctx.body);
  checkCategory(db, request, category.id);
  Object.assign(category, request);
  logFromContext(ctx, 'SETTINGS_CHANGED', actor.username, `Категория «${category.name}» изменена`);
  return { status: 200, body: categoryNode(db, category.id) satisfies CategoryDto };
}

function deleteCategory(ctx: MockContext): MockResult {
  const { db } = ctx;
  const actor = requireUser(ctx);
  const category = findCategory(ctx);
  if (
    db.tickets.some((ticket) => ticket.categoryId === category.id) ||
    db.categories.some((item) => item.parentId === category.id)
  ) {
    throw new MockProblem(409, 'CATEGORY_IN_USE', 'Категорию нельзя удалить: есть заявки или подкатегории.');
  }
  db.categories = db.categories.filter((item) => item.id !== category.id);
  for (const group of db.groups) {
    group.categoryIds = group.categoryIds.filter((id) => id !== category.id);
  }
  logFromContext(ctx, 'SETTINGS_CHANGED', actor.username, `Категория «${category.name}» удалена`);
  return { status: 204, body: null };
}

function parseGroup(db: MockDb, body: unknown): GroupUpsertRequest {
  const request = (body ?? {}) as Record<string, unknown>;
  const memberIds = request['memberIds'];
  const categoryIds = request['categoryIds'];
  const errors = [
    ...(trimmedIn(request['name'], 1, 100)
      ? []
      : [{ field: 'name', message: 'Название: от 1 до 100 символов' }]),
    ...(isIdArray(memberIds) && memberIds.every((id) => db.users.some((user) => user.id === id))
      ? []
      : [{ field: 'memberIds', message: 'Пользователь не найден' }]),
    ...(isIdArray(categoryIds) && categoryIds.every((id) => db.categories.some((item) => item.id === id))
      ? []
      : [{ field: 'categoryIds', message: 'Категория не найдена' }]),
  ];
  if (errors.length) {
    throw validationFailed(errors);
  }
  return {
    name: str(request['name']).trim(),
    memberIds: [...new Set(memberIds as number[])],
    categoryIds: [...new Set(categoryIds as number[])],
  };
}

function checkGroup(db: MockDb, request: GroupUpsertRequest, id: number | null): void {
  const key = request.name.toLowerCase();
  if (db.groups.some((item) => item.id !== id && item.name.trim().toLowerCase() === key)) {
    throw fieldProblem(
      409,
      'GROUP_NAME_TAKEN',
      'Группа с таким названием уже есть.',
      'name',
      'Группа с таким названием уже есть',
    );
  }
  const strangers = db.users.filter(
    (user) => request.memberIds.includes(user.id) && user.role !== 'EXECUTOR',
  );
  if (strangers.length) {
    const message = `Только исполнители: ${strangers.map((user) => user.fullName).join(', ')}`;
    throw fieldProblem(
      422,
      'MEMBER_NOT_EXECUTOR',
      'В группы можно включить только исполнителя.',
      'memberIds',
      message,
    );
  }
}

function applyGroup(db: MockDb, group: MockGroup, request: GroupUpsertRequest): GroupDto {
  group.name = request.name;
  group.categoryIds = request.categoryIds;
  for (const user of db.users) {
    const member = request.memberIds.includes(user.id);
    if (member !== user.groupIds.includes(group.id)) {
      user.groupIds = member ? [...user.groupIds, group.id] : user.groupIds.filter((id) => id !== group.id);
    }
  }
  const dto = groupDtos(db).find((item) => item.id === group.id);
  if (!dto) {
    throw notFound();
  }
  return dto;
}

function groups(ctx: MockContext): MockResult {
  requireUser(ctx);
  return { status: 200, body: groupDtos(ctx.db) satisfies GroupDto[] };
}

function createGroup(ctx: MockContext): MockResult {
  const { db } = ctx;
  const actor = requireUser(ctx);
  const request = parseGroup(db, ctx.body);
  checkGroup(db, request, null);
  const group: MockGroup = { id: nextId(db.groups), name: request.name, categoryIds: [] };
  db.groups.push(group);
  const body = applyGroup(db, group, request);
  logFromContext(ctx, 'SETTINGS_CHANGED', actor.username, `Группа «${group.name}» создана`);
  return { status: 201, body: body satisfies GroupDto };
}

function updateGroup(ctx: MockContext): MockResult {
  const { db } = ctx;
  const actor = requireUser(ctx);
  const group = findGroup(ctx);
  const request = parseGroup(db, ctx.body);
  checkGroup(db, request, group.id);
  const body = applyGroup(db, group, request);
  logFromContext(ctx, 'SETTINGS_CHANGED', actor.username, `Группа «${group.name}» изменена`);
  return { status: 200, body: body satisfies GroupDto };
}

function deleteGroup(ctx: MockContext): MockResult {
  const { db } = ctx;
  const actor = requireUser(ctx);
  const group = findGroup(ctx);
  const own = db.tickets.filter((ticket) => ticket.groupId === group.id);
  if (own.some((ticket) => ticket.status !== 'CLOSED' && ticket.status !== 'CANCELLED')) {
    throw new MockProblem(409, 'GROUP_IN_USE', 'Группу нельзя удалить: есть незакрытые заявки группы.');
  }
  db.groups = db.groups.filter((item) => item.id !== group.id);
  for (const user of db.users) {
    user.groupIds = user.groupIds.filter((id) => id !== group.id);
  }
  for (const ticket of own) {
    ticket.groupId = null;
  }
  logFromContext(ctx, 'SETTINGS_CHANGED', actor.username, `Группа «${group.name}» удалена`);
  return { status: 204, body: null };
}

export const ADMIN_CATALOG_HANDLERS: Partial<Record<ApiEndpoint, MockHandler>> = {
  'GET /api/admin/categories': categories,
  'POST /api/admin/categories': createCategory,
  'PUT /api/admin/categories/:id': updateCategory,
  'DELETE /api/admin/categories/:id': deleteCategory,
  'GET /api/admin/groups': groups,
  'POST /api/admin/groups': createGroup,
  'PUT /api/admin/groups/:id': updateGroup,
  'DELETE /api/admin/groups/:id': deleteGroup,
};
