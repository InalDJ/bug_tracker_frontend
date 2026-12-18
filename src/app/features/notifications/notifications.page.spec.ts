import { HttpRequest, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ErrorHandler, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { MatPaginator } from '@angular/material/paginator';
import { By } from '@angular/platform-browser';
import { Router, provideRouter } from '@angular/router';
import { vi } from 'vitest';

import type { NotificationDto, PageResponse } from '@core/api/models';
import { AuthService } from '@core/auth/auth.service';
import { NotificationsState } from '@core/notifications/notifications-state';
import { NotifyService } from '@shared/notify/notify.service';

import { NotificationsPage } from './notifications.page';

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

function pageOf(content: NotificationDto[], totalElements = content.length): PageResponse<NotificationDto> {
  return { content, page: 0, size: 20, totalElements, totalPages: Math.ceil(totalElements / 20) };
}

const isList = (request: HttpRequest<unknown>) => request.url === '/api/notifications';

async function setup(url = '/notifications') {
  const notify = { success: vi.fn(), error: vi.fn() };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'notifications', children: [] },
        { path: 'tickets/:id', children: [] },
      ]),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: NotifyService, useValue: notify },
      { provide: AuthService, useValue: { currentUser: signal({ id: 1 }) } },
      { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
      // Спрайт иконок в тесте не регистрируется.
      { provide: ErrorHandler, useValue: { handleError: () => undefined } },
    ],
  });
  const router = TestBed.inject(Router);
  await router.navigateByUrl(url);
  const fixture = TestBed.createComponent(NotificationsPage);
  fixture.detectChanges();
  const http = TestBed.inject(HttpTestingController);
  const element = fixture.nativeElement as HTMLElement;

  async function respond(page = pageOf([ITEM])) {
    const list = http.expectOne(isList);
    list.flush(page);
    await fixture.whenStable();
    return list.request;
  }

  async function navigated(expected: string) {
    await vi.waitFor(() => expect(router.url).toBe(expected));
    fixture.detectChanges();
  }

  const button = (text: string) =>
    Array.from(element.querySelectorAll('button')).find((node) => node.textContent?.trim() === text)!;

  return { element, fixture, router, http, notify, respond, navigated, button };
}

