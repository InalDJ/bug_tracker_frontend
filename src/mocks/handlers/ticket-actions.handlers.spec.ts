import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';

import type { CommentDto, TicketDto, TicketEventDto } from '@core/api/models';

import { issueToken } from '../auth/token';
import { hdMock } from '../control';
import { MockTicket, mockStore } from '../db';
import { mockBackendInterceptor } from '../mock-backend.interceptor';
import { slaDeadlines } from '../rules/sla';
import type { MockUser } from '../seed/users';
import { toIsoDateTime } from '../time';

describe('mock ticket action handlers', () => {
  let http: HttpClient;
  let id: number;

  beforeEach(async () => {
    hdMock.reset(false);
    hdMock.setLatency(0, 0);
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withInterceptors([mockBackendInterceptor]))],
    });
    http = TestBed.inject(HttpClient);
    id = await create(3);
  });

  afterEach(() => {
    hdMock.setLatency(150, 400);
  });

  function user(username: string): MockUser {
    const found = mockStore.db().users.find((candidate) => candidate.username === username);
    if (!found) {
      throw new Error(`No user "${username}" in the seed`);
    }
    return found;
  }

  function as(username: string): { headers: Record<string, string> } {
    return { headers: { Authorization: `Bearer ${issueToken(user(username), new Date()).accessToken}` } };
  }

  async function create(categoryId?: number): Promise<number> {
    const body = { title: 'Нет сети', description: 'Пропал доступ', categoryId };
    return (await firstValueFrom(http.post<TicketDto>('/api/tickets', body, as('user')))).id;
  }

  function stored(): MockTicket {
    const ticket = mockStore.db().tickets.find((item) => item.id === id);
    if (!ticket) {
      throw new Error(`No ticket ${id}`);
    }
    return ticket;
  }

  function patch(username: string, resource: string, body: object): Promise<TicketDto> {
    return firstValueFrom(http.patch<TicketDto>(`/api/tickets/${id}/${resource}`, body, as(username)));
  }

  function post(username: string, resource: string, body: object): Promise<TicketDto> {
    return firstValueFrom(http.post<TicketDto>(`/api/tickets/${id}/${resource}`, body, as(username)));
  }

  function get<T>(username: string, resource: string): Promise<T> {
    return firstValueFrom(http.get<T>(`/api/tickets/${id}/${resource}`, as(username)));
  }

  describe('status', () => {
    it('rejects a stale version', async () => {
      await expect(patch('operator', 'status', { status: 'IN_PROGRESS', version: 99 })).rejects.toMatchObject(
        { status: 409, error: { code: 'VERSION_CONFLICT' } },
      );
      expect(stored().status).toBe('NEW');
    });

    it('accepts a request without a version', async () => {
      expect(await patch('operator', 'status', { status: 'IN_PROGRESS' })).toMatchObject({
        status: 'IN_PROGRESS',
        version: 1,
      });
    });
  });

  describe('assignee', () => {
    it('lets an executor hand the ticket over and lose access', async () => {
      const executor = user('exec.net');
      const db = mockStore.db();
      const colleague = db.users.find((u) => u.role === 'EXECUTOR' && u.active && u.id !== executor.id)!;
      const group = db.groups.find((g) => !executor.groupIds.includes(g.id))!;

      await patch('exec.net', 'assignee', { assigneeId: colleague.id, groupId: group.id });

      await expect(firstValueFrom(http.get(`/api/tickets/${id}`, as('exec.net')))).rejects.toMatchObject({
        status: 403,
      });
      const types = (await get<TicketEventDto[]>('operator', 'events')).map((event) => event.type);
      expect(types).toContain('ASSIGNEE_CHANGED');
      expect(types).toContain('GROUP_CHANGED');
    });

    it('does not accept an admin as the assignee', async () => {
      await expect(
        patch('operator', 'assignee', { assigneeId: user('admin').id, groupId: null }),
      ).rejects.toMatchObject({ status: 422, error: { code: 'INVALID_ASSIGNEE' } });
    });
  });

  describe('classification', () => {
    it('takes the priority from the matrix, and a manual priority clears impact and urgency', async () => {
      const entry = mockStore.db().matrix.at(-1)!;
      const { impact, urgency, priority } = entry;

      expect(await patch('operator', 'classification', { categoryId: 3, impact, urgency })).toMatchObject({
        impact,
        urgency,
        priority,
      });
      expect(await patch('operator', 'classification', { categoryId: 3, priority })).toMatchObject({
        impact: null,
        urgency: null,
        priority,
      });
    });

    it('rejects a priority together with impact and urgency', async () => {
      const { impact, urgency, priority } = mockStore.db().matrix[0]!;

      await expect(
        patch('operator', 'classification', { categoryId: 3, priority, impact, urgency }),
      ).rejects.toMatchObject({ status: 400, error: { errors: [{ field: 'priority' }] } });
    });

    it('routes a new unassigned ticket and recomputes the SLA deadlines', async () => {
      id = await create();
      stored().createdAt = toIsoDateTime(new Date(2026, 0, 12, 10, 0));

      await patch('operator', 'classification', { categoryId: 3 });

      const db = mockStore.db();
      const ticket = stored();
      expect(ticket.assigneeId).not.toBeNull();
      expect(db.events.find((e) => e.ticketId === id && e.type === 'AUTO_ASSIGNED')?.createdAt).toBe(
        ticket.updatedAt,
      );
      expect(ticket).toMatchObject(slaDeadlines(db, new Date(ticket.createdAt), 3, ticket.priority));
    });

    it('is forbidden to an executor', async () => {
      await expect(patch('exec.net', 'classification', { categoryId: null })).rejects.toMatchObject({
        status: 403,
      });
    });
  });

  describe('escalation', () => {
    it.each(['user', 'operator'])('is forbidden to %s', async (username) => {
      await expect(post(username, 'escalate', { comment: 'Срочно' })).rejects.toMatchObject({
        status: 403,
      });
    });

    it('hides the comment and the event from the requester', async () => {
      await post('admin', 'escalate', { comment: 'Срочно' });

      expect(await get<CommentDto[]>('user', 'comments')).toEqual([]);
      expect(await get<CommentDto[]>('admin', 'comments')).toMatchObject([
        { body: 'Срочно', internal: true },
      ]);
      expect(await get<TicketEventDto[]>('user', 'events')).toEqual([]);
      expect((await get<TicketEventDto[]>('admin', 'events')).map((e) => e.type)).toContain('ESCALATED');
    });

    it('rejects a closed ticket', async () => {
      stored().status = 'CLOSED';

      await expect(post('admin', 'escalate', { comment: 'Срочно' })).rejects.toMatchObject({
        status: 422,
        error: { code: 'TICKET_CLOSED' },
      });
    });
  });

  describe('rating', () => {
    it('rates a closed ticket once', async () => {
      stored().status = 'CLOSED';

      expect(await post('user', 'rating', { score: 5 })).toMatchObject({
        rating: { score: 5, comment: null },
      });
      await expect(post('user', 'rating', { score: 4 })).rejects.toMatchObject({
        status: 409,
        error: { code: 'ALREADY_RATED' },
      });
    });

    it('rejects a ticket that is not closed', async () => {
      await expect(post('user', 'rating', { score: 5 })).rejects.toMatchObject({
        status: 422,
        error: { code: 'TICKET_NOT_CLOSED' },
      });
    });

    it('validates the score', async () => {
      stored().status = 'CLOSED';

      await expect(post('user', 'rating', { score: 6 })).rejects.toMatchObject({
        status: 400,
        error: { errors: [{ field: 'score' }] },
      });
    });

    it('is forbidden to an operator', async () => {
      stored().status = 'CLOSED';

      await expect(post('operator', 'rating', { score: 5 })).rejects.toMatchObject({ status: 403 });
    });
  });
});
