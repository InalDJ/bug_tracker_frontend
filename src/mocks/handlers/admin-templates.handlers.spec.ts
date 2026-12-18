import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';

import type { NotificationTemplateDto, TemplatePreviewResponse } from '@core/api/admin-models';

import { issueToken } from '../auth/token';
import { hdMock } from '../control';
import { mockStore } from '../db';
import { mockBackendInterceptor } from '../mock-backend.interceptor';

const CODE = 'TICKET_CREATED_REQUESTER';
const URL_BASE = '/api/admin/notification-templates';

describe('mock admin template handlers', () => {
  let http: HttpClient;

  beforeEach(() => {
    hdMock.reset(false);
    hdMock.setLatency(0, 0);
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withInterceptors([mockBackendInterceptor]))],
    });
    http = TestBed.inject(HttpClient);
  });

  afterEach(() => {
    hdMock.setLatency(150, 400);
  });

  function as(username: string): { headers: Record<string, string> } {
    const user = mockStore.db().users.find((candidate) => candidate.username === username);
    if (!user) {
      throw new Error(`No user "${username}" in the seed`);
    }
    return { headers: { Authorization: `Bearer ${issueToken(user, new Date()).accessToken}` } };
  }

  function list(): Promise<NotificationTemplateDto[]> {
    return firstValueFrom(http.get<NotificationTemplateDto[]>(URL_BASE, as('admin')));
  }

  function save(changes: Record<string, unknown>, code = CODE): Promise<NotificationTemplateDto> {
    const body = { subject: 'Тема', body: 'Текст', enabled: true, ...changes };
    return firstValueFrom(http.put<NotificationTemplateDto>(`${URL_BASE}/${code}`, body, as('admin')));
  }

  it('lists 13 templates', async () => {
    expect(await list()).toHaveLength(13);
  });

  it('saves a template', async () => {
    await save({ subject: ' Новая тема ', body: '{{ title }}', enabled: false });
    expect((await list())[0]).toMatchObject({
      code: CODE,
      subject: 'Новая тема',
      body: '{{ title }}',
      enabled: false,
    });
  });

  it.each(['body', 'subject'])('rejects an unknown variable in the %s', async (field) => {
    await expect(save({ [field]: '{{unknown}}' })).rejects.toMatchObject({
      status: 422,
      error: {
        code: 'UNKNOWN_TEMPLATE_VARIABLE',
        errors: [{ field, message: 'Неизвестные переменные: {{unknown}}' }],
      },
    });
  });

  it('previews with sample values and stores nothing', async () => {
    const before = await list();
    const preview = await firstValueFrom(
      http.post<TemplatePreviewResponse>(
        `${URL_BASE}/${CODE}/preview`,
        { subject: '{{title}}', body: '{{requesterName}}', enabled: true },
        as('admin'),
      ),
    );
    expect(preview).toEqual({ subject: 'Не печатает принтер в бухгалтерии', body: 'Иван Петров' });
    expect(await list()).toEqual(before);
    expect(mockStore.db().securityEvents).toEqual([]);
  });

  it('answers 404 for an unknown code', async () => {
    await expect(save({}, 'NOPE')).rejects.toMatchObject({ status: 404 });
  });
});
