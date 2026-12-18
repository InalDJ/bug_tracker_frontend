import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ErrorHandler, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { Router, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';

import { AuthService } from '@core/auth/auth.service';
import {
  TicketDraft,
  clearTicketDrafts,
  readTicketDraft,
  writeTicketDraft,
} from '@core/drafts/ticket-draft-storage';
import { NotifyService } from '@shared/notify/notify.service';
import { ConfirmService } from '@shared/ui/confirm-dialog/confirm.service';

import { PendingUploadsService } from '../shared/pending-uploads.service';
import { TicketCreatePage } from './ticket-create.page';

const CREATED = { id: 7, number: '20261204-0001', sla: { responseDueAt: '2026-12-05T10:00:00Z' } };

interface SetupOptions {
  user?: boolean;
  draft?: Partial<TicketDraft>;
}

async function setup(options: SetupOptions = {}) {
  sessionStorage.removeItem('hd.pendingUploads');
  clearTicketDrafts();
  if (options.draft) {
    writeTicketDraft(1, {
      title: 'Сломан сканер',
      description: 'Не включается',
      categoryId: null,
      priority: null,
      savedAt: new Date().toISOString(),
      ...options.draft,
    });
  }
  const notify = { success: vi.fn(() => Promise.resolve(null)), error: vi.fn(() => Promise.resolve(null)) };
  const confirm = { confirm: vi.fn(() => of(true)) };
  const auth = { currentUser: signal({ id: 1, role: 'REQUESTER' }) };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: NotifyService, useValue: notify },
      { provide: ConfirmService, useValue: confirm },
      ...(options.user ? [{ provide: AuthService, useValue: auth }] : []),
      { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
      // Спрайт иконок в тесте не регистрируется.
      { provide: ErrorHandler, useValue: { handleError: () => undefined } },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(TicketCreatePage);
  const http = TestBed.inject(HttpTestingController);
  fixture.detectChanges();
  http.expectOne('/api/categories').flush([]);
  await fixture.whenStable();
  const element = fixture.nativeElement as HTMLElement;

  async function type(selector: string, value: string) {
    const field = element.querySelector<HTMLInputElement>(selector)!;
    field.value = value;
    field.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  }

  async function fill() {
    await type('input[formControlName="title"]', '  Не печатает плоттер  ');
    await type('textarea', 'Полосы на листе');
  }

  async function click(label: string) {
    Array.from(element.querySelectorAll('button'))
      .find((button) => button.textContent?.trim() === label)!
      .click();
    await fixture.whenStable();
  }

  async function attach(file: File) {
    const input = element.querySelector<HTMLInputElement>('input[type="file"]')!;
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new Event('change'));
    await fixture.whenStable();
  }

  const heading = () => element.querySelector('h2')?.textContent?.trim();

  return { element, fixture, http, navigate, notify, type, fill, click, attach, heading };
}

