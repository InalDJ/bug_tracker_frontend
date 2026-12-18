import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ErrorHandler } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { vi } from 'vitest';

import type { TicketDto } from '@core/api/models';
import { NotifyService } from '@shared/notify/notify.service';

import { PendingUploadsService } from '../shared/pending-uploads.service';
import { CommentComposer } from './comment-composer';

function ticket(canCommentInternal: boolean): TicketDto {
  return {
    id: 5,
    status: 'IN_PROGRESS',
    permissions: { canComment: true, canCommentInternal, canAttach: true },
  } as TicketDto;
}

function setup(canCommentInternal = true) {
  sessionStorage.removeItem('hd.pendingUploads');
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      {
        provide: NotifyService,
        useValue: { success: vi.fn(() => Promise.resolve(null)), error: vi.fn(() => Promise.resolve(null)) },
      },
      { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
      // Спрайт иконок в тесте не регистрируется.
      { provide: ErrorHandler, useValue: { handleError: () => undefined } },
    ],
  });
  const fixture = TestBed.createComponent(CommentComposer);
  fixture.componentRef.setInput('ticket', ticket(canCommentInternal));
  fixture.componentRef.setInput('meIsRequester', false);
  fixture.detectChanges();
  const posted = vi.fn();
  fixture.componentInstance.posted.subscribe(posted);
  const element = fixture.nativeElement as HTMLElement;
  const textarea = () => element.querySelector('textarea')!;

  function type(value: string) {
    textarea().value = value;
    textarea().dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  function pressCtrlEnter() {
    textarea().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true }));
    fixture.detectChanges();
  }

  function attach(file: File) {
    const input = element.querySelector<HTMLInputElement>('input[type="file"]')!;
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new Event('change'));
    fixture.detectChanges();
  }

  function click(label: string) {
    Array.from(element.querySelectorAll('button'))
      .find((button) => button.textContent?.trim() === label)!
      .click();
    fixture.detectChanges();
  }

  const http = TestBed.inject(HttpTestingController);
  return { element, fixture, http, posted, textarea, type, pressCtrlEnter, attach, click };
}

