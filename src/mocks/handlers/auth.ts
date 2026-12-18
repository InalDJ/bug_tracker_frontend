import type { ChangePasswordRequest, LoginRequest, LoginResponse, UserDto } from '@core/api/models';

import { issueToken } from '../auth/token';
import type { MockDb } from '../db';
import type { ApiEndpoint } from '../endpoints';
import { MockProblem } from '../problem';
import type { MockContext, MockHandler, MockResult } from '../router';
import { logFromContext } from '../rules/security-log';
import type { MockUser } from '../seed/users';
import { toIsoDateTime } from '../time';

const FAILURE_LIMIT = 5;
const FAILURE_WINDOW_MS = 15 * 60_000;

export function toUserDto(user: MockUser, db: MockDb): UserDto {
  return {
    id: user.id,
    username: user.username,
    fullName: user.fullName,
    email: user.email,
    role: user.role,
    active: user.active,
    mustChangePassword: user.mustChangePassword,
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt,
    groups: db.groups
      .filter((group) => user.groupIds.includes(group.id))
      .map(({ id, name }) => ({ id, name })),
  };
}

function loginResponse(user: MockUser, db: MockDb, now: Date): LoginResponse {
  return { ...issueToken(user, now), tokenType: 'Bearer', user: toUserDto(user, db) };
}

function requireUser(ctx: MockContext): MockUser {
  if (!ctx.user) {
    throw new MockProblem(401, 'UNAUTHORIZED', 'Требуется вход в систему.');
  }
  return ctx.user;
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function validationFailed(errors: { field: string; message: string }[]): MockProblem {
  return new MockProblem(400, 'VALIDATION_FAILED', 'Проверьте заполнение полей.', errors);
}

function login(ctx: MockContext): MockResult {
  const { body, db, now } = ctx;
  const request = (body ?? {}) as Partial<LoginRequest>;
  const username = text(request.username).trim();
  const password = text(request.password);
  const errors = [
    ...(username ? [] : [{ field: 'username', message: 'Укажите логин' }]),
    ...(password ? [] : [{ field: 'password', message: 'Укажите пароль' }]),
  ];
  if (errors.length) {
    throw validationFailed(errors);
  }

  const key = username.toLowerCase();
  const recent = db.loginFailures
    .filter((failure) => failure.username === key && now.getTime() - failure.at < FAILURE_WINDOW_MS)
    .map((failure) => failure.at);
  if (recent.length >= FAILURE_LIMIT) {
    const retryAfter = Math.ceil((Math.min(...recent) + FAILURE_WINDOW_MS - now.getTime()) / 1000);
    logFromContext(ctx, 'LOGIN_LOCKED', username, 'Превышено число попыток входа');
    throw new MockProblem(
      429,
      'TOO_MANY_ATTEMPTS',
      'Слишком много попыток входа. Повторите позже.',
      undefined,
      { 'Retry-After': String(retryAfter) },
    );
  }

  const user = db.users.find((candidate) => candidate.username.toLowerCase() === key);
  if (!user || user.password !== password || !user.active) {
    db.loginFailures.push({ username: key, at: now.getTime() });
    const inactive = user && user.password === password;
    logFromContext(
      ctx,
      'LOGIN_FAILURE',
      username,
      inactive ? 'Учетная запись отключена' : 'Неверный логин или пароль',
    );
    throw new MockProblem(401, 'INVALID_CREDENTIALS', 'Неверный логин или пароль');
  }
  user.lastLoginAt = toIsoDateTime(now);
  logFromContext(ctx, 'LOGIN_SUCCESS', user.username);
  return { status: 200, body: loginResponse(user, db, now) satisfies LoginResponse };
}

function me(ctx: MockContext): MockResult {
  return { status: 200, body: toUserDto(requireUser(ctx), ctx.db) satisfies UserDto };
}

function changePassword(ctx: MockContext): MockResult {
  const user = requireUser(ctx);
  const request = (ctx.body ?? {}) as Partial<ChangePasswordRequest>;
  const currentPassword = text(request.currentPassword);
  const newPassword = text(request.newPassword);
  const strong =
    newPassword.length >= 8 &&
    newPassword.length <= 72 &&
    /\p{L}/u.test(newPassword) &&
    /\d/.test(newPassword);
  const errors = [
    ...(currentPassword ? [] : [{ field: 'currentPassword', message: 'Укажите текущий пароль' }]),
    ...(strong ? [] : [{ field: 'newPassword', message: 'От 8 до 72 символов, хотя бы одна буква и цифра' }]),
  ];
  if (errors.length) {
    throw validationFailed(errors);
  }
  if (currentPassword !== user.password) {
    throw new MockProblem(422, 'INVALID_CURRENT_PASSWORD', 'Текущий пароль указан неверно.');
  }
  user.password = newPassword;
  user.mustChangePassword = false;
  user.ver += 1;
  logFromContext(ctx, 'PASSWORD_CHANGED', user.username);
  return { status: 200, body: loginResponse(user, ctx.db, ctx.now) satisfies LoginResponse };
}

export const AUTH_HANDLERS: Partial<Record<ApiEndpoint, MockHandler>> = {
  'POST /api/auth/login': login,
  'GET /api/auth/me': me,
  'POST /api/auth/change-password': changePassword,
};
