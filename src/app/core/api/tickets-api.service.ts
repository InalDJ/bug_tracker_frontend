import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Observable } from 'rxjs';

import { toHttpParams } from './http-params';
import type {
  AssignRequest,
  ChangeStatusRequest,
  ClassificationRequest,
  CommentCreateRequest,
  CommentDto,
  EscalateRequest,
  PageResponse,
  RatingRequest,
  StatusHistoryDto,
  TicketCountersDto,
  TicketCreateRequest,
  TicketDto,
  TicketEventDto,
  TicketListQuery,
  TicketSummaryDto,
} from './models';
import { type RequestOptions, requestContext } from './request-options';

@Injectable({ providedIn: 'root' })
export class TicketsApi {
  private readonly http = inject(HttpClient);

  list(q: TicketListQuery): Observable<PageResponse<TicketSummaryDto>> {
    return this.http.get<PageResponse<TicketSummaryDto>>('/api/tickets', {
      params: toHttpParams(q),
    });
  }

  counters(): Observable<TicketCountersDto> {
    return this.http.get<TicketCountersDto>('/api/tickets/counters');
  }

  get(id: number, opts?: RequestOptions): Observable<TicketDto> {
    return this.http.get<TicketDto>(`/api/tickets/${id}`, { context: requestContext(opts) });
  }

  create(body: TicketCreateRequest): Observable<TicketDto> {
    return this.http.post<TicketDto>('/api/tickets', body);
  }

  comments(id: number, opts?: RequestOptions): Observable<CommentDto[]> {
    return this.http.get<CommentDto[]>(`/api/tickets/${id}/comments`, {
      context: requestContext(opts),
    });
  }

  addComment(id: number, body: CommentCreateRequest): Observable<CommentDto> {
    return this.http.post<CommentDto>(`/api/tickets/${id}/comments`, body);
  }

  history(id: number, opts?: RequestOptions): Observable<StatusHistoryDto[]> {
    return this.http.get<StatusHistoryDto[]>(`/api/tickets/${id}/history`, {
      context: requestContext(opts),
    });
  }

  events(id: number, opts?: RequestOptions): Observable<TicketEventDto[]> {
    return this.http.get<TicketEventDto[]>(`/api/tickets/${id}/events`, {
      context: requestContext(opts),
    });
  }

  changeStatus(id: number, body: ChangeStatusRequest, opts?: RequestOptions): Observable<TicketDto> {
    return this.http.patch<TicketDto>(`/api/tickets/${id}/status`, body, {
      context: requestContext(opts),
    });
  }

  assign(id: number, body: AssignRequest, opts?: RequestOptions): Observable<TicketDto> {
    return this.http.patch<TicketDto>(`/api/tickets/${id}/assignee`, body, {
      context: requestContext(opts),
    });
  }

  classify(id: number, body: ClassificationRequest, opts?: RequestOptions): Observable<TicketDto> {
    return this.http.patch<TicketDto>(`/api/tickets/${id}/classification`, body, {
      context: requestContext(opts),
    });
  }

  escalate(id: number, body: EscalateRequest, opts?: RequestOptions): Observable<TicketDto> {
    return this.http.post<TicketDto>(`/api/tickets/${id}/escalate`, body, {
      context: requestContext(opts),
    });
  }

  rate(id: number, body: RatingRequest, opts?: RequestOptions): Observable<TicketDto> {
    return this.http.post<TicketDto>(`/api/tickets/${id}/rating`, body, {
      context: requestContext(opts),
    });
  }
}
