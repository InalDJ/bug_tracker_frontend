import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';

import type { CategoryDto, GroupDto, PageResponse, TicketDto, UserDto } from '@core/api/models';

import { issueToken } from '../auth/token';
import { hdMock } from '../control';
import { mockStore } from '../db';
import { mockBackendInterceptor } from '../mock-backend.interceptor';
import type { MockUser } from '../seed/users';

interface Auth {
  headers: Record<string, string>;
}

describe('mock admin catalog handlers', () => {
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

  function category(overrides: Record<string, unknown> = {}): Record<string, unknown> {
    return {
      name: 'Тестовый корень',
      parentId: null,
      slaResponseMinutes: 60,
      slaResolutionMinutes: 120,
      defaultPriority: null,
      active: true,
      ...overrides,
    };
  }

  function createCategory(overrides: Record<string, unknown> = {}): Promise<CategoryDto> {
    return firstValueFrom(http.post<CategoryDto>('/api/admin/categories', category(overrides), as('admin')));
  }

  function child(parentId: number, overrides: Record<string, unknown> = {}): Promise<CategoryDto> {
    return createCategory({
      name: 'Лист',
      parentId,
      slaResponseMinutes: null,
      slaResolutionMinutes: null,
      ...overrides,
    });
  }

  function deleteCategory(id: number): Promise<unknown> {
    return firstValueFrom(http.delete(`/api/admin/categories/${id}`, as('admin')));
  }

  function createGroup(overrides: Record<string, unknown> = {}): Promise<GroupDto> {
    const body = { name: 'Тестовая группа', memberIds: [], categoryIds: [], ...overrides };
    return firstValueFrom(http.post<GroupDto>('/api/admin/groups', body, as('admin')));
  }

  function deleteGroup(id: number): Promise<unknown> {
    return firstValueFrom(http.delete(`/api/admin/groups/${id}`, as('admin')));
  }

  function ticket(categoryId: number): Promise<TicketDto> {
    const body = { title: 'Нет сети', description: 'Пропал доступ', categoryId };
    return firstValueFrom(http.post<TicketDto>('/api/tickets', body, as('user')));
  }

  it('shows an inactive category only in the admin tree', async () => {
    const created = await createCategory({ active: false });
    const admin = await firstValueFrom(http.get<CategoryDto[]>('/api/admin/categories', as('admin')));
    const open = await firstValueFrom(http.get<CategoryDto[]>('/api/categories', as('admin')));
    expect(admin.map((item) => item.id)).toContain(created.id);
    expect(open.map((item) => item.id)).not.toContain(created.id);
  });

  it('inherits the SLA of the root and validates own values', async () => {
    const root = await createCategory();
    expect(await child(root.id)).toMatchObject({
      effectiveSlaResponseMinutes: 60,
      effectiveSlaResolutionMinutes: 120,
    });
    await expect(child(root.id, { name: 'Другой', slaResponseMinutes: 30 })).rejects.toMatchObject({
      status: 400,
      error: { errors: [{ field: 'slaResolutionMinutes' }] },
    });
    await expect(createCategory({ name: 'Другой', slaResolutionMinutes: 30 })).rejects.toMatchObject({
      status: 400,
      error: { errors: [{ field: 'slaResolutionMinutes' }] },
    });
  });

  it('keeps names unique among siblings and the tree two levels deep', async () => {
    const root = await createCategory();
    const other = await createCategory({ name: 'Второй корень' });
    const leaf = await child(root.id);

    await expect(child(root.id, { name: ' ЛИСТ ' })).rejects.toMatchObject({
      status: 409,
      error: { code: 'CATEGORY_NAME_TAKEN', errors: [{ field: 'name' }] },
    });
    expect(await child(other.id)).toMatchObject({ name: 'Лист', parentId: other.id });
    await expect(child(leaf.id, { name: 'Внук' })).rejects.toMatchObject({
      status: 422,
      error: { code: 'CATEGORY_DEPTH_EXCEEDED', errors: [{ field: 'parentId' }] },
    });
    await expect(
      firstValueFrom(
        http.put(`/api/admin/categories/${root.id}`, category({ parentId: other.id }), as('admin')),
      ),
    ).rejects.toMatchObject({ status: 422, error: { code: 'CATEGORY_DEPTH_EXCEEDED' } });
  });

  it('deletes only unused leaf categories', async () => {
    const root = await createCategory();
    const used = await child(root.id, { name: 'С заявкой' });
    const free = await child(root.id);
    await ticket(used.id);
    const group = await createGroup({ categoryIds: [free.id] });

    await expect(deleteCategory(used.id)).rejects.toMatchObject({
      status: 409,
      error: { code: 'CATEGORY_IN_USE' },
    });
    await expect(deleteCategory(root.id)).rejects.toMatchObject({ status: 409 });
    await deleteCategory(free.id);
    expect(mockStore.db().categories.some((item) => item.id === free.id)).toBe(false);
    expect(mockStore.db().groups.find((item) => item.id === group.id)?.categoryIds).toEqual([]);
  });

  it('reflects group members in the public list and in users', async () => {
    const executor = stored('exec.net');
    const group = await createGroup({ memberIds: [executor.id] });

    const open = await firstValueFrom(http.get<GroupDto[]>('/api/groups', as('admin')));
    expect(open.find((item) => item.id === group.id)?.members.map((m) => m.id)).toEqual([executor.id]);
    const users = () =>
      firstValueFrom(http.get<PageResponse<UserDto>>('/api/admin/users?q=exec.net', as('admin')));
    expect((await users()).content[0]?.groups.map((g) => g.id)).toContain(group.id);

    const body = { name: group.name, memberIds: [], categoryIds: [] };
    await firstValueFrom(http.put(`/api/admin/groups/${group.id}`, body, as('admin')));
    expect((await users()).content[0]?.groups.map((g) => g.id)).not.toContain(group.id);
  });

  it('rejects a non-executor member and a duplicate name', async () => {
    await expect(createGroup({ memberIds: [stored('user').id] })).rejects.toMatchObject({
      status: 422,
      error: { code: 'MEMBER_NOT_EXECUTOR', errors: [{ field: 'memberIds' }] },
    });
    await createGroup();
    await expect(createGroup({ name: 'ТЕСТОВАЯ ГРУППА' })).rejects.toMatchObject({
      status: 409,
      error: { code: 'GROUP_NAME_TAKEN', errors: [{ field: 'name' }] },
    });
  });

  it('deletes a group only without open tickets', async () => {
    const executor = stored('exec.net');
    const group = await createGroup({ memberIds: [executor.id] });
    const { id } = await ticket(3);
    const found = mockStore.db().tickets.find((item) => item.id === id);
    Object.assign(found ?? {}, { groupId: group.id, status: 'IN_PROGRESS' });

    await expect(deleteGroup(group.id)).rejects.toMatchObject({
      status: 409,
      error: { code: 'GROUP_IN_USE' },
    });
    Object.assign(found ?? {}, { status: 'CLOSED' });
    await deleteGroup(group.id);
    expect(found?.groupId).toBeNull();
    expect(stored('exec.net').groupIds).not.toContain(group.id);
  });
});
