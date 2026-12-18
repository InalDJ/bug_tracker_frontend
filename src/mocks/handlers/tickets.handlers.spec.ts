import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';

import { toHttpParams } from '@core/api/http-params';
import type {
  PageResponse,
  TicketCountersDto,
  TicketCreateRequest,
  TicketDto,
  TicketEventDto,
  TicketListQuery,
  TicketSummaryDto,
} from '@core/api/models';

import { issueToken } from '../auth/token';
import { hdMock } from '../control';
import { MockTicket, mockStore } from '../db';
import { mockBackendInterceptor } from '../mock-backend.interceptor';

const PAST = '2020-01-01T00:00:00Z';

describe('mock ticket handlers', () => {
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

  function create(username: string, request: Partial<TicketCreateRequest> = {}): Promise<TicketDto> {
    const body = { title: 'Не печатает принтер', description: 'Полосы на листе', ...request };
    return firstValueFrom(http.post<TicketDto>('/api/tickets', body, as(username)));
  }

  function list(username: string, query: TicketListQuery = {}): Promise<PageResponse<TicketSummaryDto>> {
    return firstValueFrom(
      http.get<PageResponse<TicketSummaryDto>>('/api/tickets', {
        ...as(username),
        params: toHttpParams(query),
      }),
    );
  }

  async function ids(username: string, query: TicketListQuery = {}): Promise<number[]> {
    return (await list(username, query)).content.map((ticket) => ticket.id);
  }

  function stored(id: number): MockTicket {
    const ticket = mockStore.db().tickets.find((item) => item.id === id);
    if (!ticket) {
      throw new Error(`No ticket ${id}`);
    }
    return ticket;
  }

  function events(username: string, id: number): Promise<TicketEventDto[]> {
    return firstValueFrom(http.get<TicketEventDto[]>(`/api/tickets/${id}/events`, as(username)));
  }

  it('creates a ticket without a category unassigned with ROUTING_FAILED and a daily number', async () => {
    const first = await create('user');
    const second = await create('user');

    expect(first).toMatchObject({ status: 'NEW', priority: 'MEDIUM', assignee: null, version: 0 });
    expect(first.number).toMatch(/^\d{8}-0001$/);
    expect(second.number).toMatch(/^\d{8}-0002$/);
    expect(await events('operator', first.id)).toMatchObject([
      { type: 'ROUTING_FAILED', newValue: 'Не указана категория' },
    ]);
  });

  it('assigns a network ticket to the network executor', async () => {
    const response = await firstValueFrom(
      http.post<TicketDto>(
        '/api/tickets',
        { title: '  Нет сети  ', description: 'Пропал доступ', categoryId: 3 },
        { ...as('user'), observe: 'response' },
      ),
    );

    expect(response.status).toBe(201);
    expect(response.headers.get('Location')).toBe(`/api/tickets/${response.body?.id}`);
    expect(response.body).toMatchObject({ title: 'Нет сети', assignee: { id: 3 }, group: { id: 1 } });
    expect(await events('operator', response.body?.id ?? 0)).toMatchObject([{ type: 'AUTO_ASSIGNED' }]);
  });

  it('takes the default priority of the 1С category', async () => {
    expect(await create('user', { categoryId: 9 })).toMatchObject({ priority: 'HIGH', assignee: { id: 5 } });
    expect(await create('user', { categoryId: 9, priority: 'LOW' })).toMatchObject({ priority: 'LOW' });
  });

  it('reports validation errors by field', async () => {
    await expect(create('user', { title: 'ab', description: '  ', categoryId: 999 })).rejects.toMatchObject({
      status: 400,
      error: {
        code: 'VALIDATION_FAILED',
        errors: [{ field: 'title' }, { field: 'description' }, { field: 'categoryId' }],
      },
    });
  });

  it('rejects an inactive category', async () => {
    const category = mockStore.db().categories.find((item) => item.id === 5);
    if (category) {
      category.active = false;
    }

    await expect(create('user', { categoryId: 5 })).rejects.toMatchObject({
      status: 422,
      error: { code: 'CATEGORY_INACTIVE' },
    });
  });

  it('limits visibility by role', async () => {
    const own = await create('user', { categoryId: 3 });
    const other = await create('user2');

    expect(await ids('user')).toEqual([own.id]);
    expect(await ids('exec.net')).toEqual([own.id]);
    expect(await ids('exec.ws')).toEqual([]);
    expect(await ids('operator')).toHaveLength(2);
    await expect(list('analyst')).rejects.toMatchObject({ status: 403 });
    await expect(firstValueFrom(http.get(`/api/tickets/${other.id}`, as('user')))).rejects.toMatchObject({
      status: 403,
      error: { code: 'FORBIDDEN' },
    });
    await expect(firstValueFrom(http.get('/api/tickets/999', as('user')))).rejects.toMatchObject({
      status: 404,
      error: { code: 'NOT_FOUND' },
    });
  });

  it('filters the list', async () => {
    const printer = await create('user', { categoryId: 10 });
    const network = await create('user2', { title: 'Нет доступа к VPN', categoryId: 3 });
    const other = await create('user', { title: 'Прочий вопрос', description: 'Подскажите' });
    stored(network.id).status = 'RESOLVED';
    stored(other.id).status = 'CANCELLED';
    stored(printer.id).createdAt = new Date(2026, 0, 10, 12).toISOString();

    expect(await ids('operator', { status: ['RESOLVED', 'CANCELLED'], sortBy: 'id' })).toEqual([
      network.id,
      other.id,
    ]);
    expect(await ids('operator', { categoryId: 2 })).toEqual([printer.id]);
    expect(await ids('operator', { q: printer.number })).toEqual([printer.id]);
    expect(await ids('operator', { q: 'vpn доступа' })).toEqual([network.id]);
    expect(await ids('exec.ws', { mine: true })).toEqual([printer.id]);
    expect(await ids('operator', { unassigned: true })).toEqual([other.id]);
    expect(await ids('operator', { createdFrom: '2026-01-10', createdTo: '2026-01-10' })).toEqual([
      printer.id,
    ]);
  });

  it('filters by SLA state and counts tickets', async () => {
    const breached = await create('user', { categoryId: 3 });
    const warning = await create('user');
    const resolved = await create('user');
    stored(breached.id).resolutionDueAt = PAST;
    stored(warning.id).responseWarningAt = PAST;
    stored(resolved.id).status = 'RESOLVED';

    expect(await ids('operator', { sla: 'BREACHED' })).toEqual([breached.id]);
    expect(await ids('operator', { sla: 'WARNING' })).toEqual([warning.id]);
    const counters = await firstValueFrom(http.get<TicketCountersDto>('/api/tickets/counters', as('user')));
    expect(counters).toEqual({
      unassigned: 1,
      myActive: 2,
      awaitingRequester: 0,
      resolvedAwaitingConfirmation: 1,
      slaWarning: 1,
      slaBreached: 1,
    });
  });

  it('sorts by role defaults and paginates', async () => {
    const low = await create('user', { priority: 'LOW' });
    const newer = await create('user', { priority: 'HIGH' });
    const older = await create('user', { priority: 'HIGH' });
    stored(low.id).createdAt = '2026-01-01T10:00:00Z';
    stored(newer.id).createdAt = '2026-01-03T10:00:00Z';
    stored(older.id).createdAt = '2026-01-02T10:00:00Z';

    expect(await ids('operator')).toEqual([older.id, newer.id, low.id]);
    expect(await ids('user')).toEqual([newer.id, older.id, low.id]);
    expect(await ids('operator', { sortBy: 'id', sortDir: 'desc' })).toEqual([older.id, newer.id, low.id]);
    expect(await list('operator', { page: 1, size: 2 })).toMatchObject({
      content: [{ id: low.id }],
      page: 1,
      size: 2,
      totalElements: 3,
      totalPages: 2,
    });
    expect(await list('user2')).toMatchObject({ totalElements: 0, totalPages: 0 });
  });

  it('rejects a bad page size and sort field', async () => {
    await expect(list('operator', { size: 101 })).rejects.toMatchObject({
      status: 400,
      error: { code: 'VALIDATION_FAILED', errors: [{ field: 'size' }] },
    });
    await expect(firstValueFrom(http.get('/api/tickets?sortBy=title', as('operator')))).rejects.toMatchObject(
      { status: 400, error: { code: 'INVALID_SORT_FIELD' } },
    );
  });
});
