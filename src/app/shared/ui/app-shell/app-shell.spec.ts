import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ErrorHandler, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { Router, provideRouter } from '@angular/router';
import { vi } from 'vitest';

import type { UserDto } from '@core/api/models';
import { AuthService } from '@core/auth/auth.service';

import { AppShell } from './app-shell';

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
  const logout = vi.fn();
  localStorage.removeItem('hd.shortcuts.off.1');
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: AuthService, useValue: { currentUser: signal(user), logout } },
      { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
      // Спрайт иконок в тесте не регистрируется.
      { provide: ErrorHandler, useValue: { handleError: () => undefined } },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  const fixture = TestBed.createComponent(AppShell);
  fixture.detectChanges();
  // Незавершенный запрос счетчика не дал бы приложению стать стабильным.
  TestBed.inject(HttpTestingController)
    .match('/api/notifications/unread-count')
    .forEach((request) => request.flush({ count: 0 }));
  await fixture.whenStable();
  return { fixture, element: fixture.nativeElement as HTMLElement, logout, navigate };
}

const pressC = () =>
  document.body.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyC', key: 'c', bubbles: true }));

describe('AppShell', () => {
  it('announces the offline banner through a persistent live region', async () => {
    const { fixture, element } = await setup();
    const region = element.querySelector('main [aria-live="polite"]');
    expect(region).not.toBeNull();
    expect(region?.textContent?.trim()).toBe('');

    window.dispatchEvent(new Event('offline'));
    await fixture.whenStable();

    expect(element.querySelector('main [aria-live="polite"]')).toBe(region);
    expect(region?.textContent).toContain('Нет связи с сетью');
  });

  it('shows only the menu items of the role', async () => {
    const { element } = await setup();

    const labels = Array.from(element.querySelectorAll('nav a'), (link) => link.textContent?.trim());

    expect(labels).toEqual(['Мои заявки', 'Новая заявка', 'Уведомления']);
  });

  it('logs out from the user menu', async () => {
    const { fixture, element, logout } = await setup();

    element.querySelector<HTMLButtonElement>('button.who')!.click();
    await fixture.whenStable();
    const item = Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]')).find((node) =>
      node.textContent?.includes('Выйти'),
    );
    item!.click();

    expect(logout).toHaveBeenCalledOnce();
  });

  it('removes the ticket drafts on logout', async () => {
    const { fixture, element } = await setup();
    localStorage.setItem('hd.ticketDraft.1', '{}');

    element.querySelector<HTMLButtonElement>('button.who')!.click();
    await fixture.whenStable();
    Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]'))
      .find((node) => node.textContent?.includes('Выйти'))!
      .click();
    await fixture.whenStable();

    expect(localStorage.getItem('hd.ticketDraft.1')).toBeNull();
  });

  it('opens the new ticket form on C', async () => {
    const { navigate } = await setup();

    pressC();

    expect(navigate).toHaveBeenCalledWith('/tickets/new');
  });

  it('has no shortcuts for an analyst', async () => {
    const { navigate } = await setup({ ...USER, role: 'ANALYST' });

    pressC();

    expect(navigate).not.toHaveBeenCalled();
  });

  it('turns the shortcuts off from the user menu', async () => {
    const { fixture, element, navigate } = await setup();

    element.querySelector<HTMLButtonElement>('button.who')!.click();
    await fixture.whenStable();
    document.querySelector<HTMLElement>('[role="menuitemcheckbox"]')!.click();
    await fixture.whenStable();
    pressC();

    expect(localStorage.getItem('hd.shortcuts.off.1')).toBe('1');
    expect(navigate).not.toHaveBeenCalled();
  });

  it('shows the notification bell to a requester', async () => {
    const { element } = await setup();

    expect(element.querySelector('hd-notification-bell')).not.toBeNull();
  });

  it('has no notification bell for an analyst', async () => {
    const { element } = await setup({ ...USER, role: 'ANALYST' });

    expect(element.querySelector('hd-notification-bell')).toBeNull();
  });

  it('uses the comfortable density for a requester', async () => {
    await setup();

    expect(document.documentElement.classList.contains('hd-comfortable')).toBe(true);
  });
});
