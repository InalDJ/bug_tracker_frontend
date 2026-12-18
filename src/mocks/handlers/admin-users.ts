import type { PasswordResetResponse, UserCreatedResponse } from '@core/api/admin-models';
import type { PageResponse, UserDto, UserRole } from '@core/api/models';

import { MockDb, nextId } from '../db';
import type { ApiEndpoint } from '../endpoints';
import type { MockContext, MockHandler, MockResult } from '../router';
import {
  EMAIL_RE,
  USERNAME_RE,
  fieldProblem,
  isIdArray,
  notFound,
  paginate,
  str,
  trimmedIn,
} from '../rules/admin-validation';
import { logFromContext } from '../rules/security-log';
import { generateTemporaryPassword } from '../rules/temp-password';
import type { MockUser } from '../seed/users';
import { toIsoDateTime } from '../time';
import { toUserDto } from './auth';
import { malformed, requireUser, validationFailed } from './validation';

const ROLES: readonly string[] = [
  'REQUESTER',
  'OPERATOR',
  'EXECUTOR',
  'ANALYST',
  'ADMIN',
] satisfies UserRole[];

function findUser(ctx: MockContext): MockUser {
  const user = ctx.db.users.find((item) => item.id === Number(ctx.params['id']));
  if (!user) {
    throw notFound();
  }
  return user;
}

/** Ошибки полей, общих для создания и изменения. */
function profileErrors(db: MockDb, request: Record<string, unknown>): { field: string; message: string }[] {
  const email = str(request['email']).trim();
  const groupIds = request['groupIds'];
  const groupsExist = isIdArray(groupIds) && groupIds.every((id) => db.groups.some((g) => g.id === id));
  return [
    ...(trimmedIn(request['fullName'], 1, 255)
      ? []
      : [{ field: 'fullName', message: 'ФИО: от 1 до 255 символов' }]),
    ...(EMAIL_RE.test(email) && email.length <= 255
      ? []
      : [{ field: 'email', message: 'Укажите корректный e-mail' }]),
    ...(ROLES.includes(str(request['role'])) ? [] : [{ field: 'role', message: 'Неизвестная роль' }]),
    ...(groupsExist ? [] : [{ field: 'groupIds', message: 'Группа не найдена' }]),
  ];
}

function checkEmailFree(db: MockDb, email: string, ownId: number | null): void {
  const key = email.toLowerCase();
  if (db.users.some((user) => user.id !== ownId && user.email.toLowerCase() === key)) {
    throw fieldProblem(409, 'EMAIL_TAKEN', 'E-mail уже используется.', 'email', 'E-mail уже используется');
  }
}

function checkMembership(role: UserRole, groupIds: number[]): void {
  if (groupIds.length && role !== 'EXECUTOR') {
    throw fieldProblem(
      422,
      'MEMBER_NOT_EXECUTOR',
      'В группы можно включить только исполнителя.',
      'groupIds',
      'В группы можно включить только исполнителя',
    );
  }
}

function list(ctx: MockContext): MockResult {
  const { db, query } = ctx;
  requireUser(ctx);
  const role = query.get('role');
  const active = query.get('active');
  if (role !== null && !ROLES.includes(role)) {
    throw malformed('role');
  }
  if (active !== null && active !== 'true' && active !== 'false') {
    throw malformed('active');
  }
  const q = query.get('q')?.trim().toLowerCase() ?? '';
  const found = db.users
    .filter(
      (user) =>
        (!q || [user.username, user.fullName, user.email].some((v) => v.toLowerCase().includes(q))) &&
        (role === null || user.role === role) &&
        (active === null || user.active === (active === 'true')),
    )
    .sort((a, b) => a.fullName.localeCompare(b.fullName, 'ru') || a.id - b.id)
    .map((user) => toUserDto(user, db));
  return { status: 200, body: paginate(found, query) satisfies PageResponse<UserDto> };
}

function create(ctx: MockContext): MockResult {
  const { db, now } = ctx;
  const actor = requireUser(ctx);
  const request = (ctx.body ?? {}) as Record<string, unknown>;
  const username = str(request['username']).trim();
  const manual = request['password'] ?? null;
  const strong =
    typeof manual === 'string' &&
    manual.length >= 8 &&
    manual.length <= 72 &&
    /\p{L}/u.test(manual) &&
    /\d/.test(manual);
  const errors = [
    ...(USERNAME_RE.test(username)
      ? []
      : [{ field: 'username', message: 'Логин: 3-100 символов: латиница, цифры, . _ -' }]),
    ...profileErrors(db, request),
    ...(manual === null || strong
      ? []
      : [{ field: 'password', message: 'От 8 до 72 символов, хотя бы одна буква и цифра' }]),
  ];
  if (errors.length) {
    throw validationFailed(errors);
  }
  const email = str(request['email']).trim();
  const role = request['role'] as UserRole;
  const groupIds = request['groupIds'] as number[];
  if (db.users.some((user) => user.username.toLowerCase() === username.toLowerCase())) {
    throw fieldProblem(409, 'USERNAME_TAKEN', 'Логин уже занят.', 'username', 'Логин уже занят');
  }
  checkEmailFree(db, email, null);
  checkMembership(role, groupIds);

  const password = (manual as string | null) ?? generateTemporaryPassword();
  const user: MockUser = {
    id: nextId(db.users),
    username,
    password,
    fullName: str(request['fullName']).trim(),
    email,
    role,
    groupIds: [...new Set(groupIds)],
    active: true,
    mustChangePassword: true,
    ver: 0,
    createdAt: toIsoDateTime(now),
    lastLoginAt: null,
    lastAssignedAt: null,
  };
  db.users.push(user);
  logFromContext(ctx, 'USER_CREATED', actor.username, `Создан пользователь ${username} (${role})`);
  const body = { user: toUserDto(user, db), temporaryPassword: manual === null ? password : null };
  return {
    status: 201,
    body: body satisfies UserCreatedResponse,
    headers: { Location: `/api/admin/users/${user.id}` },
  };
}

