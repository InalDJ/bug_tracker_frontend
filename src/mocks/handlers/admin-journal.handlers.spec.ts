import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';

import type { EmailOutboxDto, SecurityEventDto } from '@core/api/admin-models';
import { toIsoDate } from '@core/api/http-params';
import type { PageResponse } from '@core/api/models';

import { issueToken } from '../auth/token';
import { hdMock } from '../control';
import { mockStore } from '../db';
import { mockBackendInterceptor } from '../mock-backend.interceptor';
import type { MockUser } from '../seed/users';

describe('mock admin journal handlers', () => {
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

  function stored(username: string): MockUser {
    const user = mockStore.db().users.find((candidate) => candidate.username === username);
    if (!user) {
      throw new Error(`No user "${username}" in the seed`);
    }
    return user;
  }

  function as(username: string): { headers: Record<string, string> } {
    return { headers: { Authorization: `Bearer ${issueToken(stored(username), new Date()).accessToken}` } };
  }

  function login(username: string): Promise<unknown> {
    const body = { username, password: stored(username).password };
    return firstValueFrom(http.post('/api/auth/login', body));
  }

  function events(query = ''): Promise<PageResponse<SecurityEventDto>> {
    return firstValueFrom(
      http.get<PageResponse<SecurityEventDto>>(`/api/admin/security-events${query}`, as('admin')),
    );
  }

  function outbox(query = ''): Promise<PageResponse<EmailOutboxDto>> {
    return firstValueFrom(
      http.get<PageResponse<EmailOutboxDto>>(`/api/admin/email-outbox${query}`, as('admin')),
    );
  }

  function retry(id: number): Promise<unknown> {
    return firstValueFrom(http.post(`/api/admin/email-outbox/${id}/retry`, {}, as('admin')));
  }

  it('filters and paginates security events', async () => {
    await login('user');
    await login('operator');
    await login('user');
    const today = toIsoDate(new Date());

    expect((await events()).totalElements).toBe(3);
    expect((await events('?type=LOGIN_SUCCESS')).totalElements).toBe(3);
    expect((await events('?type=LOGIN_FAILURE')).totalElements).toBe(0);
    expect((await events('?q=OPER')).content).toMatchObject([{ username: 'operator' }]);
    expect((await events(`?from=${today}&to=${today}`)).totalElements).toBe(3);
    expect((await events('?to=2000-01-01')).totalElements).toBe(0);
    const second = await events('?page=1&size=2');
    expect(second).toMatchObject({ totalElements: 3, totalPages: 2 });
    expect(second.content).toHaveLength(1);
    await expect(events('?from=2026-02-30')).rejects.toMatchObject({ status: 400 });
  });

  it('retries only a failed e-mail', async () => {
    hdMock.reset(true);
    expect((await outbox('?status=SENT')).totalElements).toBe(3);
    expect((await outbox('?status=PENDING')).totalElements).toBe(1);
    const failed = (await outbox('?status=FAILED')).content;
    expect(failed).toHaveLength(2);

    const id = failed[0]?.id ?? 0;
    await retry(id);
    expect((await outbox()).content.find((email) => email.id === id)).toMatchObject({
      status: 'PENDING',
      attempts: 0,
      lastError: failed[0]?.lastError,
    });
    const sent = (await outbox('?status=SENT')).content[0]?.id ?? 0;
    await expect(retry(sent)).rejects.toMatchObject({ status: 422, error: { code: 'EMAIL_NOT_FAILED' } });
    await expect(retry(9999)).rejects.toMatchObject({ status: 404 });
  });
});
