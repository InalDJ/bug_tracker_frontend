import {
  HttpClient,
  HttpContext,
  HttpInterceptorFn,
  provideHttpClient,
  withInterceptors,
} from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { NotifyService } from '@shared/notify/notify.service';
import { tap } from 'rxjs';

import { AuthService } from '../auth/auth.service';
import { SILENT_ERRORS, errorInterceptor } from './error.interceptor';

const CURRENT = { Authorization: 'Bearer abc' };

describe('errorInterceptor', () => {
  const user = signal<object | null>({});
  const auth = {
    currentUser: user,
    isAuthenticated: computed(() => !!user()),
    token: () => 'abc',
    logout: vi.fn(),
    markPasswordChangeRequired: vi.fn(),
  };
  const notify = { error: vi.fn() };
  const router = { url: '/tickets', navigate: vi.fn() };
  let original: unknown;
  let received: unknown;
  let rewritten: boolean;
  let http: HttpClient;
  let controller: HttpTestingController;

  const capture: HttpInterceptorFn = (request, next) =>
    next(request).pipe(tap({ error: (error: unknown) => (original = error) }));

  beforeEach(() => {
    vi.clearAllMocks();
    user.set({});
    router.url = '/tickets';
    original = undefined;
    received = undefined;
    rewritten = false;
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([errorInterceptor, capture])),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: auth },
        { provide: NotifyService, useValue: notify },
        { provide: Router, useValue: router },
      ],
    });
    http = TestBed.inject(HttpClient);
    controller = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    controller.verify();
    // Ошибка пробрасывается дальше без изменений, кроме разобранного JSON из Blob.
    expect(received).toBeDefined();
    if (!rewritten) {
      expect(received).toBe(original);
    }
  });

  async function failBlob(status: number, code: string): Promise<void> {
    rewritten = true;
    const url = '/api/attachments/3/content';
    http
      .get(url, { headers: CURRENT, responseType: 'blob' })
      .subscribe({ error: (error: unknown) => (received = error) });
    const problem = { title: 'Error', status, detail: 'Error', code };
    controller
      .expectOne(url)
      .flush(new Blob([JSON.stringify(problem)], { type: 'application/problem+json' }), {
        status,
        statusText: 'Error',
      });
    await vi.waitFor(() => expect(received).toBeDefined());
    expect(received).toMatchObject({ status, error: problem });
  }

  it('reads the code from a Blob body before the password change', async () => {
    await failBlob(403, 'PASSWORD_CHANGE_REQUIRED');

    expect(router.navigate).toHaveBeenCalledWith(['/change-password']);
    expect(notify.error).not.toHaveBeenCalled();
  });

  it('reads the code from a Blob body of an expired token', async () => {
    await failBlob(401, 'TOKEN_EXPIRED');

    expect(auth.logout).toHaveBeenCalledWith({ returnUrl: '/tickets', reason: 'expired' });
  });

  function fail(
    status: number,
    body: { code?: string; traceId?: string } = {},
    options: { url?: string; method?: string; headers?: Record<string, string>; context?: HttpContext } = {},
  ): void {
    const { url = '/api/tickets', method = 'GET', headers = CURRENT, context } = options;
    http
      .request(method, url, { headers, context })
      .subscribe({ error: (error: unknown) => (received = error) });
    const problem = { title: 'Error', status, detail: 'Error', code: 'INTERNAL_ERROR', ...body };
    const request = controller.expectOne(url);
    if (status === 0) {
      request.error(new ProgressEvent('error'));
    } else {
      request.flush(problem, { status, statusText: 'Error' });
    }
  }

  function silent(): HttpContext {
    return new HttpContext().set(SILENT_ERRORS, true);
  }

  function expectNoAction(): void {
    expect(auth.logout).not.toHaveBeenCalled();
    expect(auth.markPasswordChangeRequired).not.toHaveBeenCalled();
    expect(notify.error).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
  }

  it.each([
    ['TOKEN_EXPIRED', 'expired'],
    ['UNAUTHORIZED', 'unauthorized'],
  ])('logs out on 401 %s', (code, reason) => {
    fail(401, { code });

    expect(auth.logout).toHaveBeenCalledWith({ returnUrl: '/tickets', reason });
    expect(notify.error).not.toHaveBeenCalled();
  });

  it('ignores 401 without a session', () => {
    user.set(null);

    fail(401);

    expectNoAction();
  });

  it('ignores 401 for a stale token', () => {
    fail(401, {}, { headers: { Authorization: 'Bearer old' } });

    expectNoAction();
  });

  it('ignores 401 for a request without a token', () => {
    fail(401, {}, { headers: {} });

    expectNoAction();
  });

  it('ignores the login request', () => {
    fail(401, {}, { url: '/api/auth/login', method: 'POST' });

    expectNoAction();
  });

  it('ignores requests outside the API', () => {
    fail(500, {}, { url: '/icons/sprite.svg' });

    expectNoAction();
  });

  it('sends the user to the password change', () => {
    fail(403, { code: 'PASSWORD_CHANGE_REQUIRED' });

    expect(auth.markPasswordChangeRequired).toHaveBeenCalled();
    expect(router.navigate).toHaveBeenCalledWith(['/change-password']);
    expect(notify.error).not.toHaveBeenCalled();
  });

  it('does not navigate when already on the password change', () => {
    router.url = '/change-password';

    fail(403, { code: 'PASSWORD_CHANGE_REQUIRED' });

    expect(auth.markPasswordChangeRequired).toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it.each<[number, { code?: string; traceId?: string }, string]>([
    [403, { code: 'FORBIDDEN' }, 'Недостаточно прав'],
    [0, {}, 'Нет связи с сервером'],
    [502, {}, 'Сервер недоступен'],
    [503, {}, 'Сервер недоступен'],
    [504, {}, 'Сервер недоступен'],
    [500, { traceId: 't-1' }, 'Ошибка сервера. traceId: t-1'],
    [500, {}, 'Ошибка сервера'],
  ])('shows a toast for status %i', (status, body, message) => {
    fail(status, body);

    expect(notify.error).toHaveBeenCalledExactlyOnceWith(message);
    expect(auth.logout).not.toHaveBeenCalled();
  });

  it.each([400, 404, 409, 413, 415, 422, 429])('leaves status %i to the screen', (status) => {
    fail(status);

    expectNoAction();
  });

  it.each([0, 403, 500, 503])('shows no toast for a silent request with status %i', (status) => {
    fail(status, {}, { context: silent() });

    expectNoAction();
  });

  it('still logs out on 401 for a silent request', () => {
    fail(401, { code: 'TOKEN_EXPIRED' }, { context: silent() });

    expect(auth.logout).toHaveBeenCalledWith({ returnUrl: '/tickets', reason: 'expired' });
  });

  it('still sends a silent request to the password change', () => {
    fail(403, { code: 'PASSWORD_CHANGE_REQUIRED' }, { context: silent() });

    expect(router.navigate).toHaveBeenCalledWith(['/change-password']);
    expect(notify.error).not.toHaveBeenCalled();
  });
});
