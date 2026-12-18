import { ErrorHandler, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';

import type { UserDto } from '@core/api/models';
import { AuthService } from '@core/auth/auth.service';
import { ThemeService } from '@core/theme/theme.service';
import { NotifyService } from '@shared/notify/notify.service';

import { ProfilePage } from './profile.page';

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

async function setup(user: UserDto = USER) {
  const theme = { mode: signal('system'), setMode: vi.fn() };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: AuthService, useValue: { currentUser: signal(user), changePassword: vi.fn() } },
      { provide: ThemeService, useValue: theme },
      { provide: NotifyService, useValue: { success: vi.fn() } },
      { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
      // Спрайт иконок в тесте не регистрируется.
      { provide: ErrorHandler, useValue: { handleError: () => undefined } },
    ],
  });
  const fixture = TestBed.createComponent(ProfilePage);
  await fixture.whenStable();
  const element = fixture.nativeElement as HTMLElement;
  const values = () => Array.from(element.querySelectorAll('dd'), (node) => node.textContent?.trim());

  return { element, values, theme };
}

describe('ProfilePage', () => {
  it('shows the account with the role label and no groups', async () => {
    const { values } = await setup();

    expect(values()).toEqual(['Иван Петров', 'user', 'user@example.com', 'Заявитель', 'Нет']);
  });

  it('joins the group names', async () => {
    const groups = [
      { id: 1, name: 'Сети' },
      { id: 2, name: 'Печать' },
    ] as UserDto['groups'];

    const { values } = await setup({ ...USER, groups });

    expect(values().at(-1)).toBe('Сети, Печать');
  });

  it('switches the theme', async () => {
    const { element, theme } = await setup();

    Array.from(element.querySelectorAll<HTMLButtonElement>('mat-button-toggle button'))
      .find((node) => node.textContent?.trim() === 'Темная')!
      .click();

    expect(theme.setMode).toHaveBeenCalledWith('dark');
  });
});
