import { HttpErrorResponse } from '@angular/common/http';
import { ErrorHandler, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';

import type { UserDto } from '@core/api/models';
import { AuthService } from '@core/auth/auth.service';

import { ChangePasswordForm } from './change-password-form';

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

async function setup(changePassword = vi.fn().mockReturnValue(of(USER))) {
  TestBed.configureTestingModule({
    providers: [
      { provide: AuthService, useValue: { changePassword, currentUser: signal(USER) } },
      { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
      // Спрайт иконок в тесте не регистрируется.
      { provide: ErrorHandler, useValue: { handleError: () => undefined } },
    ],
  });
  const fixture = TestBed.createComponent(ChangePasswordForm);
  const changed = vi.fn();
  fixture.componentInstance.changed.subscribe(changed);
  await fixture.whenStable();
  const element = fixture.nativeElement as HTMLElement;
  const input = (name: string) =>
    element.querySelector<HTMLInputElement>(`input[formcontrolname="${name}"]`)!;

  async function type(name: string, value: string): Promise<void> {
    input(name).value = value;
    input(name).dispatchEvent(new Event('input'));
    input(name).dispatchEvent(new Event('blur'));
    await fixture.whenStable();
  }

  async function submit(): Promise<void> {
    element.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await fixture.whenStable();
  }

  async function fillAndSubmit(): Promise<void> {
    await type('currentPassword', 'Demo2026');
    await type('newPassword', 'NewPass2026');
    await type('confirmPassword', 'NewPass2026');
    await submit();
  }

  const ruleStates = () =>
    Array.from(element.querySelectorAll('.rules .hd-visually-hidden'), (node) => node.textContent?.trim());

  return { element, input, type, submit, fillAndSubmit, ruleStates, changePassword, changed };
}

describe('ChangePasswordForm', () => {
  it('renders outline form fields', async () => {
    const { element } = await setup();

    const fields = element.querySelectorAll('mat-form-field');
    expect(fields.length).toBeGreaterThan(0);
    expect(element.querySelectorAll('mat-form-field .mdc-text-field--outlined').length).toBe(fields.length);
  });

  it('updates the rules while typing', async () => {
    const { type, ruleStates } = await setup();
    expect(ruleStates()).toEqual(['не выполнено', 'не выполнено', 'не выполнено']);

    await type('newPassword', 'abc');
    expect(ruleStates()).toEqual(['не выполнено', 'выполнено', 'не выполнено']);

    await type('newPassword', 'abcdefg1');
    expect(ruleStates()).toEqual(['выполнено', 'выполнено', 'выполнено']);
  });

  it('reports mismatching passwords', async () => {
    const { element, type } = await setup();

    await type('newPassword', 'NewPass2026');
    await type('confirmPassword', 'NewPass2027');

    expect(element.textContent).toContain('Пароли не совпадают');
  });

  it('shows a wrong current password under its field', async () => {
    const error = new HttpErrorResponse({
      status: 422,
      error: {
        title: 'Unprocessable Entity',
        status: 422,
        detail: 'Текущий пароль указан неверно.',
        code: 'INVALID_CURRENT_PASSWORD',
      },
    });
    const { input, fillAndSubmit, changed } = await setup(vi.fn().mockReturnValue(throwError(() => error)));

    await fillAndSubmit();

    const field = input('currentPassword').closest('mat-form-field');
    expect(field?.textContent).toContain('Текущий пароль указан неверно.');
    expect(changed).not.toHaveBeenCalled();
  });

  it('emits the user and resets the form on success', async () => {
    const { input, fillAndSubmit, changePassword, changed } = await setup();

    await fillAndSubmit();

    expect(changePassword).toHaveBeenCalledWith({ currentPassword: 'Demo2026', newPassword: 'NewPass2026' });
    expect(changed).toHaveBeenCalledWith(USER);
    expect(input('currentPassword').value).toBe('');
    expect(input('newPassword').value).toBe('');
    expect(input('confirmPassword').value).toBe('');
  });

  it('shows server field errors of a 400 under their fields', async () => {
    const error = new HttpErrorResponse({
      status: 400,
      error: {
        title: 'Bad Request',
        status: 400,
        detail: 'Проверьте поля.',
        code: 'VALIDATION_FAILED',
        errors: [{ field: 'newPassword', message: 'Пароль уже использовался' }],
      },
    });
    const { input, fillAndSubmit } = await setup(vi.fn().mockReturnValue(throwError(() => error)));

    await fillAndSubmit();

    const field = input('newPassword').closest('mat-form-field');
    expect(field?.querySelector('mat-error')?.textContent).toContain('Пароль уже использовался');
  });

  it('shows another 422 as an alert', async () => {
    const error = new HttpErrorResponse({
      status: 422,
      error: {
        title: 'Unprocessable Entity',
        status: 422,
        detail: 'Пароль нельзя изменить.',
        code: 'BUSINESS_RULE_VIOLATION',
      },
    });
    const { element, fillAndSubmit } = await setup(vi.fn().mockReturnValue(throwError(() => error)));

    await fillAndSubmit();

    expect(element.querySelector('[role="alert"]')?.textContent).toContain('Пароль нельзя изменить.');
  });

  it.each([
    ['currentPassword', {}],
    ['newPassword', { currentPassword: 'Demo2026' }],
    ['confirmPassword', { currentPassword: 'Demo2026', newPassword: 'NewPass2026' }],
  ])('focuses %s as the first invalid field', async (expected, values) => {
    const { input, type, submit, changePassword } = await setup();
    for (const [name, value] of Object.entries(values)) {
      await type(name, value);
    }

    await submit();

    expect(document.activeElement).toBe(input(expected));
    expect(changePassword).not.toHaveBeenCalled();
  });
});
