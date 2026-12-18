import { HttpErrorResponse } from '@angular/common/http';
import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { NotifyService } from '@shared/notify/notify.service';
import { Observable, firstValueFrom, map, tap, timeout } from 'rxjs';

import { AuthApi } from '../api/auth-api.service';
import type { ChangePasswordRequest, LoginRequest, LoginResponse, UserDto } from '../api/models';
import { START_URL } from './access';
import { safeReturnUrl } from './return-url';
import { TOKEN_KEY, clearStoredSession, readStoredSession, writeStoredSession } from './token-storage';

const INIT_TIMEOUT_MS = 10_000;
const MAX_TIMER_MS = 2_147_483_647;

export interface LogoutOptions {
  returnUrl?: string;
  reason?: 'expired' | 'unauthorized';
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly api = inject(AuthApi);
  private readonly router = inject(Router);
  private readonly notify = inject(NotifyService);
  private readonly userState = signal<UserDto | null>(null);
  private tokenValue: string | null = null;
  private expiryTimer?: ReturnType<typeof setTimeout>;

  readonly currentUser = this.userState.asReadonly();
  readonly isAuthenticated = computed(() => !!this.currentUser());

  // Без HTTP в конструкторе: интерцепторы внедряют AuthService (иначе цикл NG0200).
  constructor() {
    const listener = (event: StorageEvent) => this.onStorage(event);
    window.addEventListener('storage', listener);
    inject(DestroyRef).onDestroy(() => window.removeEventListener('storage', listener));
  }

  token(): string | null {
    return this.tokenValue;
  }

  /** Restores the stored session. Never rejects. */
  async init(): Promise<void> {
    const stored = readStoredSession();
    const expiresAt = stored ? Date.parse(stored.expiresAt) : Number.NaN;
    if (!stored || Number.isNaN(expiresAt) || expiresAt <= Date.now()) {
      clearStoredSession();
      return;
    }
    this.tokenValue = stored.token;
    try {
      const user = await firstValueFrom(this.api.me().pipe(timeout(INIT_TIMEOUT_MS)));
      this.userState.set(user);
      this.scheduleExpiry(expiresAt);
    } catch (error) {
      this.tokenValue = null;
      // Прочие ошибки (сеть, 5xx, таймаут) сохраняют хранилище: перезагрузка восстановит сессию.
      if (error instanceof HttpErrorResponse && error.status === 401) {
        clearStoredSession();
      }
    }
  }

  login(request: LoginRequest): Observable<UserDto> {
    return this.api.login(request).pipe(
      tap((response) => this.startSession(response)),
      map((response) => response.user),
    );
  }

  changePassword(request: ChangePasswordRequest): Observable<UserDto> {
    return this.api.changePassword(request).pipe(
      tap((response) => this.startSession(response)),
      map((response) => response.user),
    );
  }

  logout(opts: LogoutOptions = {}): void {
    this.clearSession();
    if (opts.reason === 'expired') {
      this.notify.info('Сессия истекла. Войдите снова.');
    } else if (opts.reason === 'unauthorized') {
      this.notify.info('Сессия завершена. Войдите снова.');
    }
    this.goToLogin(opts.returnUrl);
  }

  markPasswordChangeRequired(): void {
    this.userState.update((user) => user && { ...user, mustChangePassword: true });
  }

  private startSession(response: LoginResponse): void {
    writeStoredSession(response.accessToken, response.expiresAt);
    this.tokenValue = response.accessToken;
    this.userState.set(response.user);
    this.scheduleExpiry(Date.parse(response.expiresAt));
  }

  private clearSession(): void {
    // Чужой токен (записан другой вкладкой) не удаляется.
    if ((readStoredSession()?.token ?? null) === this.tokenValue) {
      clearStoredSession();
    }
    this.resetState();
  }

  private resetState(): void {
    clearTimeout(this.expiryTimer);
    this.tokenValue = null;
    this.userState.set(null);
  }

  private goToLogin(rawReturnUrl: string | undefined): void {
    if (this.router.url.startsWith('/login')) {
      return;
    }
    const returnUrl = safeReturnUrl(rawReturnUrl);
    void this.router.navigate(['/login'], { queryParams: returnUrl ? { returnUrl } : {} });
  }

  private scheduleExpiry(expiresAtMs: number): void {
    clearTimeout(this.expiryTimer);
    if (Number.isNaN(expiresAtMs)) {
      return; // no timer; server 401 still ends the session
    }
    const left = expiresAtMs - Date.now();
    if (left <= 0) {
      return; // skewed/past: rely on server 401
    }
    this.expiryTimer = setTimeout(
      () => {
        if (Date.now() >= expiresAtMs) {
          this.logout({ returnUrl: this.router.url, reason: 'expired' });
        } else {
          this.scheduleExpiry(expiresAtMs); // chunked wait
        }
      },
      Math.min(left, MAX_TIMER_MS),
    );
  }

  private onStorage(event: StorageEvent): void {
    if (event.key !== TOKEN_KEY && event.key !== null) {
      return;
    }
    const stored = readStoredSession();
    if (!stored) {
      if (this.tokenValue) {
        this.dropSession();
      }
    } else if (stored.token !== this.tokenValue) {
      this.adoptSession(stored.token, Date.parse(stored.expiresAt));
    }
  }

  /** Ends the session of this tab only; storage belongs to the tab that changed it. */
  private dropSession(): void {
    this.resetState();
    this.goToLogin(this.router.url);
  }

  private adoptSession(token: string, expiresAtMs: number): void {
    // Таймер прежнего токена не должен сработать, пока идет me: он стер бы чужую запись.
    clearTimeout(this.expiryTimer);
    this.tokenValue = token;
    this.api.me().subscribe({
      next: (user) => {
        if (this.tokenValue !== token) {
          return;
        }
        this.userState.set(user);
        this.scheduleExpiry(expiresAtMs);
        this.leaveAuthPage(user);
      },
      error: () => {
        if (this.tokenValue === token) {
          this.dropSession();
        }
      },
    });
  }

  private leaveAuthPage(user: UserDto): void {
    const url = this.router.url;
    if (user.mustChangePassword || !(url.startsWith('/login') || url.startsWith('/change-password'))) {
      return;
    }
    const returnUrl = safeReturnUrl(this.router.parseUrl(url).queryParams['returnUrl']);
    void this.router.navigateByUrl(returnUrl ?? START_URL[user.role], { replaceUrl: true });
  }
}
