import {
  HttpErrorResponse,
  HttpEvent,
  HttpEventType,
  HttpHeaders,
  HttpInterceptorFn,
  HttpParams,
  HttpRequest,
  HttpResponse,
} from '@angular/common/http';
import { Observable, concat, defer, delay, from, mergeMap, of, throwError } from 'rxjs';

import { authenticate } from './auth/token';
import { mockState } from './control';
import { mockStore } from './db';
import { API_ENDPOINTS } from './endpoints';
import { ADMIN_HANDLERS } from './handlers/admin';
import { ATTACHMENT_HANDLERS } from './handlers/attachments';
import { AUTH_HANDLERS } from './handlers/auth';
import { CATALOG_HANDLERS } from './handlers/catalog';
import { NOTIFICATION_HANDLERS } from './handlers/notifications';
import { REPORT_HANDLERS } from './handlers/reports';
import { TICKET_ACTION_HANDLERS } from './handlers/ticket-actions';
import { TICKET_FEED_HANDLERS } from './handlers/ticket-feed';
import { TICKET_HANDLERS } from './handlers/tickets';
import { MockProblem, buildProblem } from './problem';
import { MockHandler, MockResult, MockRouter } from './router';
import { accessFor } from './rules/url-rules';
import type { MockUser } from './seed/users';

const PASSWORD_CHANGE_ALLOWED = ['GET /api/auth/me', 'POST /api/auth/change-password'];

const notImplemented: MockHandler = () => {
  throw new MockProblem(501, 'MOCK_NOT_IMPLEMENTED', 'Мок-бэкенд пока не реализует этот запрос.');
};

export const mockRouter = new MockRouter();
export const MOCK_HANDLERS = {
  ...AUTH_HANDLERS,
  ...CATALOG_HANDLERS,
  ...TICKET_HANDLERS,
  ...TICKET_FEED_HANDLERS,
  ...TICKET_ACTION_HANDLERS,
  ...ATTACHMENT_HANDLERS,
  ...REPORT_HANDLERS,
  ...ADMIN_HANDLERS,
  ...NOTIFICATION_HANDLERS,
};
for (const endpoint of API_ENDPOINTS) {
  const [method = '', pattern = ''] = endpoint.split(' ');
  mockRouter.register(method, pattern, MOCK_HANDLERS[endpoint] ?? notImplemented);
}

function dispatch(req: HttpRequest<unknown>, url: URL): MockResult {
  const path = url.pathname;
  const route = mockRouter.match(req.method, path);
  const failure = mockState.takeFailure(
    [path, route?.pattern].map((candidate) => `${req.method} ${candidate}`),
  );
  if (failure) {
    throw failure;
  }

  const db = mockStore.db();
  const now = new Date();
  const access = accessFor(req.method, path);
  let user: MockUser | null = null;
  if (access !== 'public') {
    user = authenticate(req.headers.get('Authorization'), db, now);
    if (access !== 'authenticated' && !access.includes(user.role)) {
      throw new MockProblem(403, 'FORBIDDEN', 'Недостаточно прав.');
    }
    if (user.mustChangePassword && !PASSWORD_CHANGE_ALLOWED.includes(`${req.method} ${path}`)) {
      throw new MockProblem(403, 'PASSWORD_CHANGE_REQUIRED', 'Необходимо сменить пароль.');
    }
  }
  if (!route) {
    throw new MockProblem(404, 'NOT_FOUND', 'Ресурс не найден.');
  }

  try {
    return route.handler({
      req,
      params: route.params,
      query: new HttpParams({ fromString: url.search.slice(1) }),
      body: req.body,
      user,
      db,
      now,
    });
  } finally {
    // Сохраняется и после ошибки: неудачный вход тоже меняет состояние.
    if (req.method !== 'GET') {
      mockStore.save();
    }
  }
}

/** Для 201 `Location` строится из пути запроса и `id` созданного ресурса; заголовок обработчика важнее. */
export function responseHeaders(path: string, result: MockResult): Record<string, string> {
  const id = (result.body as { id?: number | string } | null | undefined)?.id;
  return {
    ...(result.status === 201 && id !== undefined ? { Location: `${path}/${id}` } : {}),
    ...result.headers,
  };
}

function uploadEvents(req: HttpRequest<unknown>): HttpEvent<unknown>[] {
  if (!req.reportProgress || !(req.body instanceof FormData)) {
    return [];
  }
  let total = 0;
  req.body.forEach((value) => {
    if (value instanceof Blob) {
      total += value.size;
    }
  });
  return [
    { type: HttpEventType.Sent },
    ...[0.25, 0.5, 0.75, 1].map((share) => ({
      type: HttpEventType.UploadProgress as const,
      loaded: Math.round(total * share),
      total,
    })),
  ];
}

function respond(req: HttpRequest<unknown>): Observable<HttpEvent<unknown>> {
  if (mockState.isOffline()) {
    return throwError(
      () => new HttpErrorResponse({ status: 0, error: new ProgressEvent('error'), url: req.urlWithParams }),
    );
  }
  const url = new URL(req.urlWithParams, 'http://mock');
  let result: MockResult;
  try {
    result = dispatch(req, url);
  } catch (error) {
    if (!(error instanceof MockProblem)) {
      throw error;
    }
    result = { status: error.status, body: buildProblem(error, url.pathname), headers: error.headers };
  }

  const { status, body } = result;
  const failed = status >= 400;
  const headers = new HttpHeaders({
    'Content-Type': failed ? 'application/problem+json' : 'application/json',
    ...responseHeaders(url.pathname, result),
  });
  const response$: Observable<HttpEvent<unknown>> = failed
    ? throwError(() => new HttpErrorResponse({ status, error: body, headers, url: req.urlWithParams }))
    : of(new HttpResponse({ status, body, headers, url: req.urlWithParams }));
  return concat(from(uploadEvents(req)), response$);
}

/** Последний в цепочке: отвечает на все запросы `/api/`, остальные пропускает. */
export const mockBackendInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith('/api/')) {
    return next(req);
  }
  return defer(() => {
    const response$ = respond(req);
    const ms = mockState.latencyMs();
    // `delay` не задерживает ошибки, поэтому задерживается подписка на ответ.
    return ms > 0
      ? of(null).pipe(
          delay(ms),
          mergeMap(() => response$),
        )
      : response$;
  });
};
