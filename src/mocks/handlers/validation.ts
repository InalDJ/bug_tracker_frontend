import type { ApiProblem } from '@core/api/models';

import { MockProblem } from '../problem';
import type { MockContext } from '../router';
import type { MockUser } from '../seed/users';

export function validationFailed(errors: NonNullable<ApiProblem['errors']>): MockProblem {
  return new MockProblem(400, 'VALIDATION_FAILED', 'Проверьте введенные данные.', errors);
}

export function malformed(parameter: string): MockProblem {
  return new MockProblem(400, 'MALFORMED_REQUEST', `Неверное значение параметра ${parameter}.`);
}

export function requireUser(ctx: MockContext): MockUser {
  if (!ctx.user) {
    throw new MockProblem(401, 'UNAUTHORIZED', 'Требуется вход в систему.');
  }
  return ctx.user;
}
