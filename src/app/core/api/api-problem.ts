import { HttpErrorResponse } from '@angular/common/http';

import type { ApiErrorCode, ApiProblem } from './models';

export function isApiProblem(x: unknown): x is ApiProblem {
  if (typeof x !== 'object' || x === null) {
    return false;
  }
  const problem = x as Partial<Record<keyof ApiProblem, unknown>>;
  return (
    typeof problem.title === 'string' &&
    typeof problem.status === 'number' &&
    typeof problem.detail === 'string' &&
    typeof problem.code === 'string'
  );
}

function fallback(status: number): { code: ApiErrorCode; title: string; detail: string } {
  if (status === 0) {
    return {
      code: 'NETWORK_ERROR',
      title: 'Нет соединения',
      detail: 'Не удалось связаться с сервером. Проверьте подключение к сети.',
    };
  }
  if (status >= 502 && status <= 504) {
    return {
      code: 'SERVICE_UNAVAILABLE',
      title: 'Сервис недоступен',
      detail: 'Сервис временно недоступен. Повторите попытку позже.',
    };
  }
  if (status === 413) {
    return {
      code: 'ATTACHMENT_TOO_LARGE',
      title: 'Слишком большой файл',
      detail: 'Размер вложения превышает допустимый.',
    };
  }
  return {
    code: 'INTERNAL_ERROR',
    title: 'Ошибка сервера',
    detail: 'Произошла внутренняя ошибка. Повторите попытку позже.',
  };
}

export function toApiProblem(err: HttpErrorResponse): ApiProblem {
  const body: unknown = err.error;
  return isApiProblem(body) ? body : { status: err.status, ...fallback(err.status) };
}
