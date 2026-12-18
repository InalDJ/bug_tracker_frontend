import { HttpClient, HttpErrorResponse, provideHttpClient, withInterceptors } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';

import type { LoginResponse, UserDto } from '@core/api/models';

import { setTokenTtl } from '../auth/token';
import { hdMock } from '../control';
import { mockBackendInterceptor } from '../mock-backend.interceptor';

const START = new Date('2026-06-10T09:00:00Z');
const MINUTE = 60_000;

describe('mock auth handlers', () => {
  let http: HttpClient;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(START);
    hdMock.reset(false);
    hdMock.setLatency(0, 0);
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withInterceptors([mockBackendInterceptor]))],
    });
    http = TestBed.inject(HttpClient);
  });

  afterEach(() => {
    hdMock.setLatency(150, 400);
    setTokenTtl(24 * 60 * 60);
    vi.useRealTimers();
  });

  function login(username: string, password = 'Demo2026'): Promise<LoginResponse> {
    return firstValueFrom(http.post<LoginResponse>('/api/auth/login', { username, password }));
  }

  function bearer(token: string): { headers: Record<string, string> } {
    return { headers: { Authorization: `Bearer ${token}` } };
  }

  function categories(token: string): Promise<unknown> {
    return firstValueFrom(http.get('/api/categories', bearer(token)));
  }

  it('logs in and returns the current user', async () => {
    const response = await login('operator');

    expect(response.tokenType).toBe('Bearer');
    expect(response.user).toMatchObject({ username: 'operator', role: 'OPERATOR' });
    expect(response.user.lastLoginAt).toBe('2026-06-10T09:00:00Z');
    expect(response.user).not.toHaveProperty('password');
    const me = await firstValueFrom(http.get<UserDto>('/api/auth/me', bearer(response.accessToken)));
    expect(me.username).toBe('operator');
  });

  it('rejects a wrong password with 401', async () => {
    await expect(login('operator', 'wrong')).rejects.toMatchObject({
      status: 401,
      error: { code: 'INVALID_CREDENTIALS', detail: 'Неверный логин или пароль' },
    });
  });

  it('rejects an inactive user with 401', async () => {
    await expect(login('blocked')).rejects.toMatchObject({
      status: 401,
      error: { code: 'INVALID_CREDENTIALS' },
    });
  });

  it('locks the login after 5 failures until the oldest one leaves the window', async () => {
    for (let attempt = 0; attempt < 5; attempt++) {
      await expect(login('operator', 'wrong')).rejects.toMatchObject({ status: 401 });
    }
    vi.setSystemTime(new Date(START.getTime() + MINUTE));

    const error: unknown = await login('operator').catch((reason: unknown) => reason);

    expect(error).toBeInstanceOf(HttpErrorResponse);
    const response = error as HttpErrorResponse;
    expect(response.status).toBe(429);
    expect(response.error).toMatchObject({ code: 'TOO_MANY_ATTEMPTS' });
    expect(response.headers.get('Retry-After')).toBe(String(14 * 60));

    vi.setSystemTime(new Date(START.getTime() + 15 * MINUTE));
    await expect(login('operator')).resolves.toMatchObject({ tokenType: 'Bearer' });
  });

  it('answers 401 UNAUTHORIZED to me without a token', async () => {
    await expect(firstValueFrom(http.get('/api/auth/me'))).rejects.toMatchObject({
      status: 401,
      error: { code: 'UNAUTHORIZED' },
    });
  });

  it('answers 401 TOKEN_EXPIRED to an expired token', async () => {
    hdMock.setTokenTtl(60);
    const { accessToken } = await login('operator');
    vi.setSystemTime(new Date(START.getTime() + 2 * MINUTE));

    await expect(firstValueFrom(http.get('/api/auth/me', bearer(accessToken)))).rejects.toMatchObject({
      status: 401,
      error: { code: 'TOKEN_EXPIRED' },
    });
  });

  it('requires a password change before anything else', async () => {
    const { accessToken } = await login('newbie');
    await expect(categories(accessToken)).rejects.toMatchObject({
      status: 403,
      error: { code: 'PASSWORD_CHANGE_REQUIRED' },
    });

    const changed = await firstValueFrom(
      http.post<LoginResponse>(
        '/api/auth/change-password',
        { currentPassword: 'Demo2026', newPassword: 'Changed2026' },
        bearer(accessToken),
      ),
    );

    expect(changed.user.mustChangePassword).toBe(false);
    await expect(categories(changed.accessToken)).resolves.toBeInstanceOf(Array);
    await expect(categories(accessToken)).rejects.toMatchObject({ status: 401 });
  });

  function lastEvent() {
    return hdMock.dump().securityEvents.at(-1);
  }

  it('logs a successful login', async () => {
    await login('operator');

    expect(lastEvent()).toMatchObject({
      type: 'LOGIN_SUCCESS',
      username: 'operator',
      method: 'POST',
      path: '/api/auth/login',
    });
  });

  it('logs a failed login with the typed login', async () => {
    await expect(login(' Nobody ', 'wrong')).rejects.toMatchObject({ status: 401 });

    expect(lastEvent()).toMatchObject({
      type: 'LOGIN_FAILURE',
      username: 'Nobody',
      details: 'Неверный логин или пароль',
    });
  });

  it('logs a login of a disabled account', async () => {
    await expect(login('blocked')).rejects.toMatchObject({ status: 401 });

    expect(lastEvent()).toMatchObject({ type: 'LOGIN_FAILURE', details: 'Учетная запись отключена' });
  });

  it('logs a locked login', async () => {
    for (let attempt = 0; attempt < 5; attempt++) {
      await expect(login('operator', 'wrong')).rejects.toMatchObject({ status: 401 });
    }
    await expect(login('operator')).rejects.toMatchObject({ status: 429 });

    expect(lastEvent()).toMatchObject({
      type: 'LOGIN_LOCKED',
      username: 'operator',
      details: 'Превышено число попыток входа',
    });
  });

  it('logs a password change and never writes passwords to the details', async () => {
    await expect(login('newbie', 'Wrong2026')).rejects.toMatchObject({ status: 401 });
    const { accessToken } = await login('newbie');
    await firstValueFrom(
      http.post<LoginResponse>(
        '/api/auth/change-password',
        { currentPassword: 'Demo2026', newPassword: 'Changed2026' },
        bearer(accessToken),
      ),
    );

    expect(lastEvent()).toMatchObject({
      type: 'PASSWORD_CHANGED',
      username: 'newbie',
      path: '/api/auth/change-password',
    });
    for (const { details } of hdMock.dump().securityEvents) {
      expect(details ?? '').not.toMatch(/Demo2026|Wrong2026|Changed2026/);
    }
  });

  it('forbids categories to the analyst', async () => {
    const { accessToken } = await login('analyst');
    await expect(categories(accessToken)).rejects.toMatchObject({
      status: 403,
      error: { code: 'FORBIDDEN' },
    });
  });
});
