import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { NotifyService } from '@shared/notify/notify.service';
import type { MockInstance } from 'vitest';

import type { LoginResponse, UserDto } from '../api/models';
import { jwtInterceptor } from '../http/jwt.interceptor';
import { AuthService } from './auth.service';
import { EXPIRES_KEY, TOKEN_KEY, writeStoredSession } from './token-storage';

const START = new Date('2026-06-10T09:00:00Z');
const HOUR = 60 * 60_000;
const MAX_TIMER_MS = 2_147_483_647;

const USER: UserDto = {
  id: 1,
  username: 'user',
  fullName: 'Иван Петров',
  email: 'user@example.com',
  role: 'REQUESTER',
  active: true,
  mustChangePassword: false,
  createdAt: '2026-01-01T00:00:00Z',
  lastLoginAt: null,
  groups: [],
};

function iso(offsetMs: number): string {
  return new Date(START.getTime() + offsetMs).toISOString();
}

describe('AuthService', () => {
  let auth: AuthService;
  let http: HttpTestingController;
  const notify = { info: vi.fn(), error: vi.fn(), success: vi.fn() };
  let navigate: MockInstance<Router['navigate']>;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(START);
    localStorage.clear();
    notify.info.mockClear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([jwtInterceptor])),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: NotifyService, useValue: notify },
      ],
    });
    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    auth = TestBed.inject(AuthService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    vi.useRealTimers();
  });

  function login(expiresInMs = HOUR, token = 'token-a'): void {
    auth.login({ username: 'user', password: 'Demo2026' }).subscribe();
    const response: LoginResponse = {
      accessToken: token,
      tokenType: 'Bearer',
      expiresAt: iso(expiresInMs),
      user: USER,
    };
    http.expectOne('/api/auth/login').flush(response);
  }

  function storageEvent(): void {
    window.dispatchEvent(new StorageEvent('storage', { key: TOKEN_KEY }));
  }

  it('does not call the server without a stored session', async () => {
    await auth.init();

    http.expectNone('/api/auth/me');
    expect(auth.currentUser()).toBeNull();
  });

  it('drops an expired stored session without a request', async () => {
    writeStoredSession('token-a', iso(-1000));

    await auth.init();

    http.expectNone('/api/auth/me');
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
    expect(localStorage.getItem(EXPIRES_KEY)).toBeNull();
  });

  it('restores a valid session', async () => {
    writeStoredSession('token-a', iso(HOUR));

    const done = auth.init();
    const request = http.expectOne('/api/auth/me');
    expect(request.request.headers.get('Authorization')).toBe('Bearer token-a');
    request.flush(USER);
    await done;

    expect(auth.currentUser()).toEqual(USER);
    expect(auth.isAuthenticated()).toBe(true);
  });

  it('clears storage when me answers 401', async () => {
    writeStoredSession('token-a', iso(HOUR));

    const done = auth.init();
    http.expectOne('/api/auth/me').flush(null, { status: 401, statusText: 'Unauthorized' });
    await done;

    expect(auth.currentUser()).toBeNull();
    expect(auth.token()).toBeNull();
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
  });

  it('keeps storage when the server is unreachable', async () => {
    writeStoredSession('token-a', iso(HOUR));

    const done = auth.init();
    http.expectOne('/api/auth/me').error(new ProgressEvent('error'));
    await done;

    expect(auth.currentUser()).toBeNull();
    expect(auth.token()).toBeNull();
    expect(localStorage.getItem(TOKEN_KEY)).toBe('token-a');
  });

  it('stores the session on login', () => {
    login();

    expect(localStorage.getItem(TOKEN_KEY)).toBe('token-a');
    expect(localStorage.getItem(EXPIRES_KEY)).toBe(iso(HOUR));
    expect(auth.currentUser()).toEqual(USER);
  });

  it('logs out when the token expires', () => {
    vi.spyOn(TestBed.inject(Router), 'url', 'get').mockReturnValue('/tickets');
    login();

    vi.advanceTimersByTime(HOUR - 1);
    expect(auth.isAuthenticated()).toBe(true);
    vi.advanceTimersByTime(1);

    expect(auth.isAuthenticated()).toBe(false);
    expect(navigate).toHaveBeenCalledWith(['/login'], { queryParams: { returnUrl: '/tickets' } });
    expect(notify.info).toHaveBeenCalledWith('Сессия истекла. Войдите снова.');
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
    expect(localStorage.getItem(EXPIRES_KEY)).toBeNull();
  });

  it('waits in chunks for an expiry beyond the timer limit', () => {
    const lifetime = 40 * 24 * HOUR;
    login(lifetime);

    vi.advanceTimersByTime(MAX_TIMER_MS);
    expect(auth.isAuthenticated()).toBe(true);
    vi.advanceTimersByTime(lifetime - MAX_TIMER_MS);

    expect(auth.isAuthenticated()).toBe(false);
  });

  it('follows a logout made in another tab', () => {
    vi.spyOn(TestBed.inject(Router), 'url', 'get').mockReturnValue('/profile');
    login();

    // Ключ срока остается: так видно, что эта вкладка сама хранилище не очищает.
    localStorage.removeItem(TOKEN_KEY);
    storageEvent();

    expect(auth.currentUser()).toBeNull();
    expect(navigate).toHaveBeenCalledWith(['/login'], { queryParams: { returnUrl: '/profile' } });
    expect(notify.info).not.toHaveBeenCalled();
    expect(localStorage.getItem(EXPIRES_KEY)).toBe(iso(HOUR));
  });

  it('adopts a token written by another tab', () => {
    login();

    writeStoredSession('token-b', iso(HOUR));
    storageEvent();
    const request = http.expectOne('/api/auth/me');
    expect(request.request.headers.get('Authorization')).toBe('Bearer token-b');
    request.flush({ ...USER, id: 2, username: 'admin', role: 'ADMIN' });

    expect(auth.currentUser()?.username).toBe('admin');
    expect(auth.token()).toBe('token-b');
  });

  it('keeps storage written by another tab on logout', () => {
    login();
    writeStoredSession('token-b', iso(HOUR));

    auth.logout();

    expect(auth.currentUser()).toBeNull();
    expect(localStorage.getItem(TOKEN_KEY)).toBe('token-b');
  });

  it('logs out manually without a returnUrl or a toast', () => {
    login();

    auth.logout();

    expect(navigate).toHaveBeenCalledWith(['/login'], { queryParams: {} });
    expect(notify.info).not.toHaveBeenCalled();
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
  });

  it('replaces the token and the expiry timer on a password change', () => {
    login();

    auth.changePassword({ currentPassword: 'Demo2026', newPassword: 'NewPass2026' }).subscribe();
    const response: LoginResponse = {
      accessToken: 'token-b',
      tokenType: 'Bearer',
      expiresAt: iso(2 * HOUR),
      user: USER,
    };
    http.expectOne('/api/auth/change-password').flush(response);

    expect(auth.token()).toBe('token-b');
    expect(localStorage.getItem(TOKEN_KEY)).toBe('token-b');
    expect(localStorage.getItem(EXPIRES_KEY)).toBe(iso(2 * HOUR));
    vi.advanceTimersByTime(HOUR);
    expect(auth.isAuthenticated()).toBe(true);
    vi.advanceTimersByTime(HOUR);
    expect(auth.isAuthenticated()).toBe(false);
  });

  it('marks the required password change', () => {
    login();

    auth.markPasswordChangeRequired();

    expect(auth.currentUser()?.mustChangePassword).toBe(true);
  });

  it('does not create a user when marking the password change without a session', () => {
    auth.markPasswordChangeRequired();

    expect(auth.currentUser()).toBeNull();
  });

  it('drops the session when me fails for a token of another tab', () => {
    vi.spyOn(TestBed.inject(Router), 'url', 'get').mockReturnValue('/profile');
    login();

    writeStoredSession('token-b', iso(HOUR));
    storageEvent();
    http.expectOne('/api/auth/me').flush(null, { status: 500, statusText: 'Error' });

    expect(auth.currentUser()).toBeNull();
    expect(navigate).toHaveBeenCalledWith(['/login'], { queryParams: { returnUrl: '/profile' } });
    expect(localStorage.getItem(TOKEN_KEY)).toBe('token-b');
  });

  it('ignores a stale me response after a newer token', () => {
    login();

    writeStoredSession('token-b', iso(HOUR));
    storageEvent();
    const stale = http.expectOne('/api/auth/me');
    writeStoredSession('token-c', iso(HOUR));
    storageEvent();
    http.expectOne('/api/auth/me').flush({ ...USER, id: 3, username: 'analyst' });
    stale.flush({ ...USER, id: 2, username: 'admin' });

    expect(auth.currentUser()?.username).toBe('analyst');
    expect(auth.token()).toBe('token-c');
  });

  it.each([
    ['leaves the login page for the returnUrl', '/login?returnUrl=%2Fprofile', false, '/profile'],
    ['stays on the login page when a password change is required', '/login', true, null],
    ['stays on other pages', '/profile', false, null],
  ])('on a token from another tab %s', (_title, url, mustChangePassword, target) => {
    const router = TestBed.inject(Router);
    vi.spyOn(router, 'url', 'get').mockReturnValue(url);
    const navigateByUrl = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

    writeStoredSession('token-b', iso(HOUR));
    storageEvent();
    http.expectOne('/api/auth/me').flush({ ...USER, mustChangePassword });

    if (target) {
      expect(navigateByUrl).toHaveBeenCalledWith(target, { replaceUrl: true });
    } else {
      expect(navigateByUrl).not.toHaveBeenCalled();
    }
  });

  it('does not navigate on logout when already on the login page', () => {
    vi.spyOn(TestBed.inject(Router), 'url', 'get').mockReturnValue('/login?returnUrl=%2Fprofile');
    login();

    auth.logout();

    expect(navigate).not.toHaveBeenCalled();
  });

  it('gives up restoring after a timeout and keeps storage', async () => {
    writeStoredSession('token-a', iso(HOUR));

    const done = auth.init();
    http.expectOne('/api/auth/me');
    await vi.advanceTimersByTimeAsync(10_000);
    await done;

    expect(auth.currentUser()).toBeNull();
    expect(auth.token()).toBeNull();
    expect(localStorage.getItem(TOKEN_KEY)).toBe('token-a');
  });

  it('drops a stored session with an unreadable expiry', async () => {
    writeStoredSession('token-a', 'not a date');

    await auth.init();

    http.expectNone('/api/auth/me');
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
  });

  it('ignores a storage event for another key', () => {
    login();

    writeStoredSession('token-b', iso(HOUR));
    window.dispatchEvent(new StorageEvent('storage', { key: EXPIRES_KEY }));

    http.expectNone('/api/auth/me');
    expect(auth.token()).toBe('token-a');
  });

  it('ignores a storage event with the same token', () => {
    login();

    storageEvent();

    http.expectNone('/api/auth/me');
    expect(auth.currentUser()).toEqual(USER);
  });

  it('drops the session when another tab clears storage', () => {
    vi.spyOn(TestBed.inject(Router), 'url', 'get').mockReturnValue('/profile');
    login();

    localStorage.clear();
    // Записано после очистки: эта вкладка не должна это стереть.
    localStorage.setItem(EXPIRES_KEY, iso(HOUR));
    window.dispatchEvent(new StorageEvent('storage', { key: null }));

    expect(auth.currentUser()).toBeNull();
    expect(auth.token()).toBeNull();
    expect(navigate).toHaveBeenCalledWith(['/login'], { queryParams: { returnUrl: '/profile' } });
    expect(localStorage.getItem(EXPIRES_KEY)).toBe(iso(HOUR));
  });

  it('keeps the new session when the old timer would fire while adopting', () => {
    login(HOUR);

    writeStoredSession('token-b', iso(2 * HOUR));
    storageEvent();
    const request = http.expectOne('/api/auth/me');
    vi.advanceTimersByTime(HOUR);

    expect(localStorage.getItem(TOKEN_KEY)).toBe('token-b');
    request.flush(USER);
    expect(auth.token()).toBe('token-b');
    expect(auth.isAuthenticated()).toBe(true);
  });
});