function get(ctx: MockContext): MockResult {
  requireUser(ctx);
  return { status: 200, body: toUserDto(findUser(ctx), ctx.db) satisfies UserDto };
}

function unassignTickets(ctx: MockContext, actor: MockUser, user: MockUser): void {
  const { db, now } = ctx;
  const moment = toIsoDateTime(now);
  for (const ticket of db.tickets) {
    if (ticket.assigneeId !== user.id || ticket.status === 'CLOSED' || ticket.status === 'CANCELLED') {
      continue;
    }
    ticket.assigneeId = null;
    ticket.updatedAt = moment;
    ticket.version += 1;
    db.events.push({
      id: nextId(db.events),
      ticketId: ticket.id,
      type: 'ASSIGNEE_CHANGED',
      actorId: actor.id,
      oldValue: user.fullName,
      newValue: null,
      createdAt: moment,
    });
  }
}

function update(ctx: MockContext): MockResult {
  const { db } = ctx;
  const actor = requireUser(ctx);
  const user = findUser(ctx);
  const request = (ctx.body ?? {}) as Record<string, unknown>;
  const errors = [
    ...profileErrors(db, request),
    ...(typeof request['active'] === 'boolean' ? [] : [{ field: 'active', message: 'Укажите статус' }]),
  ];
  if (errors.length) {
    throw validationFailed(errors);
  }
  const fullName = str(request['fullName']).trim();
  const email = str(request['email']).trim();
  const role = request['role'] as UserRole;
  const active = request['active'] as boolean;
  const groupIds = request['groupIds'] as number[];
  checkEmailFree(db, email, user.id);

  const lastAdmin = (field: string, message: string) =>
    fieldProblem(409, 'LAST_ADMIN', `${message}.`, field, message);
  if (user.id === actor.id && !active) {
    throw lastAdmin('active', 'Нельзя деактивировать собственную учетную запись');
  }
  if (user.id === actor.id && role !== 'ADMIN') {
    throw lastAdmin('role', 'Нельзя изменить собственную роль');
  }
  const losesAdmin = user.active && user.role === 'ADMIN' && (!active || role !== 'ADMIN');
  if (losesAdmin && !db.users.some((u) => u.id !== user.id && u.active && u.role === 'ADMIN')) {
    throw lastAdmin(active ? 'role' : 'active', 'В системе должен остаться активный администратор');
  }
  checkMembership(role, groupIds);

  const roleChanged = user.role !== role;
  const deactivated = user.active && !active;
  const changes = [
    ...(roleChanged ? [`роль ${user.role} -> ${role}`] : []),
    ...(deactivated ? ['деактивирован'] : []),
    ...(!user.active && active ? ['активирован'] : []),
  ];
  if (deactivated) {
    unassignTickets(ctx, actor, user);
  }
  Object.assign(user, { fullName, email, role, active, groupIds: [...new Set(groupIds)] });
  if (roleChanged || deactivated) {
    user.ver += 1;
  }
  logFromContext(
    ctx,
    'USER_UPDATED',
    actor.username,
    `Пользователь ${user.username}: ${changes.join('; ') || 'изменены данные'}`,
  );
  return { status: 200, body: toUserDto(user, db) satisfies UserDto };
}

function resetPassword(ctx: MockContext): MockResult {
  const actor = requireUser(ctx);
  const user = findUser(ctx);
  const temporaryPassword = generateTemporaryPassword();
  user.password = temporaryPassword;
  user.mustChangePassword = true;
  user.ver += 1;
  logFromContext(ctx, 'PASSWORD_RESET', actor.username, `Сброшен пароль пользователя ${user.username}`);
  return { status: 200, body: { temporaryPassword } satisfies PasswordResetResponse };
}

export const ADMIN_USER_HANDLERS: Partial<Record<ApiEndpoint, MockHandler>> = {
  'GET /api/admin/users': list,
  'POST /api/admin/users': create,
  'GET /api/admin/users/:id': get,
  'PUT /api/admin/users/:id': update,
  'POST /api/admin/users/:id/reset-password': resetPassword,
};
