import { HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { ErrorHandler } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { Router, provideRouter } from '@angular/router';
import { NEVER, of, throwError } from 'rxjs';
import { vi } from 'vitest';

import type { UserDto } from '@core/api/models';
import { AuthService } from '@core/auth/auth.service';

import { LoginPage } from './login.page';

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

function failure(status: number, headers?: Record<string, string>) {
  return throwError(() => new HttpErrorResponse({ status, headers: new HttpHeaders(headers) }));
}

async function setup(login = vi.fn().mockReturnValue(of(USER))) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: AuthService, useValue: { login } },
      { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
      // Спрайт иконок в тесте не регистрируется.
      { provide: ErrorHandler, useValue: { handleError: () => undefined } },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  const fixture = TestBed.createComponent(LoginPage);
  await fixture.whenStable();
  const element = fixture.nativeElement as HTMLElement;
  const input = (name: string) =>
    element.querySelector<HTMLInputElement>(`input[formcontrolname="${name}"]`)!;

  async function submit(username = '', password = ''): Promise<void> {
    for (const [name, value] of [
      ['username', username],
      ['password', password],
    ] as const) {
      input(name).value = value;
      input(name).dispatchEvent(new Event('input'));
    }
    element.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await fixture.whenStable();
  }

  const alert = () => element.querySelector('[role="alert"]')?.textContent;

  return { fixture, element, input, submit, alert, login, navigate };
}

describe('LoginPage', () => {
  it('renders outline form fields', async () => {
    const { element } = await setup();

    const fields = element.querySelectorAll('mat-form-field');
    expect(fields.length).toBeGreaterThan(0);
    expect(element.querySelectorAll('mat-form-field .mdc-text-field--outlined').length).toBe(fields.length);
  });

  it('shows field errors and sends nothing on an empty submit', async () => {
    const { element, submit, login } = await setup();

    await submit();

    expect(login).not.toHaveBeenCalled();
    expect(element.textContent).toContain('Укажите логин');
    expect(element.textContent).toContain('Укажите пароль');
  });

  it('reports wrong credentials and clears the password', async () => {
    const { input, submit, alert } = await setup(vi.fn().mockReturnValue(failure(401)));

    await submit('user', 'wrong');

    expect(alert()).toContain('Неверный логин или пароль');
    expect(input('password').value).toBe('');
    expect(input('username').value).toBe('user');
  });

  it('tells how long to wait after too many attempts', async () => {
    const { submit, alert } = await setup(vi.fn().mockReturnValue(failure(429, { 'Retry-After': '540' })));

    await submit('user', 'wrong');

    expect(alert()).toContain('через 9 мин');
  });

  it('asks to retry later without Retry-After', async () => {
    const { submit, alert } = await setup(vi.fn().mockReturnValue(failure(429)));

    await submit('user', 'wrong');

    expect(alert()).toContain('Повторите позже');
  });

  it('ignores an external returnUrl', async () => {
    const { fixture, submit, navigate } = await setup();
    fixture.componentRef.setInput('returnUrl', '//evil.io');

    await submit('user', 'Demo2026');

    expect(navigate).toHaveBeenCalledWith('/tickets', { replaceUrl: true });
  });

  it('returns to an in-app returnUrl', async () => {
    const { fixture, submit, navigate } = await setup();
    fixture.componentRef.setInput('returnUrl', '/profile');

    await submit('user', 'Demo2026');

    expect(navigate).toHaveBeenCalledWith('/profile', { replaceUrl: true });
  });

  it('forces the password change', async () => {
    const { fixture, submit, navigate } = await setup(
      vi.fn().mockReturnValue(of({ ...USER, mustChangePassword: true })),
    );
    fixture.componentRef.setInput('returnUrl', '/profile');

    await submit('newbie', 'Demo2026');

    expect(navigate).toHaveBeenCalledWith('/change-password', { replaceUrl: true });
  });

  it('shows a server field error under its field', async () => {
    const error = new HttpErrorResponse({
      status: 400,
      error: {
        title: 'Bad Request',
        status: 400,
        detail: 'Проверьте поля.',
        code: 'VALIDATION_FAILED',
        errors: [{ field: 'username', message: 'Недопустимый логин' }],
      },
    });
    const { input, submit } = await setup(vi.fn().mockReturnValue(throwError(() => error)));

    await submit('user', 'Demo2026');

    const field = input('username').closest('mat-form-field');
    expect(field?.querySelector('mat-error')?.textContent).toContain('Недопустимый логин');
  });

  it('ignores a second submit while pending', async () => {
    const { submit, login } = await setup(vi.fn().mockReturnValue(NEVER));

    await submit('user', 'Demo2026');
    await submit('user', 'Demo2026');

    expect(login).toHaveBeenCalledTimes(1);
  });

  it('focuses the password after wrong credentials', async () => {
    const { input, submit } = await setup(vi.fn().mockReturnValue(failure(401)));

    await submit('user', 'wrong');

    expect(document.activeElement).toBe(input('password'));
  });

  it('unlocks the button when the navigation does not happen', async () => {
    const { fixture, element, submit, navigate } = await setup();
    navigate.mockResolvedValue(false);

    await submit('user', 'Demo2026');
    await fixture.whenStable();

    expect(element.querySelector('button[type="submit"]')?.textContent?.trim()).toBe('Войти');
  });
});
