import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef, ErrorHandler, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { MatDialog } from '@angular/material/dialog';
import { Title } from '@angular/platform-browser';
import { Router, provideRouter } from '@angular/router';
import { Subject, of } from 'rxjs';
import { afterEach, vi } from 'vitest';

import type { CommentDto, StatusHistoryDto, TicketDto, UserShortDto } from '@core/api/models';
import { AuthService } from '@core/auth/auth.service';
import { NotifyService } from '@shared/notify/notify.service';

import { PendingUploadsService } from '../shared/pending-uploads.service';
import { TicketDetailPage } from './ticket-detail.page';

const REQUESTER: UserShortDto = { id: 7, fullName: 'Иван Петров', role: 'REQUESTER' };
const AT = '2026-06-17T15:30:00Z';

const TICKET: TicketDto = {
  id: 5,
  number: '20260617-0001',
  title: 'Не печатает плоттер',
  description: 'Полосы на листе',
  status: 'IN_PROGRESS',
  priority: 'HIGH',
  impact: null,
  urgency: null,
  category: null,
  requester: REQUESTER,
  assignee: null,
  group: null,
  resolution: null,
  createdAt: AT,
  updatedAt: AT,
  resolvedAt: null,
  closedAt: null,
  autoCloseAt: null,
  sla: {
    state: 'OK',
    activeTarget: 'RESPONSE',
    activeDueAt: '2099-01-01T10:00:00Z',
    responseDueAt: '2099-01-01T10:00:00Z',
    resolutionDueAt: '2099-01-02T10:00:00Z',
    firstResponseAt: null,
    responseBreachedAt: null,
    resolutionBreachedAt: null,
  },
  rating: null,
  allowedTransitions: [],
  permissions: {
    canComment: true,
    canCommentInternal: false,
    canAssign: false,
    canClassify: false,
    canRate: false,
    canAttach: true,
    canEscalate: false,
  },
  version: 0,
};

const COMMENT: CommentDto = {
  id: 10,
  ticketId: 5,
  author: REQUESTER,
  body: 'Беру в работу',
  internal: false,
  createdAt: AT,
  attachments: [],
};

const HISTORY: StatusHistoryDto = {
  id: 1,
  fromStatus: 'NEW',
  toStatus: 'IN_PROGRESS',
  changedBy: null,
  changedAt: AT,
  comment: 'Беру в работу',
  commentId: 10,
};

const OPERATOR: UserShortDto = { id: 2, fullName: 'Ольга Кузнецова', role: 'OPERATOR' };
const EXECUTOR: UserShortDto = { id: 3, fullName: 'Дмитрий Волков', role: 'EXECUTOR' };

const NEW_TICKET: TicketDto = { ...TICKET, status: 'NEW', allowedTransitions: ['IN_PROGRESS', 'CANCELLED'] };

function setup({ me = REQUESTER, ticket = TICKET }: { me?: UserShortDto; ticket?: TicketDto } = {}) {
  sessionStorage.removeItem('hd.pendingUploads');
  const dialog = { open: vi.fn() };
  const notify = { success: vi.fn(), info: vi.fn(), error: vi.fn() };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: AuthService, useValue: { currentUser: signal(me) } },
      { provide: NotifyService, useValue: notify },
      { provide: MatDialog, useValue: dialog },
      { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
      // Спрайт иконок в тесте не регистрируется.
      { provide: ErrorHandler, useValue: { handleError: () => undefined } },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(TicketDetailPage);
  fixture.componentRef.setInput('id', '5');
  fixture.detectChanges();
  const http = TestBed.inject(HttpTestingController);
  const element = fixture.nativeElement as HTMLElement;

  function respond(next: TicketDto = ticket) {
    const url = `/api/tickets/${next.id}`;
    http.expectOne(url).flush(next);
    http.expectOne(`${url}/comments`).flush([COMMENT]);
    http.expectOne(`${url}/history`).flush([HISTORY]);
    http.expectOne(`${url}/events`).flush([]);
    http.expectOne(`${url}/attachments`).flush([]);
    fixture.detectChanges();
  }

  function changeId(id: string) {
    fixture.componentRef.setInput('id', id);
    fixture.detectChanges();
  }

  /** Отрисовка вместе с колбэками afterNextRender. */
  function render() {
    fixture.detectChanges();
    TestBed.inject(ApplicationRef).tick();
  }

  function failTicket(status: number) {
    http.expectOne('/api/tickets/5').flush(null, { status, statusText: 'Error' });
    fixture.detectChanges();
  }

  const button = (label: string) =>
    Array.from(element.querySelectorAll('button')).find((item) => item.textContent?.trim() === label);

  function click(label: string) {
    button(label)!.click();
    fixture.detectChanges();
  }

  /** Один тик опроса: возвращает ожидающие запросы заявки и комментариев. */
  function tick() {
    vi.advanceTimersByTime(30_000);
    return {
      ticket: http.expectOne('/api/tickets/5'),
      comments: http.expectOne('/api/tickets/5/comments'),
    };
  }

  return {
    element,
    fixture,
    http,
    navigate,
    dialog,
    notify,
    respond,
    changeId,
    render,
    failTicket,
    button,
    click,
    tick,
  };
}

