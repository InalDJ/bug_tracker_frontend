import { HttpRequest, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ErrorHandler, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { Router, provideRouter } from '@angular/router';
import { vi } from 'vitest';

import type { PageResponse, TicketCountersDto, TicketSummaryDto, UserRole } from '@core/api/models';
import { AuthService } from '@core/auth/auth.service';
import { NotifyService } from '@shared/notify/notify.service';

import { TicketListPage } from './ticket-list.page';

const EMPTY: PageResponse<TicketSummaryDto> = {
  content: [],
  page: 0,
  size: 20,
  totalElements: 0,
  totalPages: 0,
};

const TICKET: TicketSummaryDto = {
  id: 7,
  number: 'HD-7',
  title: 'Не работает VPN',
  status: 'NEW',
  priority: 'HIGH',
  category: null,
  requester: { id: 2, fullName: 'Иван Петров' } as TicketSummaryDto['requester'],
  assignee: null,
  group: null,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  sla: { state: 'OK', activeTarget: null, activeDueAt: null },
};

const COUNTERS: TicketCountersDto = {
  unassigned: 6,
  myActive: 2,
  awaitingRequester: 5,
  resolvedAwaitingConfirmation: 1,
  slaWarning: 3,
  slaBreached: 4,
};

const to = (url: string) => (request: HttpRequest<unknown>) => request.url === url;

async function setup(url: string, role: UserRole) {
  const notify = { info: vi.fn(() => Promise.resolve(null)) };
  TestBed.configureTestingModule({
    providers: [
      { provide: NotifyService, useValue: notify },
      provideRouter([{ path: 'tickets', children: [] }]),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: AuthService, useValue: { currentUser: signal({ id: 1, role }) } },
      { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
      // Спрайт иконок в тесте не регистрируется.
      { provide: ErrorHandler, useValue: { handleError: () => undefined } },
    ],
  });
  const router = TestBed.inject(Router);
  await router.navigateByUrl(url);
  const fixture = TestBed.createComponent(TicketListPage);
  fixture.detectChanges();
  const http = TestBed.inject(HttpTestingController);
  const element = fixture.nativeElement as HTMLElement;

  async function respond(page = EMPTY) {
    const list = http.expectOne(to('/api/tickets'));
    list.flush(page);
    http.expectOne(to('/api/tickets/counters')).flush(COUNTERS);
    http.match(to('/api/categories')).forEach((request) => request.flush([]));
    http.match(to('/api/groups')).forEach((request) => request.flush([]));
    http.match(to('/api/users')).forEach((request) => request.flush([]));
    await fixture.whenStable();
    return list.request;
  }

  const tabs = () =>
    Array.from(element.querySelectorAll('nav[aria-label="Представления"] a'), (node) =>
      node.textContent?.replace(/\s+/g, ' ').trim(),
    );

  function enter(value: string) {
    const input = element.querySelector<HTMLInputElement>('input[type="search"]')!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
  }

  return { element, fixture, router, respond, tabs, enter, notify };
}

describe('TicketListPage', () => {
  it('turns the URL into API params', async () => {
    const { respond } = await setup('/tickets?view=queue&priority=HIGH&q=abc&page=1&status=CLOSED', 'ADMIN');

    const request = await respond();

    expect(request.params.get('unassigned')).toBe('true');
    expect(request.params.getAll('status')).toEqual(['NEW']);
    expect(request.params.getAll('priority')).toEqual(['HIGH']);
    expect(request.params.get('q')).toBe('abc');
    expect(request.params.get('page')).toBe('1');
    expect(request.params.get('size')).toBe('20');
  });

  it('shows the requester views with counters', async () => {
    const { element, respond, tabs } = await setup('/tickets', 'REQUESTER');

    await respond();

    expect(element.querySelector('h1')?.textContent?.trim()).toBe('Мои заявки');
    expect(tabs()).toEqual(['Активные 3', 'Ждут подтверждения 1', 'Все']);
  });

  it('shows the executor views', async () => {
    const { respond, tabs } = await setup('/tickets', 'EXECUTOR');

    await respond();

    expect(tabs()).toEqual(['Мои 2', 'Группа 6', 'Ожидают ответа 5', 'Все доступные']);
  });

  it.each<[string, UserRole, string]>([
    ['/tickets', 'REQUESTER', 'У вас пока нет заявок'],
    ['/tickets?q=abc', 'REQUESTER', 'Ничего не найдено'],
    ['/tickets', 'OPERATOR', 'Заявок нет'],
  ])('shows the empty state for %s as %s', async (url, role, title) => {
    const { element, respond } = await setup(url, role);

    await respond();

    expect(element.querySelector('hd-empty-state h2')?.textContent?.trim()).toBe(title);
  });

  describe('auto-refresh', () => {
    let visibility: DocumentVisibilityState;

    beforeEach(() => {
      visibility = 'visible';
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
      // Только интервалы: setTimeout нужен планировщику Angular и whenStable.
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    });

    afterEach(() => {
      vi.useRealTimers();
      Reflect.deleteProperty(document, 'visibilityState');
    });

    it('reloads the list and counters every 60 s for staff, keeping the data', async () => {
      const { element, fixture, respond } = await setup('/tickets', 'OPERATOR');
      await respond();
      const http = TestBed.inject(HttpTestingController);

      vi.advanceTimersByTime(59_999);
      fixture.detectChanges();
      http.expectNone(to('/api/tickets'));

      vi.advanceTimersByTime(1);
      fixture.detectChanges();

      expect(element.querySelector('hd-skeleton')).toBeNull();
      expect(element.querySelector('hd-empty-state h2')?.textContent?.trim()).toBe('Заявок нет');
      await respond();
    });

    it('does not reload while offline', async () => {
      const { fixture, respond } = await setup('/tickets', 'OPERATOR');
      await respond();
      const http = TestBed.inject(HttpTestingController);
      Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false });
      try {
        vi.advanceTimersByTime(60_000);
        fixture.detectChanges();

        http.expectNone(to('/api/tickets'));
        http.expectNone(to('/api/tickets/counters'));
      } finally {
        Reflect.deleteProperty(navigator, 'onLine');
      }
    });

    it('moves focus to the list when a silent refresh removes the focused row', async () => {
      const { element, fixture, respond } = await setup('/tickets', 'OPERATOR');
      await respond({ ...EMPTY, content: [TICKET], totalElements: 1, totalPages: 1 });
      const link = element.querySelector<HTMLAnchorElement>('a.title-link')!;
      link.focus();
      expect(document.activeElement).toBe(link);

      vi.advanceTimersByTime(60_000);
      fixture.detectChanges();
      await respond();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(document.activeElement).toBe(element.querySelector('.results'));
    });

    it('does not reload for a requester', async () => {
      const { fixture, respond } = await setup('/tickets', 'REQUESTER');
      await respond();
      const http = TestBed.inject(HttpTestingController);

      vi.advanceTimersByTime(60_000);
      fixture.detectChanges();

      http.expectNone(to('/api/tickets'));
      http.expectNone(to('/api/tickets/counters'));
    });

    it('does not reload in a hidden tab', async () => {
      visibility = 'hidden';
      const { fixture, respond } = await setup('/tickets', 'OPERATOR');
      await respond();
      const http = TestBed.inject(HttpTestingController);

      vi.advanceTimersByTime(120_000);
      fixture.detectChanges();

      http.expectNone(to('/api/tickets'));
      http.expectNone(to('/api/tickets/counters'));
    });
  });

  describe('jump by number', () => {
    const NUMBER = '20261204-0001';
    const found = (number: string) => ({
      ...EMPTY,
      content: [{ ...TICKET, number }],
      totalElements: 1,
      totalPages: 1,
    });

    it('opens the ticket with the exact number, ignoring the view', async () => {
      const { router, respond, enter } = await setup('/tickets?view=queue', 'OPERATOR');
      await respond();
      const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);

      enter(`№ ${NUMBER}`);
      const request = TestBed.inject(HttpTestingController).expectOne(to('/api/tickets'));
      request.flush(found(NUMBER));

      expect(request.request.params.get('q')).toBe(NUMBER);
      for (const key of ['view', 'status', 'unassigned', 'mine']) {
        expect(request.request.params.has(key)).toBe(false);
      }
      expect(navigate).toHaveBeenCalledWith(['/tickets', 7]);
    });

    it('says that the ticket is not found when only another one matches', async () => {
      const { router, respond, enter, notify } = await setup('/tickets?view=all', 'ADMIN');
      await respond();
      const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);

      enter(NUMBER);
      TestBed.inject(HttpTestingController).expectOne(to('/api/tickets')).flush(found('20261204-0002'));

      expect(notify.info).toHaveBeenCalledWith(`Заявка № ${NUMBER} не найдена или недоступна`);
      expect(navigate).not.toHaveBeenCalledWith(['/tickets', expect.anything()]);
    });
  });

  it('navigates once, 300 ms after typing in the search field', async () => {
    const { element, router, respond } = await setup('/tickets?view=all', 'ADMIN');
    await respond();
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    vi.useFakeTimers();
    try {
      const input = element.querySelector<HTMLInputElement>('input[type="search"]')!;
      for (const value of ['vp', 'vpn']) {
        input.value = value;
        input.dispatchEvent(new Event('input'));
        vi.advanceTimersByTime(100);
      }
      vi.advanceTimersByTime(199);
      expect(navigate).not.toHaveBeenCalled();

      vi.advanceTimersByTime(1);
      vi.advanceTimersByTime(1000);

      expect(navigate).toHaveBeenCalledOnce();
      expect(navigate).toHaveBeenCalledWith([], {
        queryParams: { view: 'all', q: 'vpn' },
        replaceUrl: true,
      });
    } finally {
      vi.useRealTimers();
    }
  });
});