describe('TicketCreatePage', () => {
  it('sends only title and description from step 1 and opens the ticket', async () => {
    const { http, navigate, notify, fill, click } = await setup();
    await fill();

    await click('Отправить');
    const request = http.expectOne('/api/tickets');
    expect(request.request.body).toEqual({
      title: 'Не печатает плоттер',
      description: 'Полосы на листе',
    });
    request.flush(CREATED);

    expect(notify.success).toHaveBeenCalledWith(expect.stringContaining('Заявка № 20261204-0001'));
    expect(navigate).toHaveBeenCalledWith(['/tickets', 7]);
  });

  it('does not go to step 2 while step 1 is invalid', async () => {
    const { element, http, click, heading } = await setup();

    await click('Далее: уточнить');

    expect(heading()).toBe('Шаг 1 из 2. Суть проблемы');
    expect(element.textContent).toContain('Тема: от 3 до 255 символов');
    http.expectNone('/api/tickets');
  });

  it('maps server errors to the controls and returns to step 1', async () => {
    const { element, fixture, http, fill, click, heading } = await setup();
    await fill();
    await click('Далее: уточнить');

    await click('Отправить');
    http.expectOne('/api/tickets').flush(
      {
        title: 'Ошибка',
        status: 400,
        detail: 'Проверьте введенные данные.',
        code: 'VALIDATION_FAILED',
        errors: [{ field: 'title', message: 'Тема занята' }],
      },
      { status: 400, statusText: 'Bad Request' },
    );
    await fixture.whenStable();

    expect(heading()).toBe('Шаг 1 из 2. Суть проблемы');
    expect(element.querySelector('mat-error')?.textContent?.trim()).toBe('Тема занята');
    expect(element.querySelector('hd-inline-alert')).toBeNull();
  });

  it('uploads files after the ticket is created', async () => {
    const { http, navigate, fill, click, attach } = await setup();
    await fill();
    await click('Далее: уточнить');
    await attach(new File(['x'], 'report.txt'));

    await click('Отправить');
    http.expectOne('/api/tickets').flush(CREATED);
    expect(navigate).not.toHaveBeenCalled();
    const upload = http.expectOne('/api/tickets/7/attachments');
    expect((upload.request.body as FormData).getAll('files')).toHaveLength(1);
    upload.flush([]);

    expect(navigate).toHaveBeenCalledWith(['/tickets', 7]);
  });

  it('keeps the files and still opens the ticket when the upload fails', async () => {
    const { http, navigate, fill, click, attach } = await setup();
    await fill();
    await click('Далее: уточнить');
    await attach(new File(['x'], 'report.txt'));

    await click('Отправить');
    http.expectOne('/api/tickets').flush(CREATED);
    http.expectOne('/api/tickets/7/attachments').flush(null, { status: 500, statusText: 'Server Error' });

    expect(TestBed.inject(PendingUploadsService).forTicket(7)[0]?.fileNames).toEqual(['report.txt']);
    expect(navigate).toHaveBeenCalledWith(['/tickets', 7]);
  });

  it('shows the server reason and keeps no files when the upload is rejected', async () => {
    const { http, navigate, notify, fill, click, attach } = await setup();
    await fill();
    await click('Далее: уточнить');
    await attach(new File(['x'], 'report.txt'));

    await click('Отправить');
    http.expectOne('/api/tickets').flush(CREATED);
    http
      .expectOne('/api/tickets/7/attachments')
      .flush(
        { title: 'Ошибка', status: 415, detail: 'Тип файла не поддерживается.', code: 'INTERNAL_ERROR' },
        { status: 415, statusText: 'Unsupported Media Type' },
      );

    expect(notify.error).toHaveBeenCalledWith(
      'Заявка № 20261204-0001 создана, но файлы не загружены. Тип файла не поддерживается.',
    );
    expect(notify.success).not.toHaveBeenCalled();
    expect(TestBed.inject(PendingUploadsService).forTicket(7)).toEqual([]);
    expect(navigate).toHaveBeenCalledWith(['/tickets', 7]);
  });

  it('only notifies and keeps the files when the page is left before the ticket is created', async () => {
    const { fixture, http, navigate, notify, fill, click, attach } = await setup();
    await fill();
    await click('Далее: уточнить');
    await attach(new File(['x'], 'report.txt'));
    const set = vi.spyOn(TestBed.inject(PendingUploadsService), 'set');

    await click('Отправить');
    const request = http.expectOne('/api/tickets');
    fixture.destroy();
    request.flush(CREATED);

    expect(notify.success).toHaveBeenCalledWith('Заявка № 20261204-0001 создана');
    expect(set).toHaveBeenCalledWith(7, [expect.any(File)]);
    expect(navigate).not.toHaveBeenCalled();
    http.expectNone('/api/tickets/7/attachments');
  });

  it('cancels the upload and keeps the files when the page is left during it', async () => {
    const { fixture, http, navigate, fill, click, attach } = await setup();
    await fill();
    await click('Далее: уточнить');
    await attach(new File(['x'], 'report.txt'));
    const set = vi.spyOn(TestBed.inject(PendingUploadsService), 'set');

    await click('Отправить');
    http.expectOne('/api/tickets').flush(CREATED);
    const upload = http.expectOne('/api/tickets/7/attachments');
    fixture.destroy();

    expect(upload.cancelled).toBe(true);
    expect(set).toHaveBeenCalledWith(7, [expect.any(File)]);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('reports unsaved changes until the ticket is created', async () => {
    const { fixture, http, fill, click } = await setup();
    const page = fixture.componentInstance;
    expect(page.hasUnsavedChanges()).toBe(false);

    await fill();
    expect(page.hasUnsavedChanges()).toBe(true);

    await click('Отправить');
    http.expectOne('/api/tickets').flush(CREATED);
    expect(page.hasUnsavedChanges()).toBe(false);
  });

  it('restores the draft and says so', async () => {
    const { element, fixture } = await setup({ user: true, draft: {} });

    expect(element.querySelector<HTMLInputElement>('input[formControlName="title"]')!.value).toBe(
      'Сломан сканер',
    );
    expect(element.querySelector('textarea')!.value).toBe('Не включается');
    expect(element.querySelector('hd-inline-alert')?.textContent).toContain('Восстановлен черновик');
    expect(fixture.componentInstance.hasUnsavedChanges()).toBe(false);
  });

  it('saves the draft when the page is destroyed', async () => {
    const { fixture, fill } = await setup({ user: true });
    await fill();

    fixture.destroy();

    expect(readTicketDraft(1)?.title).toBe('  Не печатает плоттер  ');
  });

  it('removes the draft after the ticket is created', async () => {
    const { fixture, http, fill, click } = await setup({ user: true });
    await fill();

    await click('Отправить');
    expect(readTicketDraft(1)).not.toBeNull();
    http.expectOne('/api/tickets').flush(CREATED);
    fixture.destroy();

    expect(readTicketDraft(1)).toBeNull();
  });

  it('discards the restored draft', async () => {
    const { element, click } = await setup({ user: true, draft: {} });

    await click('Удалить черновик');

    expect(element.querySelector<HTMLInputElement>('input[formControlName="title"]')!.value).toBe('');
    expect(element.querySelector('textarea')!.value).toBe('');
    expect(element.querySelector('hd-inline-alert')).toBeNull();
    expect(readTicketDraft(1)).toBeNull();
  });

  it('asks before leaving only when files are attached', async () => {
    const { fixture, fill, click, attach } = await setup({ user: true });
    const page = fixture.componentInstance;
    await fill();
    expect(page.hasUnsavedChanges()).toBe(false);
    expect(readTicketDraft(1)).not.toBeNull();

    await click('Далее: уточнить');
    await attach(new File(['x'], 'report.txt'));

    expect(page.hasUnsavedChanges()).toBe(true);
    expect(page.unsavedChangesText()).toBe('Прикрепленные файлы не сохранятся.');
  });

  it('writes no draft without a user', async () => {
    const { fixture, fill } = await setup();
    await fill();

    fixture.destroy();

    expect(readTicketDraft(1)).toBeNull();
  });
});
