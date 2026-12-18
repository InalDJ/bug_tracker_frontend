import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Observable } from 'rxjs';

import { toHttpParams } from './http-params';
import type { NotificationDto, NotificationListQuery, PageResponse, UnreadCountDto } from './models';

const URL = '/api/notifications';

@Injectable({ providedIn: 'root' })
export class NotificationsApi {
  private readonly http = inject(HttpClient);

  list(q: NotificationListQuery): Observable<PageResponse<NotificationDto>> {
    const { unreadOnly, ...paging } = q;
    const params = toHttpParams(unreadOnly ? { ...paging, unreadOnly } : paging);
    return this.http.get<PageResponse<NotificationDto>>(URL, { params });
  }

  unreadCount(): Observable<UnreadCountDto> {
    return this.http.get<UnreadCountDto>(`${URL}/unread-count`);
  }

  markRead(id: number): Observable<void> {
    return this.http.post<void>(`${URL}/${id}/read`, null);
  }

  markAllRead(): Observable<void> {
    return this.http.post<void>(`${URL}/read-all`, null);
  }
}
