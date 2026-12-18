import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';

import type { PasswordResetResponse, UserCreatedResponse } from '@core/api/admin-models';
import type { LoginResponse, PageResponse, TicketDto, UserDto } from '@core/api/models';

import { issueToken } from '../auth/token';
import { hdMock } from '../control';
import { mockStore } from '../db';
import { mockBackendInterceptor } from '../mock-backend.interceptor';
import type { MockUser } from '../seed/users';

interface Auth {
  headers: Record<string, string>;
}

describe('mock admin user handlers', () => {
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

  function as(username: string): Auth {
    return { headers: { Authorization: `Bearer ${issueToken(stored(username), new Date()).accessToken}` } };
  }

  function list(query = '', username = 'admin'): Promise<PageResponse<UserDto>> {
    return firstValueFrom(http.get<PageResponse<UserDto>>(`/api/admin/users${query}`, as(username)));
  }

  function create(overrides: Record<string, unknown> = {}): Promise<UserCreatedResponse> {
    const body = {
      username: 'new.user',
      fullName: 'Новый Пользователь',
      email: 'new.user@example.com',
      role: 'REQUESTER',
      groupIds: [],
      ...overrides,
    };
    return firstValueFrom(http.post<UserCreatedResponse>('/api/admin/users', body, as('admin')));
  }

  function update(username: string, changes: Record<string, unknown>, actor = 'admin'): Promise<UserDto> {
    const { id, fullName, email, role, active, groupIds } = stored(username);
    const body = { fullName, email, role, active, groupIds, ...changes };
    return firstValueFrom(http.put<UserDto>(`/api/admin/users/${id}`, body, as(actor)));
  }

  function login(username: string, password: string): Promise<LoginResponse> {
    return firstValueFrom(http.post<LoginResponse>('/api/auth/login', { username, password }));
  }

  function bearer(token: string): Auth {
    return { headers: { Authorization: `Bearer ${token}` } };
  }

  it.each(['operator', 'user', 'analyst'])('forbids the list to %s', async (username) => {
    await expect(list('', username)).rejects.toMatchObject({ status: 403 });
  });

  it('filters by text, role and activity and paginates', async () => {
    const byText = await list('?q=EXEC.NET');
    expect(byText.content.map((user) => user.username)).toEqual(['exec.net']);

    const executors = await list('?role=EXECUTOR&size=100');
    expect(executors.content.length).toBeGreaterThan(0);
    expect(executors.content.every((user) => user.role === 'EXECUTOR')).toBe(true);

    const inactive = await list('?active=false');
    expect(inactive.content.every((user) => !user.active)).toBe(true);
    expect(inactive.content.map((user) => user.username)).toContain('blocked');

    const total = mockStore.db().users.length;
    const second = await list('?page=1&size=2');
    expect(second).toMatchObject({ page: 1, size: 2, totalElements: total });
    expect(second.content).toHaveLength(2);
    await expect(list('?role=NOPE')).rejects.toMatchObject({ status: 400 });
  });

  it('creates a user with a generated password that must be changed', async () => {
    const created = await create();
    expect(created.temporaryPassword).toHaveLength(12);

    const session = await login('new.user', created.temporaryPassword ?? '');
    await expect(firstValueFrom(http.get('/api/tickets', bearer(session.accessToken)))).rejects.toMatchObject(
      { status: 403, error: { code: 'PASSWORD_CHANGE_REQUIRED' } },
    );
  });

  it('creates a user with a manual password', async () => {
    const created = await create({ password: 'Manual2026' });
    expect(created.temporaryPassword).toBeNull();
    expect(created.user.mustChangePassword).toBe(true);
    expect((await login('new.user', 'Manual2026')).user.username).toBe('new.user');
  });

  it('reports all invalid fields at once', async () => {
    await expect(
      create({ username: 'a b', fullName: ' ', email: 'x', password: 'short' }),
    ).rejects.toMatchObject({
      status: 400,
      error: {
        errors: [{ field: 'username' }, { field: 'fullName' }, { field: 'email' }, { field: 'password' }],
      },
    });
  });

  it('rejects a taken username or e-mail and groups of a non-executor', async () => {
    await expect(create({ username: 'ADMIN' })).rejects.toMatchObject({
      status: 409,
      error: { code: 'USERNAME_TAKEN', errors: [{ field: 'username' }] },
    });
    await expect(create({ email: stored('admin').email.toUpperCase() })).rejects.toMatchObject({
      status: 409,
      error: { code: 'EMAIL_TAKEN', errors: [{ field: 'email' }] },
    });
    await expect(create({ groupIds: [mockStore.db().groups[0]?.id] })).rejects.toMatchObject({
      status: 422,
      error: { code: 'MEMBER_NOT_EXECUTOR', errors: [{ field: 'groupIds' }] },
    });
  });

  it('protects the own account of an administrator', async () => {
    await expect(update('admin', { active: false })).rejects.toMatchObject({
      status: 409,
      error: { code: 'LAST_ADMIN', errors: [{ field: 'active' }] },
    });
    await expect(update('admin', { role: 'OPERATOR' })).rejects.toMatchObject({
      status: 409,
      error: { code: 'LAST_ADMIN', errors: [{ field: 'role' }] },
    });
  });

  it('lets a second administrator deactivate the first one', async () => {
    await create({ username: 'admin2', email: 'admin2@example.com', role: 'ADMIN' });
    stored('admin2').mustChangePassword = false;
    expect(await update('admin', { active: false }, 'admin2')).toMatchObject({ active: false });
  });

  it('unassigns active tickets of a deactivated executor and revokes the token', async () => {
    const ticket = await firstValueFrom(
      http.post<TicketDto>(
        '/api/tickets',
        { title: 'Нет сети', description: 'Пропал доступ', categoryId: 3 },
        as('user'),
      ),
    );
    const executor = stored('exec.net');
    const found = mockStore.db().tickets.find((item) => item.id === ticket.id);
    const groupId = executor.groupIds[0] ?? null;
    Object.assign(found ?? {}, { assigneeId: executor.id, groupId, status: 'IN_PROGRESS' });
    const oldToken = as('exec.net');

    await update('exec.net', { active: false });

    expect(found).toMatchObject({ assigneeId: null, groupId });
    expect(mockStore.db().events.at(-1)).toMatchObject({
      ticketId: ticket.id,
      type: 'ASSIGNEE_CHANGED',
      oldValue: executor.fullName,
      newValue: null,
    });
    await expect(firstValueFrom(http.get('/api/auth/me', oldToken))).rejects.toMatchObject({ status: 401 });
  });

  it('resets a password', async () => {
    const old = stored('user').password;
    const { temporaryPassword } = await firstValueFrom(
      http.post<PasswordResetResponse>(
        `/api/admin/users/${stored('user').id}/reset-password`,
        {},
        as('admin'),
      ),
    );
    await expect(login('user', old)).rejects.toMatchObject({ status: 401 });
    expect((await login('user', temporaryPassword)).user.mustChangePassword).toBe(true);
  });

  it('answers 404 for an unknown user', async () => {
    await expect(firstValueFrom(http.get('/api/admin/users/9999', as('admin')))).rejects.toMatchObject({
      status: 404,
    });
  });

  it('logs admin actions under the actor without password text', async () => {
    const created = await create({ password: 'Manual2026' });
    await update('new.user', { fullName: 'Другое Имя' });
    const { temporaryPassword } = await firstValueFrom(
      http.post<PasswordResetResponse>(`/api/admin/users/${created.user.id}/reset-password`, {}, as('admin')),
    );

    const events = mockStore.db().securityEvents;
    expect(events.map((event) => event.type)).toEqual(['USER_CREATED', 'USER_UPDATED', 'PASSWORD_RESET']);
    expect(events.every((event) => event.username === 'admin')).toBe(true);
    const log = JSON.stringify(events);
    expect(log).not.toContain('Manual2026');
    expect(log).not.toContain(temporaryPassword);
  });
});
