import { ErrorHandler, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { By } from '@angular/platform-browser';
import { Router, provideRouter } from '@angular/router';
import { vi } from 'vitest';

import type { UserDto } from '@core/api/models';
import { START_URL } from '@core/auth/access';
import { AuthService } from '@core/auth/auth.service';
import { NotifyService } from '@shared/notify/notify.service';

import { ChangePasswordForm } from './change-password-form';
import { ChangePasswordPage } from './change-password.page';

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

async function setup(mustChangePassword = false) {
  const auth = {
    currentUser: signal({ ...USER, mustChangePassword }),
    changePassword: vi.fn(),
    logout: vi.fn(),
  };
  const notify = { success: vi.fn() };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: AuthService, useValue: auth },
      { provide: NotifyService, useValue: notify },
      { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
      // Спрайт иконок в тесте не регистрируется.
      { provide: ErrorHandler, useValue: { handleError: () => undefined } },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  const fixture = TestBed.createComponent(ChangePasswordPage);
  await fixture.whenStable();
  const element = fixture.nativeElement as HTMLElement;
  const button = (label: string) =>
    Array.from(element.querySelectorAll('button')).find((node) => node.textContent?.trim() === label);

  return { fixture, element, button, auth, notify, navigate };
}

describe('ChangePasswordPage', () => {
  it('explains the forced change and offers logout', async () => {
    const { element, button, auth } = await setup(true);

    expect(element.textContent).toContain('Для продолжения работы задайте новый пароль.');
    expect(element.textContent).toContain('Учетная запись: user');
    expect(button('Отмена')).toBeUndefined();
    button('Выйти')!.click();
    expect(auth.logout).toHaveBeenCalled();
  });

  it('offers a way back when the change is voluntary', async () => {
    const { element, button, navigate } = await setup();

    expect(element.textContent).not.toContain('Для продолжения работы задайте новый пароль.');
    expect(button('Выйти')).toBeUndefined();
    button('Отмена')!.click();
    expect(navigate).toHaveBeenCalledWith(START_URL[USER.role]);
  });

  it('reports the change and goes to the start page', async () => {
    const { fixture, notify, navigate } = await setup(true);
    const form = fixture.debugElement.query(By.directive(ChangePasswordForm))
      .componentInstance as ChangePasswordForm;

    form.changed.emit(USER);

    expect(notify.success).toHaveBeenCalledWith('Пароль изменен');
    expect(navigate).toHaveBeenCalledWith(START_URL[USER.role], { replaceUrl: true });
  });
});