describe('NotificationsPage', () => {
  it('turns the URL into API params', async () => {
    const { respond } = await setup('/notifications?unread=true&page=1');

    const request = await respond();

    expect(request.params.get('unreadOnly')).toBe('true');
    expect(request.params.get('page')).toBe('1');
    expect(request.params.get('size')).toBe('20');
  });

  it('puts the filter into the URL and resets the page', async () => {
    const { element, respond, navigated } = await setup('/notifications?page=1');
    await respond();

    element.querySelector<HTMLButtonElement>('button[role="switch"]')!.click();
    await navigated('/notifications?unread=true');

    const request = await respond();
    expect(request.params.get('page')).toBe('0');
  });

  it('puts the page and size into the URL', async () => {
    const { fixture, respond, navigated } = await setup();
    await respond(pageOf([ITEM], 30));

    const paginator = fixture.debugElement.query(By.directive(MatPaginator))
      .componentInstance as MatPaginator;
    paginator.page.emit({ pageIndex: 1, pageSize: 10, length: 30 });
    await navigated('/notifications?page=1&size=10');

    const request = await respond(pageOf([ITEM], 30));
    expect(request.params.get('page')).toBe('1');
    expect(request.params.get('size')).toBe('10');
  });

  it('marks one item as read and moves focus to its title', async () => {
    const { element, fixture, http, respond } = await setup();
    await respond();
    expect(element.querySelector('.unread')?.textContent?.trim()).toBe('Непрочитано');

    element.querySelector<HTMLButtonElement>('button.mark')!.click();
    http.expectOne('/api/notifications/11/read').flush(null);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(element.querySelector('.unread')).toBeNull();
    expect(document.activeElement).toBe(element.querySelector('.title'));
  });

  it('marks an item as read when its link is opened', async () => {
    const { element, fixture, http, respond } = await setup();
    await respond();

    element.querySelector<HTMLAnchorElement>('a.title')!.click();
    const read = http.expectOne('/api/notifications/11/read');
    expect(read.request.method).toBe('POST');
    read.flush(null);
    await fixture.whenStable();
  });

  it('marks all as read and reloads the list', async () => {
    const { fixture, http, notify, respond, button } = await setup();
    await respond();

    button('Отметить все прочитанными').click();
    http.expectOne('/api/notifications/read-all').flush(null);
    fixture.detectChanges();

    await respond(pageOf([{ ...ITEM, readAt: '2026-01-02T00:00:00Z' }]));
    expect(notify.success).toHaveBeenCalledWith('Уведомления отмечены прочитанными');
  });

  it('reloads once after a read-all made outside the page', async () => {
    const { fixture, http, respond } = await setup('/notifications?unread=true');
    await respond();

    TestBed.inject(NotificationsState).markAllRead().subscribe();
    http.expectOne('/api/notifications/read-all').flush(null);
    fixture.detectChanges();

    const request = await respond(pageOf([]));
    expect(request.params.get('unreadOnly')).toBe('true');
    http.expectNone(isList);
  });

  it('goes to the last page when the requested one is beyond the end', async () => {
    const { element, http, respond, navigated } = await setup('/notifications?page=3');

    await respond({ ...pageOf([], 30), page: 3, totalPages: 2 });

    expect(element.querySelector('hd-empty-state')).toBeNull();
    await navigated('/notifications?page=1');
    http.expectOne(isList).flush(pageOf([ITEM], 30));
  });

  describe('marking one in the unread-only mode', () => {
    const rows = [11, 12, 13].map((id) => ({ ...ITEM, id, title: `Уведомление ${id}` }));

    const mark = (element: HTMLElement, index: number) =>
      element.querySelectorAll<HTMLButtonElement>('button.mark')[index]!;

    it('removes the row after the reload and focuses the next title', async () => {
      const { element, fixture, http, respond } = await setup('/notifications?unread=true');
      await respond(pageOf(rows));

      mark(element, 1).focus();
      mark(element, 1).click();
      http.expectOne('/api/notifications/12/read').flush(null);
      fixture.detectChanges();

      const request = await respond(pageOf([rows[0]!, rows[2]!]));
      await fixture.whenStable();
      expect(request.params.get('unreadOnly')).toBe('true');
      expect(element.querySelector('#hd-notification-12')).toBeNull();
      expect(document.activeElement).toBe(element.querySelector('#hd-notification-13'));
    });

    it('focuses the page heading after the only row', async () => {
      const { element, fixture, http, respond } = await setup('/notifications?unread=true');
      await respond();

      mark(element, 0).click();
      http.expectOne('/api/notifications/11/read').flush(null);
      fixture.detectChanges();
      await respond(pageOf([]));
      await fixture.whenStable();

      expect(document.activeElement).toBe(element.querySelector('h1'));
    });

    it('enables the button again and shows an error when the POST fails', async () => {
      const { element, fixture, http, notify, respond } = await setup('/notifications?unread=true');
      await respond();

      mark(element, 0).click();
      fixture.detectChanges();
      expect(mark(element, 0).getAttribute('aria-disabled')).toBe('true');
      http.expectOne('/api/notifications/11/read').flush({}, { status: 500, statusText: 'Server Error' });
      await fixture.whenStable();

      expect(mark(element, 0).getAttribute('aria-disabled')).not.toBe('true');
      expect(notify.error).toHaveBeenCalledOnce();
      http.expectNone(isList);
    });
  });

  it('restores the unread mark when the POST fails', async () => {
    const { element, fixture, http, notify, respond } = await setup();
    await respond();

    element.querySelector<HTMLButtonElement>('button.mark')!.click();
    fixture.detectChanges();
    http.expectOne('/api/notifications/11/read').flush({}, { status: 500, statusText: 'Server Error' });
    await fixture.whenStable();

    expect(element.querySelector('.unread')?.textContent?.trim()).toBe('Непрочитано');
    expect(notify.error).toHaveBeenCalledOnce();
  });

  it.each([
    ['/notifications?unread=true', 'Непрочитанных уведомлений нет'],
    ['/notifications', 'Уведомлений пока нет'],
  ])('shows the empty state for %s', async (url, title) => {
    const { element, respond } = await setup(url);

    await respond(pageOf([]));

    expect(element.querySelector('hd-empty-state h2')?.textContent?.trim()).toBe(title);
  });

  it('retries after an error', async () => {
    const { element, fixture, http, respond } = await setup();
    http.expectOne(isList).flush({}, { status: 500, statusText: 'Server Error' });
    await fixture.whenStable();

    element.querySelector<HTMLButtonElement>('hd-error-state button')!.click();
    fixture.detectChanges();

    await respond();
    expect(element.querySelector('.title')?.textContent?.trim()).toBe(ITEM.title);
  });

  it('sends no requests after destroy', async () => {
    const { fixture, router, http, respond } = await setup();
    await respond();

    fixture.destroy();
    await router.navigateByUrl('/notifications?page=2');
    TestBed.tick();

    http.expectNone(isList);
  });
});
