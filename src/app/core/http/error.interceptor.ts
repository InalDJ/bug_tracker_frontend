import { HttpContextToken, HttpErrorResponse, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { NotifyService } from '@shared/notify/notify.service';
import { readBlobText } from '@shared/util/download';
import { type Observable, catchError, from, mergeMap, throwError } from 'rxjs';

import { toApiProblem } from '../api/api-problem';
import { AuthService } from '../auth/auth.service';
import { isApiUrl, isLoginRequest } from './api-url';

/** Без тостов: ошибку показывает сам экран. Выход по 401 и смена пароля остаются. */
export const SILENT_ERRORS = new HttpContextToken<boolean>(() => false);

export const errorInterceptor: HttpInterceptorFn = (request, next) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const notify = inject(NotifyService);

  function handle(error: HttpErrorResponse, sent: HttpRequest<unknown>): void {
    const problem = toApiProblem(error);
    const { status } = error;
    if (status === 401) {
      // Только для активной сессии и запроса с текущим токеном: без циклов и каскадов.
      if (auth.isAuthenticated() && sent.headers.get('Authorization') === `Bearer ${auth.token()}`) {
        auth.logout({
          returnUrl: router.url,
          reason: problem.code === 'TOKEN_EXPIRED' ? 'expired' : 'unauthorized',
        });
      }
    } else if (status === 403 && problem.code === 'PASSWORD_CHANGE_REQUIRED') {
      auth.markPasswordChangeRequired();
      if (!router.url.startsWith('/change-password')) {
        void router.navigate(['/change-password']);
      }
    } else if (sent.context.get(SILENT_ERRORS)) {
      return;
    } else if (status === 403) {
      notify.error('Недостаточно прав');
    } else if (status === 0) {
      notify.error('Нет связи с сервером');
    } else if (status >= 502 && status <= 504) {
      notify.error('Сервер недоступен');
    } else if (status >= 500) {
      notify.error(problem.traceId ? `Ошибка сервера. traceId: ${problem.traceId}` : 'Ошибка сервера');
    }
  }

  function report(error: unknown): Observable<never> {
    if (error instanceof HttpErrorResponse && isApiUrl(request.url) && !isLoginRequest(request)) {
      handle(error, request);
    }
    return throwError(() => error);
  }

  return next(request).pipe(
    catchError((error: unknown) =>
      error instanceof HttpErrorResponse && isJsonBlob(error.error)
        ? from(withParsedBody(error, error.error)).pipe(mergeMap(report))
        : report(error),
    ),
  );
};

function isJsonBlob(body: unknown): body is Blob {
  return body instanceof Blob && /^application\/(problem\+)?json/.test(body.type);
}

/** При `responseType: 'blob'` тело ошибки приходит как Blob: без разбора теряется `code`. */
async function withParsedBody(error: HttpErrorResponse, blob: Blob): Promise<HttpErrorResponse> {
  try {
    const body: unknown = JSON.parse(await readBlobText(blob));
    return new HttpErrorResponse({
      error: body,
      headers: error.headers,
      status: error.status,
      statusText: error.statusText,
      url: error.url ?? undefined,
    });
  } catch {
    return error;
  }
}
