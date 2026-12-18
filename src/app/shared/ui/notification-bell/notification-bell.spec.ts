import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ErrorHandler, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { MatMenuTrigger } from '@angular/material/menu';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';

import type { NotificationDto, UserDto } from '@core/api/models';
import { AuthService } from '@core/auth/auth.service';
import { NotificationsState } from '@core/notifications/notifications-state';
import { NotifyService } from '@shared/notify/notify.service';

import { NotificationBell } from './notification-bell';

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

const ITEM: NotificationDto = {
  id: 11,
  type: 'TICKET_RESOLVED_REQUESTER',
  title: 'Заявка решена',
  body: 'Текст',
  ticketId: 5,
  ticketNumber: 'HD-5',
  createdAt: '2026-01-01T00:00:00Z',
  readAt: null,
};

const COUNT_URL = '/api/notifications/unread-count';

describe('NotificationBell', () => {
  let visibility: DocumentVisibilityState;

  beforeEach(() => {
    vi.useFakeTimers();
    visibility = 'visible';
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
  });

  afterEach(() => {
    Reflect.deleteProperty(document, 'visibilityState');
    vi.useRealTimers();
  });

  function setup(user: UserDto = USER) {
    const currentUser = signal<UserDto | null>(user);
    const notify = { success: vi.fn(), error: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'tickets/:id', children: [] },
          { path: 'notifications', children: [] },
        ]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { currentUser } },
        { provide: NotifyService, useValue: notify },
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
        // Спрайт иконок в тесте не регистрируется.
        { provide: ErrorHandler, useValue: { handleError: () => undefined } },
      ],
    });
    const fixture = TestBed.createComponent(NotificationBell);
    const http = TestBed.inject(HttpTestingController);
    const button = () =>
      (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('button.bell')!;

    function render() {
      fixture.detectChanges();
      TestBed.tick();
    }

    function count(value: number) {
      http.expectOne(COUNT_URL).flush({ count: value });
      render();
    }

    async function openMenu(items: NotificationDto[], unread: number) {
      button().click();
      render();
      const list = http.expectOne((r) => r.url === '/api/notifications');
      count(unread);
      list.flush({ content: items, page: 0, size: 10, totalElements: items.length, totalPages: 1 });
      render();
      await vi.advanceTimersByTimeAsync(0);
      return list.request;
    }

    async function closeMenu() {
      fixture.debugElement.query(By.directive(MatMenuTrigger)).injector.get(MatMenuTrigger).closeMenu();
      await vi.advanceTimersByTimeAsync(500);
      render();
    }

    const menuItem = (text: string) =>
      Array.from(document.querySelectorAll<HTMLElement>('.hd-notifications-menu [role="menuitem"]')).find(
        (node) => node.textContent?.includes(text),
      )!;

    function setVisibility(next: DocumentVisibilityState) {
      visibility = next;
      document.dispatchEvent(new Event('visibilitychange'));
    }

    render();
    return {
      fixture,
      http,
      currentUser,
      notify,
      button,
      render,
      count,
      openMenu,
      closeMenu,
      menuItem,
      setVisibility,
    };
  }

  it('requests the count once on create and names it in the label', () => {
    const { button, count } = setup();

    count(3);

    expect(button().getAttribute('aria-label')).toBe('Уведомления, непрочитанных: 3');
  });

  it('caps the shown count at 99+', () => {
    const { button, count } = setup();

    count(120);

    expect(button().getAttribute('aria-label')).toBe('Уведомления, непрочитанных: 99+');
    expect(button().querySelector('.count')?.textContent?.trim()).toBe('99+');
  });

  it('polls every 60 seconds', () => {
    const { http, count } = setup();
    count(0);

    vi.advanceTimersByTime(59_999);
    http.expectNone(COUNT_URL);
    vi.advanceTimersByTime(1);
    count(0);
  });

  it('is quiet in a hidden tab and asks at once on return', () => {
    const { http, count, setVisibility } = setup();
    count(0);

    setVisibility('hidden');
    vi.advanceTimersByTime(120_000);
    http.expectNone(COUNT_URL);

    setVisibility('visible');
    vi.advanceTimersByTime(0);
    count(1);
  });

  it.each<[string, Partial<UserDto>]>([
    ['a pending password change', { mustChangePassword: true }],
    ['an analyst', { role: 'ANALYST' }],
  ])('does not poll for %s', (_, patch) => {
    const { http } = setup({ ...USER, ...patch });

    vi.advanceTimersByTime(120_000);

    http.expectNone(COUNT_URL);
  });

  it('clears the count and stops polling on logout', () => {
    const { http, currentUser, count, render } = setup();
    count(3);

    currentUser.set(null);
    render();
    vi.advanceTimersByTime(120_000);

    expect(TestBed.inject(NotificationsState).unread()).toBeNull();
    http.expectNone(COUNT_URL);
  });

  it('stops polling after destroy', () => {
    const { fixture, http, count } = setup();
    count(0);

    fixture.destroy();
    vi.advanceTimersByTime(120_000);

    http.expectNone(COUNT_URL);
  });

  it('loads the last 10 on open and marks a clicked unread item as read', async () => {
    const { http, openMenu, closeMenu, menuItem, count } = setup();
    count(1);

    const request = await openMenu([ITEM], 1);
    expect(request.params.get('page')).toBe('0');
    expect(request.params.get('size')).toBe('10');

    menuItem(ITEM.title).click();
    const read = http.expectOne('/api/notifications/11/read');
    expect(read.request.method).toBe('POST');
    read.flush(null);
    count(0);
    await closeMenu();
  });

  it('marks all as read from the menu', async () => {
    const { http, button, notify, openMenu, closeMenu, menuItem, count, render } = setup();
    count(1);
    await openMenu([ITEM], 1);

    menuItem('Отметить все прочитанными').click();
    const readAll = http.expectOne('/api/notifications/read-all');
    expect(readAll.request.method).toBe('POST');
    readAll.flush(null);
    render();
    await closeMenu();

    expect(button().getAttribute('aria-label')).toBe('Уведомления');
    expect(notify.success).toHaveBeenCalledWith('Уведомления отмечены прочитанными');
  });

  it('drops the count of the previous user at once and asks again', () => {
    const { http, currentUser, button, count, render } = setup();
    count(3);

    currentUser.set({ ...USER, id: 2 });
    render();

    expect(button().getAttribute('aria-label')).toBe('Уведомления');
    count(0);
    http.expectNone(COUNT_URL);
  });

  it('closes the open menu when the user changes', async () => {
    const { fixture, currentUser, count, openMenu, render } = setup();
    count(1);
    await openMenu([ITEM], 1);
    const trigger = fixture.debugElement.query(By.directive(MatMenuTrigger)).injector.get(MatMenuTrigger);

    currentUser.set({ ...USER, id: 2 });
    render();

    expect(trigger.menuOpen).toBe(false);
    count(0);
    await vi.advanceTimersByTimeAsync(500);
    render();
  });

  it('cancels an in-flight poll when all are marked as read', async () => {
    const { http, button, openMenu, closeMenu, menuItem, count, render } = setup();
    count(1);
    await openMenu([ITEM], 1);
    vi.advanceTimersByTime(60_000);
    const poll = http.expectOne(COUNT_URL);

    menuItem('Отметить все прочитанными').click();
    http.expectOne('/api/notifications/read-all').flush(null);
    render();

    expect(poll.cancelled).toBe(true);
    expect(button().getAttribute('aria-label')).toBe('Уведомления');
    count(0);
    await closeMenu();
  });

  it('clears the count on destroy', () => {
    const { fixture, count } = setup();
    count(3);

    fixture.destroy();

    expect(TestBed.inject(NotificationsState).unread()).toBeNull();
  });

  it('keeps the focus the user moved while the list was loading', async () => {
    const { http, button, closeMenu, menuItem, count, render } = setup();
    count(1);
    button().click();
    render();
    const list = http.expectOne((r) => r.url === '/api/notifications');
    count(1);
    menuItem('Все уведомления').focus();

    list.flush({ content: [ITEM], page: 0, size: 10, totalElements: 1, totalPages: 1 });
    render();
    await vi.advanceTimersByTimeAsync(0);

    expect(document.activeElement).toBe(menuItem('Все уведомления'));
    await closeMenu();
  });
});
