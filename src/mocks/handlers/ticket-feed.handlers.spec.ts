import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';

import type {
  AttachmentDto,
  CommentDto,
  StatusHistoryDto,
  TicketDto,
  TicketEventDto,
} from '@core/api/models';

import { issueToken } from '../auth/token';
import { hdMock } from '../control';
import { MockTicket, mockStore } from '../db';
import { mockBackendInterceptor } from '../mock-backend.interceptor';

describe('mock ticket feed handlers', () => {
  let http: HttpClient;
  let id: number;

  beforeEach(async () => {
    hdMock.reset(false);
    hdMock.setLatency(0, 0);
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withInterceptors([mockBackendInterceptor]))],
    });
    http = TestBed.inject(HttpClient);
    const body = { title: 'Нет сети', description: 'Пропал доступ', categoryId: 3 };
    id = (await firstValueFrom(http.post<TicketDto>('/api/tickets', body, as('user')))).id;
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

  function stored(): MockTicket {
    const ticket = mockStore.db().tickets.find((item) => item.id === id);
    if (!ticket) {
      throw new Error(`No ticket ${id}`);
    }
    return ticket;
  }

  function get<T>(username: string, resource: string): Promise<T> {
    return firstValueFrom(http.get<T>(`/api/tickets/${id}/${resource}`, as(username)));
  }

  function comment(username: string, body: string, internal = false): Promise<CommentDto> {
    return firstValueFrom(
      http.post<CommentDto>(`/api/tickets/${id}/comments`, { body, internal }, as(username)),
    );
  }

  it('hides internal comments and their attachments from the requester', async () => {
    await comment('operator', 'Публичный');
    const note = await comment('operator', 'Внутренний', true);
    const form = new FormData();
    form.append('files', new File(['log'], 'trace.log', { type: 'text/plain' }));
    form.append('commentId', String(note.id));
    const [attachment] = await firstValueFrom(
      http.post<AttachmentDto[]>(`/api/tickets/${id}/attachments`, form, as('operator')),
    );

    expect(attachment).toMatchObject({ commentId: note.id, internal: true });
    expect(await get<CommentDto[]>('user', 'comments')).toMatchObject([{ body: 'Публичный' }]);
    expect(await get<CommentDto[]>('exec.net', 'comments')).toMatchObject([
      { body: 'Публичный', attachments: [] },
      { body: 'Внутренний', attachments: [{ fileName: 'trace.log' }] },
    ]);
    expect(await get<AttachmentDto[]>('user', 'attachments')).toEqual([]);
    expect(await get<AttachmentDto[]>('operator', 'attachments')).toHaveLength(1);
    await expect(
      firstValueFrom(
        http.get(`/api/attachments/${attachment?.id}/content`, { ...as('user'), responseType: 'blob' }),
      ),
    ).rejects.toMatchObject({ status: 404 });
  });

  it('hides an internal comment referenced by the history from the requester', async () => {
    const note = await comment('operator', 'Внутренний', true);
    mockStore.db().history.push({
      id: 1,
      ticketId: id,
      fromStatus: 'NEW',
      toStatus: 'IN_PROGRESS',
      changedById: 2,
      changedAt: note.createdAt,
      commentId: note.id,
    });

    expect(await get<StatusHistoryDto[]>('user', 'history')).toMatchObject([
      { comment: null, commentId: null },
    ]);
    expect(await get<StatusHistoryDto[]>('operator', 'history')).toMatchObject([
      { comment: 'Внутренний', commentId: note.id },
    ]);
  });

  it('forbids an internal comment to the requester', async () => {
    await expect(comment('user', 'Секрет', true)).rejects.toMatchObject({
      status: 403,
      error: { code: 'FORBIDDEN' },
    });
  });

  it('returns the ticket to work after the requester reply', async () => {
    stored().status = 'AWAITING_REQUESTER';

    await comment('user', 'Отвечаю');

    expect(stored()).toMatchObject({ status: 'IN_PROGRESS', version: 1 });
    expect(await get<StatusHistoryDto[]>('user', 'history')).toMatchObject([
      { fromStatus: 'AWAITING_REQUESTER', toStatus: 'IN_PROGRESS', changedBy: { id: 7 }, commentId: null },
    ]);
  });

  it('records the first response only for staff', async () => {
    await comment('user', 'Есть новости?');
    expect(stored().firstResponseAt).toBeNull();

    await comment('exec.net', 'Смотрю');
    expect(stored().firstResponseAt).not.toBeNull();
  });

  it('validates the comment and rejects a closed ticket', async () => {
    await expect(comment('user', '  ')).rejects.toMatchObject({
      status: 400,
      error: { errors: [{ field: 'body', message: 'Введите текст' }] },
    });
    await expect(comment('user', 'а'.repeat(4001))).rejects.toMatchObject({
      status: 400,
      error: { errors: [{ field: 'body', message: 'Не более 4000 символов' }] },
    });

    stored().status = 'CLOSED';
    await expect(comment('user', 'Поздно')).rejects.toMatchObject({
      status: 422,
      error: { code: 'TICKET_CLOSED' },
    });
  });

  it('shows routing events to staff only', async () => {
    expect(await get<TicketEventDto[]>('operator', 'events')).toMatchObject([{ type: 'AUTO_ASSIGNED' }]);
    expect(await get<TicketEventDto[]>('user', 'events')).toEqual([]);
  });
});