let visibility: DocumentVisibilityState = 'visible';

function usePolling() {
  visibility = 'visible';
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
  vi.useFakeTimers();
}

function startRetry({ element, fixture, http, respond }: ReturnType<typeof setup>) {
  TestBed.inject(PendingUploadsService).set(5, [new File(['x'], 'report.txt')]);
  respond();
  Array.from(element.querySelectorAll('button'))
    .find((button) => button.textContent?.trim() === 'Повторить')!
    .click();
  fixture.detectChanges();
  return http.expectOne('/api/tickets/5/attachments');
}

describe('TicketDetailPage', () => {
  afterEach(() => {
    vi.useRealTimers();
    Reflect.deleteProperty(document, 'visibilityState');
  });

  it('accepts a new ticket and reloads silently', () => {
    const { element, http, button, click, respond, notify } = setup({ me: OPERATOR, ticket: NEW_TICKET });
    respond();
    expect(button('Принять в работу')!.classList).toContain('mat-mdc-unelevated-button');

    click('Принять в работу');
    const patch = http.expectOne('/api/tickets/5/status');
    expect(patch.request.method).toBe('PATCH');
    expect(patch.request.body).toEqual({ status: 'IN_PROGRESS', version: 0 });
    patch.flush({ ...TICKET, version: 1 });

    expect(notify.success).toHaveBeenCalledWith('Заявка принята в работу');
    respond({ ...TICKET, version: 1 });
    expect(element.querySelector('hd-skeleton')).toBeNull();
  });

  it('shows the conflict banner on 409 and clears it after a reload', () => {
    const { element, fixture, http, button, click, respond } = setup({ me: OPERATOR, ticket: NEW_TICKET });
    respond();

    click('Принять в работу');
    http.expectOne('/api/tickets/5/status').flush(null, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();

    expect(element.textContent).toContain('Заявка изменена другим пользователем');
    expect(button('Принять в работу')!.disabled).toBe(true);

    click('Обновить');
    respond();

    expect(element.textContent).not.toContain('Заявка изменена другим пользователем');
    expect(button('Принять в работу')!.disabled).toBe(false);
  });

  it('polls the ticket and comments and reloads the rest only after a change', () => {
    usePolling();
    const { http, respond, tick } = setup();
    respond();

    const same = tick();
    same.ticket.flush(TICKET);
    same.comments.flush([COMMENT]);
    http.expectNone('/api/tickets/5/history');

    const changed = tick();
    changed.ticket.flush({ ...TICKET, version: 1 });
    changed.comments.flush([COMMENT]);
    http.expectOne('/api/tickets/5/history').flush([HISTORY]);
    http.expectOne('/api/tickets/5/events').flush([]);
    http.expectOne('/api/tickets/5/attachments').flush([]);
    http.verify();
  });

  it('reloads the rest when a comment loses an attachment', () => {
    usePolling();
    const { http, tick } = setup();
    const file = { id: 20 } as CommentDto['attachments'][number];
    http.expectOne('/api/tickets/5').flush(TICKET);
    http.expectOne('/api/tickets/5/comments').flush([{ ...COMMENT, attachments: [file] }]);
    http.expectOne('/api/tickets/5/history').flush([HISTORY]);
    http.expectOne('/api/tickets/5/events').flush([]);
    http.expectOne('/api/tickets/5/attachments').flush([]);

    const changed = tick();
    changed.ticket.flush(TICKET);
    changed.comments.flush([COMMENT]);

    http.expectOne('/api/tickets/5/history').flush([HISTORY]);
    http.expectOne('/api/tickets/5/events').flush([]);
    http.expectOne('/api/tickets/5/attachments').flush([]);
    http.verify();
  });

  it('cancels a running action when the ticket changes', () => {
    const { element, http, button, click, respond, changeId, notify } = setup({
      me: OPERATOR,
      ticket: NEW_TICKET,
    });
    respond();
    click('Принять в работу');
    const patch = http.expectOne('/api/tickets/5/status');

    changeId('7');
    respond({ ...NEW_TICKET, id: 7, title: 'Другая заявка' });

    expect(patch.cancelled).toBe(true);
    expect(notify.success).not.toHaveBeenCalled();
    expect(element.querySelector('h1')?.textContent?.trim()).toBe('Другая заявка');
    expect(button('Принять в работу')!.disabled).toBe(false);
  });

  it('drops a dialog result that belongs to the previous ticket', () => {
    const { element, fixture, http, dialog, click, respond, changeId, notify } = setup({
      me: OPERATOR,
      ticket: NEW_TICKET,
    });
    const closed = new Subject<unknown>();
    dialog.open.mockReturnValue({ afterClosed: () => closed });
    respond();
    click('Решить сразу');

    changeId('7');
    respond({ ...NEW_TICKET, id: 7, title: 'Другая заявка' });
    closed.next({ kind: 'done', ticket: NEW_TICKET });
    fixture.detectChanges();

    expect(element.querySelector('h1')?.textContent?.trim()).toBe('Другая заявка');
    expect(notify.success).not.toHaveBeenCalled();
    http.expectNone('/api/tickets/7');
  });

  it('moves the focus to the next action when the pressed button disappears', () => {
    const { http, button, click, respond, render } = setup({ me: OPERATOR, ticket: NEW_TICKET });
    respond();

    click('Принять в работу');
    http
      .expectOne('/api/tickets/5/status')
      .flush({ ...TICKET, allowedTransitions: ['RESOLVED'], version: 1 });
    render();

    expect(document.activeElement).toBe(button('Отметить решенной'));
  });

  it('moves the focus to the chips when no action is left', () => {
    const { element, http, click, respond, render } = setup({ me: OPERATOR, ticket: NEW_TICKET });
    respond();

    click('Принять в работу');
    http.expectOne('/api/tickets/5/status').flush({ ...TICKET, version: 1 });
    render();

    expect(document.activeElement).toBe(element.querySelector('.chips'));
  });

  it('moves the focus to the refresh button after a conflict', () => {
    const { http, button, click, respond, render } = setup({ me: OPERATOR, ticket: NEW_TICKET });
    respond();

    click('Принять в работу');
    http.expectOne('/api/tickets/5/status').flush(null, { status: 409, statusText: 'Conflict' });
    render();

    expect(document.activeElement).toBe(button('Обновить'));
  });

  it('does not ask a staff author for an answer', () => {
    const { element, respond } = setup({
      me: OPERATOR,
      ticket: { ...TICKET, status: 'AWAITING_REQUESTER', requester: OPERATOR },
    });

    respond();

    expect(element.querySelector('hd-comment-composer')).not.toBeNull();
    expect(element.textContent).not.toContain('Исполнитель ждет вашего ответа');
  });

  it('does not poll while the document is hidden', () => {
    usePolling();
    const { http, respond } = setup();
    respond();

    visibility = 'hidden';
    document.dispatchEvent(new Event('visibilitychange'));
    vi.advanceTimersByTime(60_000);

    http.expectNone('/api/tickets/5');
  });

  it('leaves for the list when access is lost after a hand-off', () => {
    usePolling();
    const ticket = { ...TICKET, permissions: { ...TICKET.permissions, canAssign: true } };
    const { http, navigate, dialog, notify, click, respond, tick } = setup({ me: EXECUTOR, ticket });
    respond();
    dialog.open.mockReturnValue({ afterClosed: () => of({ kind: 'done', ticket }) });

    click('Назначение');
    // Тихая перезагрузка после назначения не удалась: отметка о передаче остается.
    http.expectOne('/api/tickets/5').flush(null, { status: 500, statusText: 'Error' });
    http.match(() => true);
    tick().ticket.flush(null, { status: 403, statusText: 'Forbidden' });

    expect(navigate).toHaveBeenCalledWith(['/tickets']);
    expect(notify.info).toHaveBeenCalledWith('Заявка передана, доступ к ней закрыт');
  });

  it('shows the resolution of a resolved ticket', () => {
    const { element, respond } = setup({
      ticket: { ...TICKET, status: 'RESOLVED', resolution: 'Заменили картридж' },
    });

    respond();

    expect(element.textContent).toContain('Заменили картридж');
  });

  it('has no classification button for a requester', () => {
    const { button, respond } = setup();

    respond();

    expect(button('Классификация')).toBeUndefined();
  });

  it('shows the details and the feed and sets the title', () => {
    const { element, respond } = setup();

    respond();

    expect(element.querySelector('h1')?.textContent?.trim()).toBe('Не печатает плоттер');
    const aside = element.querySelector('aside[aria-label="Свойства заявки"]');
    expect(aside?.textContent).toContain('Без категории');
    expect(aside?.textContent).toContain('Не назначен');
    expect(element.querySelector('hd-ticket-feed')?.textContent).toContain('Заявка создана');
    expect(TestBed.inject(Title).getTitle()).toBe('№ 20260617-0001 Не печатает плоттер - Helpdesk');
  });

  it('does not duplicate a status comment', () => {
    const { element, respond } = setup();

    respond();

    expect(element.textContent?.split('Беру в работу')).toHaveLength(2);
  });

  it('has no internal toggle without the permission', () => {
    const { element, respond } = setup();

    respond();

    expect(element.querySelector('hd-comment-composer')).not.toBeNull();
    expect(element.querySelector('mat-slide-toggle')).toBeNull();
  });

  it('shows the not found state', () => {
    const { element, failTicket } = setup();

    failTicket(404);

    expect(element.querySelector('h1')?.textContent?.trim()).toBe('Заявка не найдена');
  });

  it('redirects to /forbidden', () => {
    const { navigate, failTicket } = setup();

    failTicket(403);

    expect(navigate).toHaveBeenCalledWith(['/forbidden'], { replaceUrl: true });
  });

  it('leaves the password change redirect to the interceptor', () => {
    const { fixture, http, navigate } = setup();

    http
      .expectOne('/api/tickets/5')
      .flush(
        { title: 'Ошибка', status: 403, detail: 'Смените пароль.', code: 'PASSWORD_CHANGE_REQUIRED' },
        { status: 403, statusText: 'Forbidden' },
      );
    fixture.detectChanges();

    expect(navigate).not.toHaveBeenCalled();
  });

  it.each([
    [415, 0],
    [500, 1],
  ])('shows the reason of a failed retry with status %i', (status, queued) => {
    const page = setup();

    startRetry(page).flush(
      { title: 'Ошибка', status, detail: 'Причина отказа.', code: 'INTERNAL_ERROR' },
      { status, statusText: 'Error' },
    );
    page.fixture.detectChanges();

    expect(page.notify.error).toHaveBeenCalledWith('Файлы не загружены. Причина отказа.');
    expect(TestBed.inject(PendingUploadsService).forTicket(5)).toHaveLength(queued);
    expect(page.button('Повторить') !== undefined).toBe(queued === 1);
  });

  it('keeps the pending upload when destroyed during a retry', () => {
    const page = setup();
    const upload = startRetry(page);
    const clear = vi.spyOn(TestBed.inject(PendingUploadsService), 'clear');

    page.fixture.destroy();

    expect(upload.cancelled).toBe(true);
    expect(clear).not.toHaveBeenCalled();
  });

  it('cancels the retry when the ticket changes', () => {
    const page = setup();
    const upload = startRetry(page);
    const clear = vi.spyOn(TestBed.inject(PendingUploadsService), 'clear');

    page.fixture.componentRef.setInput('id', '6');
    page.fixture.detectChanges();

    expect(upload.cancelled).toBe(true);
    expect(clear).not.toHaveBeenCalled();
  });
});
