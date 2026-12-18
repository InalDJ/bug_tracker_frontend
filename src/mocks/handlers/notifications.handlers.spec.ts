import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';

import type { NotificationDto, PageResponse, TicketDto, UnreadCountDto } from '@core/api/models';

import { issueToken } from '../auth/token';
import { hdMock } from '../control';
import { MockNotification, mockStore } from '../db';
import { mockBackendInterceptor } from '../mock-backend.interceptor';
import { SEED_GROUP_ID } from '../seed/catalog';

const ADMIN = 1;
const OPERATOR = 2;
const EXEC_NET = 3;
const USER = 7;

describe('mock notification handlers', () => {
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

  function row(
    id: number,
    userId: number,
    createdAt: string,
    readAt: string | null = null,
  ): MockNotification {
    return {
      id,
      userId,
      type: 'TICKET_COMMENT_STAFF',
      title: `Тема ${id}`,
      body: 'Текст',
      ticketId: null,
      ticketNumber: null,
      createdAt,
      readAt,
    };
  }

  function seedRows(): void {
    mockStore
      .db()
      .notifications.push(
        row(1, USER, '2026-06-09T10:00:00Z'),
        row(2, USER, '2026-06-09T12:00:00Z', '2026-06-09T13:00:00Z'),
        row(3, USER, '2026-06-09T12:00:00Z'),
        row(4, OPERATOR, '2026-06-09T14:00:00Z'),
      );
  }

  function list(username: string, query = ''): Promise<PageResponse<NotificationDto>> {
    return firstValueFrom(
      http.get<PageResponse<NotificationDto>>(`/api/notifications${query}`, as(username)),
    );
  }

  async function count(username: string): Promise<number> {
    const url = '/api/notifications/unread-count';
    return (await firstValueFrom(http.get<UnreadCountDto>(url, as(username)))).count;
  }

  async function read(username: string, id: number): Promise<number> {
    const url = `/api/notifications/${id}/read`;
    return (await firstValueFrom(http.post(url, null, { ...as(username), observe: 'response' }))).status;
  }

  function readAll(username: string): Promise<unknown> {
    return firstValueFrom(http.post('/api/notifications/read-all', null, as(username)));
  }

  it('lists own notifications, newest first, with paging and the unread filter', async () => {
    seedRows();

    const first = await list('user', '?page=0&size=2');
    expect(first).toMatchObject({ page: 0, size: 2, totalElements: 3, totalPages: 2 });
    expect(first.content.map((item) => item.id)).toEqual([3, 2]);
    expect(first.content[0]).not.toHaveProperty('userId');
    expect((await list('user', '?page=1&size=2')).content.map((item) => item.id)).toEqual([1]);
    expect((await list('user', '?unreadOnly=true')).content.map((item) => item.id)).toEqual([3, 1]);
    expect((await list('user', '?unreadOnly=false')).totalElements).toBe(3);
    await expect(list('user', '?unreadOnly=x')).rejects.toMatchObject({
      status: 400,
      error: { code: 'MALFORMED_REQUEST' },
    });
  });

  it('counts and marks own notifications as read', async () => {
    seedRows();
    const stored = (id: number) => mockStore.db().notifications.find((item) => item.id === id);

    expect(await count('user')).toBe(2);
    expect(await read('user', 1)).toBe(204);
    expect(await count('user')).toBe(1);

    const readAt = stored(1)?.readAt;
    expect(await read('user', 1)).toBe(204);
    expect(stored(1)?.readAt).toBe(readAt);

    for (const id of [4, 99]) {
      await expect(read('user', id)).rejects.toMatchObject({ status: 404, error: { code: 'NOT_FOUND' } });
    }

    await readAll('user');
    expect(await count('user')).toBe(0);
    expect(stored(2)?.readAt).toBe('2026-06-09T13:00:00Z');
    expect(stored(4)?.readAt).toBeNull();
  });

  it.each([
    ['analyst', 'FORBIDDEN'],
    ['newbie', 'PASSWORD_CHANGE_REQUIRED'],
  ])('rejects %s on every endpoint', async (username, code) => {
    const expected = { status: 403, error: { code } };

    await expect(list(username)).rejects.toMatchObject(expected);
    await expect(count(username)).rejects.toMatchObject(expected);
    await expect(read(username, 1)).rejects.toMatchObject(expected);
    await expect(readAll(username)).rejects.toMatchObject(expected);
  });

  function create(): Promise<TicketDto> {
    const body = { title: 'Нет сети', description: 'Пропал доступ' };
    return firstValueFrom(http.post<TicketDto>('/api/tickets', body, as('user')));
  }

  function types(userId: number): string[] {
    return mockStore
      .db()
      .notifications.filter((item) => item.userId === userId)
      .map((item) => item.type);
  }

  function emailOf(userId: number): string {
    return mockStore.db().users.find((user) => user.id === userId)!.email;
  }

  it('generates notifications from ticket events without leaking internal texts', async () => {
    const db = mockStore.db();
    const ticket = await create();
    const url = `/api/tickets/${ticket.id}`;
    const status = (username: string, body: Record<string, string>) =>
      firstValueFrom(http.patch(`${url}/status`, body, as(username)));
    const comment = (username: string, body: string, internal: boolean) =>
      firstValueFrom(http.post(`${url}/comments`, { body, internal }, as(username)));

    expect(types(OPERATOR)).toEqual(['TICKET_CREATED_OPERATOR']);
    expect(db.notifications[0]?.body).toContain('не выполнена: нет категории');
    expect(types(USER)).toEqual([]);
    expect(db.outbox).toContainEqual(
      expect.objectContaining({
        recipientEmail: emailOf(USER),
        subject: `Заявка ${ticket.number} зарегистрирована`,
        status: 'SENT',
      }),
    );

    const assignment = { assigneeId: EXEC_NET, groupId: SEED_GROUP_ID.network };
    await firstValueFrom(http.patch(`${url}/assignee`, assignment, as('operator')));
    expect(types(EXEC_NET)).toEqual(['TICKET_ASSIGNED_EXECUTOR']);
    expect(types(OPERATOR)).toHaveLength(1);

    await status('operator', { status: 'IN_PROGRESS' });
    await status('operator', { status: 'AWAITING_REQUESTER', comment: 'Какой кабинет?' });
    expect(types(USER)).toEqual(['TICKET_STATUS_CHANGED_REQUESTER', 'TICKET_STATUS_CHANGED_REQUESTER']);
    expect(db.notifications.filter((item) => item.userId === USER)[1]?.body).toContain('Какой кабинет?');

    await comment('user', 'Кабинет 12', false);
    expect(types(EXEC_NET)).toEqual(['TICKET_ASSIGNED_EXECUTOR', 'TICKET_COMMENT_STAFF']);
    expect(types(OPERATOR)).toHaveLength(1);

    const before = { notifications: db.notifications.length, outbox: db.outbox.length };
    await comment('operator', 'Секрет-XYZ', true);
    expect({ notifications: db.notifications.length, outbox: db.outbox.length }).toEqual(before);

    await firstValueFrom(http.post(`${url}/escalate`, { comment: 'Причина-XYZ' }, as('admin')));
    expect(types(EXEC_NET).at(-1)).toBe('TICKET_ESCALATED');
    expect(types(OPERATOR).at(-1)).toBe('TICKET_ESCALATED');
    expect(types(USER)).toHaveLength(2);
    expect(types(ADMIN)).toEqual([]);

    await status('operator', { status: 'RESOLVED', resolution: 'Кабель заменен' });
    expect(types(USER).at(-1)).toBe('TICKET_RESOLVED_REQUESTER');

    await status('user', { status: 'IN_PROGRESS', comment: 'Не помогло' });
    expect(types(EXEC_NET).at(-1)).toBe('TICKET_REOPENED_STAFF');
    expect(types(OPERATOR).at(-1)).toBe('TICKET_REOPENED_STAFF');
    expect(types(USER)).toHaveLength(3);

    await status('operator', { status: 'RESOLVED', resolution: 'Порт заменен' });
    await status('operator', { status: 'CLOSED' });
    expect(types(USER).at(-1)).toBe('TICKET_CLOSED_REQUESTER');

    const visibleToUser = JSON.stringify([
      db.notifications.filter((item) => item.userId === USER),
      db.outbox.filter((item) => item.recipientEmail === emailOf(USER)),
    ]);
    expect(visibleToUser).not.toContain('Секрет-XYZ');
    expect(visibleToUser).not.toContain('Причина-XYZ');
  });

  it('sends nothing for a disabled template', async () => {
    const db = mockStore.db();
    const template = db.templates.find((item) => item.code === 'TICKET_CREATED_OPERATOR')!;
    const update = { subject: template.subject, body: template.body, enabled: false };
    await firstValueFrom(
      http.put('/api/admin/notification-templates/TICKET_CREATED_OPERATOR', update, as('admin')),
    );

    await create();

    expect(types(OPERATOR)).toEqual([]);
    expect(db.outbox.filter((item) => item.recipientEmail === emailOf(OPERATOR))).toEqual([]);
  });
});