describe('CommentComposer', () => {
  it('hides the internal toggle without the permission', () => {
    const { element } = setup(false);

    expect(element.querySelector('mat-slide-toggle')).toBeNull();
  });

  it('links the internal note to the field', () => {
    const { element, fixture, textarea } = setup();

    element.querySelector<HTMLButtonElement>('mat-slide-toggle button')!.click();
    fixture.detectChanges();
    fixture.detectChanges();

    const ids = textarea().getAttribute('aria-describedby')?.split(' ') ?? [];
    const described = ids.map((id) => element.querySelector(`#${id}`)?.textContent?.trim());
    expect(described).toContain('Комментарий увидят только сотрудники.');
  });

  it('sends with Ctrl+Enter and clears the draft', () => {
    const { fixture, http, posted, textarea, type, pressCtrlEnter } = setup();
    type('Проверил кабель');
    expect(fixture.componentInstance.hasDraft()).toBe(true);

    pressCtrlEnter();
    const request = http.expectOne('/api/tickets/5/comments');
    expect(request.request.body).toEqual({ body: 'Проверил кабель', internal: false });
    request.flush({ id: 9 });
    fixture.detectChanges();

    expect(textarea().value).toBe('');
    expect(fixture.componentInstance.hasDraft()).toBe(false);
    expect(posted).toHaveBeenCalledTimes(1);
  });

  it('uploads files with the comment id and retries after a failure', () => {
    const { element, fixture, http, posted, type, pressCtrlEnter, attach, click } = setup();
    type('Журнал приложил');
    attach(new File(['x'], 'journal.txt'));

    pressCtrlEnter();
    http.expectOne('/api/tickets/5/comments').flush({ id: 9 });
    const upload = http.expectOne('/api/tickets/5/attachments');
    expect((upload.request.body as FormData).get('commentId')).toBe('9');
    upload.flush(null, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    expect(element.textContent).toContain('Файлы не загружены');
    expect(TestBed.inject(PendingUploadsService).forTicket(5)[0]?.commentId).toBe(9);

    click('Повторить');
    const retry = http.expectOne('/api/tickets/5/attachments');
    expect((retry.request.body as FormData).get('commentId')).toBe('9');
    retry.flush([]);
    fixture.detectChanges();

    expect(element.textContent).not.toContain('Файлы не загружены');
    expect(TestBed.inject(PendingUploadsService).forTicket(5)).toEqual([]);
    expect(posted).toHaveBeenCalledTimes(2);
  });

  it('reports a repeated upload failure', () => {
    const { element, fixture, http, type, pressCtrlEnter, attach, click } = setup();
    type('Журнал приложил');
    attach(new File(['x'], 'journal.txt'));
    pressCtrlEnter();
    http.expectOne('/api/tickets/5/comments').flush({ id: 9 });
    http.expectOne('/api/tickets/5/attachments').flush(null, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    click('Повторить');
    http.expectOne('/api/tickets/5/attachments').flush(null, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    expect(TestBed.inject(NotifyService).error).toHaveBeenLastCalledWith(
      expect.stringMatching(/^Файлы не загружены\. /),
    );
    expect(element.textContent).toContain('Файлы не загружены');
  });

  const REJECTED = {
    title: 'Ошибка',
    status: 415,
    detail: 'Тип файла не поддерживается.',
    code: 'INTERNAL_ERROR',
  };

  it('shows the server reason and offers no retry for a rejected file', () => {
    const { element, fixture, http, posted, type, pressCtrlEnter, attach } = setup();
    type('Журнал приложил');
    attach(new File(['x'], 'journal.txt'));
    pressCtrlEnter();
    http.expectOne('/api/tickets/5/comments').flush({ id: 9 });
    http
      .expectOne('/api/tickets/5/attachments')
      .flush(REJECTED, { status: 415, statusText: 'Unsupported Media Type' });
    fixture.detectChanges();

    const notify = TestBed.inject(NotifyService);
    expect(notify.error).toHaveBeenCalledWith(
      'Комментарий добавлен, но файлы не загружены. Тип файла не поддерживается.',
    );
    expect(notify.success).not.toHaveBeenCalled();
    expect(element.textContent).not.toContain('Повторить');
    expect(TestBed.inject(PendingUploadsService).forTicket(5)).toEqual([]);
    expect(posted).toHaveBeenCalledTimes(1);
  });

  it('drops the retry when the server rejects the repeated upload', () => {
    const { element, fixture, http, type, pressCtrlEnter, attach, click } = setup();
    type('Журнал приложил');
    attach(new File(['x'], 'journal.txt'));
    pressCtrlEnter();
    http.expectOne('/api/tickets/5/comments').flush({ id: 9 });
    http.expectOne('/api/tickets/5/attachments').flush(null, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    click('Повторить');
    http
      .expectOne('/api/tickets/5/attachments')
      .flush(REJECTED, { status: 415, statusText: 'Unsupported Media Type' });
    fixture.detectChanges();

    expect(TestBed.inject(NotifyService).error).toHaveBeenLastCalledWith(
      'Файлы не загружены. Тип файла не поддерживается.',
    );
    expect(element.textContent).not.toContain('Повторить');
    expect(TestBed.inject(PendingUploadsService).forTicket(5)).toEqual([]);
  });

  it('only cancels the upload when destroyed during it', () => {
    const { fixture, http, posted, type, pressCtrlEnter, attach } = setup();
    type('Журнал приложил');
    attach(new File(['x'], 'journal.txt'));
    pressCtrlEnter();
    http.expectOne('/api/tickets/5/comments').flush({ id: 9 });
    const upload = http.expectOne('/api/tickets/5/attachments');

    fixture.destroy();

    expect(upload.cancelled).toBe(true);
    expect(posted).not.toHaveBeenCalled();
    expect(TestBed.inject(NotifyService).success).not.toHaveBeenCalled();
    expect(TestBed.inject(PendingUploadsService).forTicket(5)).toEqual([]);
  });
});
