import { HttpClient, type HttpEvent } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Observable } from 'rxjs';

import { toHttpParams } from './http-params';
import type { AttachmentDto } from './models';
import { type RequestOptions, requestContext } from './request-options';

@Injectable({ providedIn: 'root' })
export class AttachmentsApi {
  private readonly http = inject(HttpClient);

  list(ticketId: number, opts?: RequestOptions): Observable<AttachmentDto[]> {
    return this.http.get<AttachmentDto[]>(`/api/tickets/${ticketId}/attachments`, {
      context: requestContext(opts),
    });
  }

  delete(id: number, opts?: RequestOptions): Observable<void> {
    return this.http.delete<void>(`/api/attachments/${id}`, { context: requestContext(opts) });
  }

  content(id: number, inline = false): Observable<Blob> {
    return this.http.get(`/api/attachments/${id}/content`, {
      responseType: 'blob',
      params: toHttpParams({ inline: inline || undefined }),
    });
  }

  upload(
    ticketId: number,
    files: readonly File[],
    commentId?: number,
  ): Observable<HttpEvent<AttachmentDto[]>> {
    const form = new FormData();
    for (const file of files) {
      form.append('files', file, file.name);
    }
    if (commentId !== undefined) {
      form.append('commentId', String(commentId));
    }
    return this.http.post<AttachmentDto[]>(`/api/tickets/${ticketId}/attachments`, form, {
      reportProgress: true,
      observe: 'events',
    });
  }
}
