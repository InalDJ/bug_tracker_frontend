import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import type { NotificationTemplateDto } from '@core/api/admin-models';
import type { NotificationType } from '@core/api/models';
import { NotifyService } from '@shared/notify/notify.service';
import { ConfirmService } from '@shared/ui/confirm-dialog/confirm.service';

import { TemplatesPage } from './templates.page';

const CODES: NotificationType[] = [
  'TICKET_CREATED_REQUESTER',
  'TICKET_CREATED_OPERATOR',
  'TICKET_ASSIGNED_EXECUTOR',
  'TICKET_STATUS_CHANGED_REQUESTER',
  'TICKET_RESOLVED_REQUESTER',
  'TICKET_CLOSED_REQUESTER',
  'TICKET_COMMENT_REQUESTER',
  'TICKET_COMMENT_STAFF',
  'TICKET_REOPENED_STAFF',
  'TICKET_ESCALATED',
  'SLA_WARNING',
  'SLA_BREACHED',
  'SLA_DIGEST_OPERATOR',
];

const TEMPLATES: NotificationTemplateDto[] = CODES.map((code, index) => ({
  code,
  name: `Шаблон ${index + 1}`,
  subject: `Тема ${index + 1}`,
  body: `Текст шаблона ${index + 1}`,
  enabled: true,
  variables: ['title'],
  updatedAt: '2026-06-10T09:15:00',
}));

describe('TemplatesPage', () => {
  let fixture: ComponentFixture<TemplatesPage>;
  let http: HttpTestingController;
  const notify = { success: vi.fn(), error: vi.fn() };
  const confirm = { confirm: vi.fn(() => of(false)) };

  beforeEach(() => {
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: NotifyService, useValue: notify },
        { provide: ConfirmService, useValue: confirm },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(TemplatesPage);
    fixture.detectChanges();
    http.expectOne('/api/admin/notification-templates').flush(TEMPLATES);
    render();
  });

  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const form = () => fixture.componentInstance['form'];
  const items = () => Array.from(root().querySelectorAll<HTMLButtonElement>('nav button'));
  const body = () => root().querySelector('textarea') as HTMLTextAreaElement;

  function render(): void {
    fixture.detectChanges();
    TestBed.tick();
  }

  function click(selector: string): void {
    root().querySelector<HTMLElement>(selector)?.click();
    render();
  }

  function insertAtFive(): void {
    body().focus();
    body().setSelectionRange(5, 5);
    click('button[aria-label="Вставить переменную title"]');
  }

  it('lists the templates and switches the form on selection', () => {
    expect(items()).toHaveLength(13);
    expect(body().value).toBe('Текст шаблона 1');

    items()[1]?.click();
    render();

    expect(body().value).toBe('Текст шаблона 2');
    expect(items()[1]?.getAttribute('aria-current')).toBe('true');
    expect(confirm.confirm).not.toHaveBeenCalled();
  });

  it('inserts a variable at the caret', () => {
    expect(fixture.componentInstance.hasUnsavedChanges()).toBe(false);

    insertAtFive();

    expect(body().value).toBe('Текст{{title}} шаблона 1');
    expect(fixture.componentInstance.hasUnsavedChanges()).toBe(true);
  });

  it('shows the unknown variable error under the text', () => {
    click('button[type="submit"]');
    http.expectOne('/api/admin/notification-templates/TICKET_CREATED_REQUESTER').flush(
      {
        title: 'Ошибка',
        status: 422,
        code: 'UNKNOWN_TEMPLATE_VARIABLE',
        detail: 'Шаблон содержит неизвестные переменные.',
        errors: [{ field: 'body', message: 'Неизвестные переменные: {{x}}' }],
      },
      { status: 422, statusText: 'Unprocessable Entity' },
    );
    render();

    expect(body().closest('mat-form-field')?.textContent).toContain('Неизвестные переменные: {{x}}');
  });

  it('renders the preview response', () => {
    click('.preview-button');
    http
      .expectOne('/api/admin/notification-templates/TICKET_CREATED_REQUESTER/preview')
      .flush({ subject: 'Готовая тема', body: 'Готовый текст' });
    render();

    const preview = root().querySelector('.preview');
    expect(preview?.textContent).toContain('Тема: Готовая тема');
    expect(preview?.querySelector('pre')?.textContent).toBe('Готовый текст');
  });

  it('asks before switching away from unsaved changes', () => {
    insertAtFive();

    items()[1]?.click();
    render();

    expect(confirm.confirm).toHaveBeenCalledWith(expect.objectContaining({ title: 'Уйти со страницы?' }));
    expect(form().controls.body.value).toBe('Текст{{title}} шаблона 1');
    expect(items()[0]?.getAttribute('aria-current')).toBe('true');
  });
});
