import { HttpClient, HttpEventType, provideHttpClient, withInterceptors } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom, toArray } from 'rxjs';

import type { AttachmentDto, CommentDto, TicketDto } from '@core/api/models';

import { issueToken } from '../auth/token';
import { hdMock } from '../control';
import { mockStore } from '../db';
import { mockBackendInterceptor } from '../mock-backend.interceptor';

describe('mock attachment handlers', () => {
  let http: HttpClient;
  let id: number;

  beforeEach(async () => {
    hdMock.reset(false);
    hdMock.setLatency(0, 0);
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withInterceptors([mockBackendInterceptor]))],
    });
    http = TestBed.inject(HttpClient);
    const body = { title: 'Не печатает принтер', description: 'Полосы на листе' };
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

  function form(...files: File[]): FormData {
    const data = new FormData();
    for (const file of files) {
      data.append('files', file);
    }
    return data;
  }

  function file(name: string, type = 'text/plain'): File {
    return new File(['content'], name, { type });
  }

  function upload(data: FormData): Promise<AttachmentDto[]> {
    return firstValueFrom(http.post<AttachmentDto[]>(`/api/tickets/${id}/attachments`, data, as('user')));
  }

  function content(attachmentId: number, username = 'user', query = '') {
    return firstValueFrom(
      http.get(`/api/attachments/${attachmentId}/content${query}`, {
        ...as(username),
        observe: 'response',
        responseType: 'blob',
      }),
    );
  }

  it('reports upload progress and then answers 201', async () => {
    const events = await firstValueFrom(
      http
        .post<AttachmentDto[]>(`/api/tickets/${id}/attachments`, form(file('a.txt'), file('b.log')), {
          ...as('user'),
          reportProgress: true,
          observe: 'events',
        })
        .pipe(toArray()),
    );

    expect(events.map((event) => event.type)).toEqual([
      HttpEventType.Sent,
      HttpEventType.UploadProgress,
      HttpEventType.UploadProgress,
      HttpEventType.UploadProgress,
      HttpEventType.UploadProgress,
      HttpEventType.Response,
    ]);
    expect(events.at(-1)).toMatchObject({
      status: 201,
      body: [{ fileName: 'a.txt' }, { fileName: 'b.log' }],
    });
    expect(mockStore.db().events.filter((event) => event.type === 'ATTACHMENT_ADDED')).toHaveLength(2);
  });

  it('rejects too many files', async () => {
    const files = Array.from({ length: 6 }, (_, index) => file(`${index}.txt`));

    await expect(upload(form(...files))).rejects.toMatchObject({
      status: 400,
      error: { errors: [{ field: 'files' }] },
    });
  });

  it('rejects a file over 10 MiB', async () => {
    const big = new File([new Uint8Array(11 * 1024 * 1024)], 'big.txt');

    await expect(upload(form(big))).rejects.toMatchObject({
      status: 413,
      error: { code: 'ATTACHMENT_TOO_LARGE' },
    });
  });

  it('rejects a forbidden extension', async () => {
    await expect(upload(form(file('virus.exe')))).rejects.toMatchObject({
      status: 415,
      error: { code: 'ATTACHMENT_TYPE_NOT_ALLOWED' },
    });
  });

  it('rejects an unknown comment', async () => {
    const data = form(file('a.txt'));
    data.append('commentId', '999');

    await expect(upload(data)).rejects.toMatchObject({
      status: 400,
      error: { errors: [{ field: 'commentId' }] },
    });
  });

  it('does not let the requester attach files to an internal comment', async () => {
    const note = await firstValueFrom(
      http.post<CommentDto>(
        `/api/tickets/${id}/comments`,
        { body: 'Внутренний', internal: true },
        as('operator'),
      ),
    );
    const data = form(file('a.txt'));
    data.append('commentId', String(note.id));

    await expect(upload(data)).rejects.toMatchObject({
      status: 400,
      error: { errors: [{ field: 'commentId' }] },
    });
    expect(mockStore.db().attachments).toEqual([]);
  });

  it('returns the stored content with download headers, inline only for images', async () => {
    const [text, image] = await upload(form(file('отчет.txt'), file('shot.png', 'image/png')));

    const download = await content(text?.id ?? 0, 'user', '?inline=true');
    expect(download.body).toBe(mockStore.db().attachments[0]?.content);
    expect(download.headers.get('Content-Type')).toBe('text/plain');
    expect(download.headers.get('Content-Disposition')).toBe(
      `attachment; filename*=UTF-8''${encodeURIComponent('отчет.txt')}`,
    );
    const preview = await content(image?.id ?? 0, 'user', '?inline=true');
    expect(preview.headers.get('Content-Disposition')).toBe("inline; filename*=UTF-8''shot.png");
    const saved = await content(image?.id ?? 0);
    expect(saved.headers.get('Content-Disposition')).toBe("attachment; filename*=UTF-8''shot.png");
  });

  function remove(attachmentId: number, username = 'user') {
    return firstValueFrom(
      http.delete(`/api/attachments/${attachmentId}`, { ...as(username), observe: 'response' }),
    );
  }

  async function uploadAs(username: string, data = form(file('a.txt'))): Promise<number> {
    const [attachment] = await firstValueFrom(
      http.post<AttachmentDto[]>(`/api/tickets/${id}/attachments`, data, as(username)),
    );
    return attachment?.id ?? 0;
  }

  it('deletes an own attachment', async () => {
    const attachmentId = await uploadAs('user');

    expect((await remove(attachmentId)).status).toBe(204);
    expect(
      await firstValueFrom(http.get<AttachmentDto[]>(`/api/tickets/${id}/attachments`, as('user'))),
    ).toEqual([]);
  });

  it("forbids the requester to delete someone else's attachment", async () => {
    const attachmentId = await uploadAs('operator');

    await expect(remove(attachmentId)).rejects.toMatchObject({ status: 403 });
  });

  it('lets the admin delete any attachment', async () => {
    const attachmentId = await uploadAs('user');

    expect((await remove(attachmentId, 'admin')).status).toBe(204);
    expect(mockStore.db().attachments).toEqual([]);
  });

  it('does not delete from a closed ticket', async () => {
    const attachmentId = await uploadAs('user');
    mockStore.db().tickets.find((ticket) => ticket.id === id)!.status = 'CLOSED';

    await expect(remove(attachmentId)).rejects.toMatchObject({
      status: 422,
      error: { code: 'TICKET_CLOSED' },
    });
  });

  it('hides an internal attachment from the requester on delete', async () => {
    const note = await firstValueFrom(
      http.post<CommentDto>(
        `/api/tickets/${id}/comments`,
        { body: 'Внутренний', internal: true },
        as('operator'),
      ),
    );
    const data = form(file('a.txt'));
    data.append('commentId', String(note.id));
    const attachmentId = await uploadAs('operator', data);

    await expect(remove(attachmentId)).rejects.toMatchObject({ status: 404 });
  });

  it('protects the content of invisible and missing attachments', async () => {
    const [attachment] = await upload(form(file('a.txt')));

    await expect(content(attachment?.id ?? 0, 'user2')).rejects.toMatchObject({ status: 403 });
    await expect(content(999)).rejects.toMatchObject({ status: 404 });
  });
});
