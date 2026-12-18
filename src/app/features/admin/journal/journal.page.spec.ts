import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import type { EmailOutboxDto, SecurityEventDto } from '@core/api/admin-models';
import type { PageResponse } from '@core/api/models';
import { NotifyService } from '@shared/notify/notify.service';

import { JournalPage } from './journal.page';

const EVENT: SecurityEventDto = {
  id: 1,
  type: 'LOGIN_SUCCESS',
  username: 'admin',
  ip: '127.0.0.1',
  method: 'POST',
  path: '/api/auth/login',
  details: null,
  createdAt: '2026-06-10T09:15:00',
};

const MAIL: EmailOutboxDto = {
  id: 7,
  recipientEmail: 'user@example.com',
  subject: 'Письмо 7',
  status: 'FAILED',
  attempts: 10,
  lastError: 'SMTP: Connection refused',
  createdAt: '2026-06-10T09:15:00',
  sentAt: null,
};

function pageOf<T>(content: T[], totalElements = content.length): PageResponse<T> {
  return { content, page: 0, size: 10, totalElements, totalPages: Math.ceil(totalElements / 10) };
}

describe('JournalPage', () => {
  let fixture: ComponentFixture<JournalPage>;
  let http: HttpTestingController;
  const notify = { success: vi.fn(), error: vi.fn() };

  beforeEach(() => {
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: NotifyService, useValue: notify },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(JournalPage);
    fixture.detectChanges();
    eventsRequest().flush(pageOf([EVENT], 25));
    outboxRequest().flush(pageOf([MAIL]));
    render();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;

  function eventsRequest(): TestRequest {
    return http.expectOne((request) => request.url === '/api/admin/security-events');
  }

  function outboxRequest(): TestRequest {
    return http.expectOne((request) => request.url === '/api/admin/email-outbox');
  }

  function render(): void {
    fixture.detectChanges();
    TestBed.tick();
  }

  function retry(): void {
    root().querySelector<HTMLButtonElement>('button[aria-label="Повторить отправку: Письмо 7"]')?.click();
    render();
  }

  it('filters events by type', () => {
    fixture.componentInstance['type'].setValue('LOGIN_FAILURE');

    const { params } = eventsRequest().request;
    expect(params.get('type')).toBe('LOGIN_FAILURE');
    expect(params.get('page')).toBe('0');
    expect(params.get('size')).toBe('10');
  });

  it('applies the period only when both ends are set', () => {
    const period = fixture.componentInstance['period'];
    period.controls.from.setValue(new Date(2026, 5, 1));
    http.expectNone((request) => request.url === '/api/admin/security-events');

    period.controls.to.setValue(new Date(2026, 5, 10));

    const { params } = eventsRequest().request;
    expect(params.get('from')).toBe('2026-06-01');
    expect(params.get('to')).toBe('2026-06-10');
  });

  it('sends the debounced login filter', () => {
    vi.useFakeTimers();

    fixture.componentInstance['username'].setValue(' adm ');
    vi.advanceTimersByTime(300);

    expect(eventsRequest().request.params.get('q')).toBe('adm');
  });

  it('requests the next page of events', () => {
    root().querySelector<HTMLButtonElement>('.events-pages .mat-mdc-paginator-navigation-next')?.click();

    expect(eventsRequest().request.params.get('page')).toBe('1');
  });

  it('filters the outbox by status', () => {
    fixture.componentInstance['status'].setValue('SENT');

    expect(outboxRequest().request.params.get('status')).toBe('SENT');
  });

  it('retries a failed message and focuses the outbox heading', async () => {
    retry();
    const post = http.expectOne('/api/admin/email-outbox/7/retry');
    expect(post.request.method).toBe('POST');
    post.flush(null, { status: 204, statusText: 'No Content' });
    outboxRequest().flush(pageOf([{ ...MAIL, status: 'PENDING', attempts: 0 }]));

    await vi.waitFor(() => {
      render();
      expect(document.activeElement).toBe(root().querySelector('#outbox-title'));
    });
    expect(notify.success).toHaveBeenCalledWith('Письмо поставлено в очередь');
  });

  it('reports a rejected retry and reloads the outbox', () => {
    retry();
    http.expectOne('/api/admin/email-outbox/7/retry').flush(
      {
        title: 'Ошибка',
        status: 422,
        code: 'EMAIL_NOT_FAILED',
        detail: 'Повторить можно только письмо со статусом «Ошибка».',
      },
      { status: 422, statusText: 'Unprocessable Entity' },
    );

    expect(notify.error).toHaveBeenCalledWith('Повторить можно только письмо со статусом «Ошибка».');
    outboxRequest().flush(pageOf([{ ...MAIL, status: 'SENT' }]));
  });
});
