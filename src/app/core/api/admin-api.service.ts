import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Observable } from 'rxjs';

import type {
  AdminUserQuery,
  CalendarExceptionDto,
  CategoryUpsertRequest,
  EmailOutboxDto,
  EmailOutboxQuery,
  GroupUpsertRequest,
  NotificationTemplateDto,
  PasswordResetResponse,
  PriorityMatrixDto,
  SecurityEventDto,
  SecurityEventQuery,
  SettingsDto,
  TemplatePreviewResponse,
  TemplateUpdateRequest,
  UserCreateRequest,
  UserCreatedResponse,
  UserUpdateRequest,
  WorkScheduleDto,
} from './admin-models';
import { toHttpParams } from './http-params';
import type { CategoryDto, GroupDto, IsoDate, NotificationType, PageResponse, UserDto } from './models';

const BASE = '/api/admin';
const segment = (value: string | number): string => encodeURIComponent(value);

/** Используется только из ленивого кода администрирования. */
@Injectable({ providedIn: 'root' })
export class AdminApi {
  private readonly http = inject(HttpClient);

  users(query: AdminUserQuery): Observable<PageResponse<UserDto>> {
    return this.http.get<PageResponse<UserDto>>(`${BASE}/users`, { params: toHttpParams(query) });
  }

  user(id: number): Observable<UserDto> {
    return this.http.get<UserDto>(`${BASE}/users/${segment(id)}`);
  }

  createUser(request: UserCreateRequest): Observable<UserCreatedResponse> {
    return this.http.post<UserCreatedResponse>(`${BASE}/users`, request);
  }

  updateUser(id: number, request: UserUpdateRequest): Observable<UserDto> {
    return this.http.put<UserDto>(`${BASE}/users/${segment(id)}`, request);
  }

  resetPassword(id: number): Observable<PasswordResetResponse> {
    return this.http.post<PasswordResetResponse>(`${BASE}/users/${segment(id)}/reset-password`, {});
  }

  categories(): Observable<CategoryDto[]> {
    return this.http.get<CategoryDto[]>(`${BASE}/categories`);
  }

  createCategory(request: CategoryUpsertRequest): Observable<CategoryDto> {
    return this.http.post<CategoryDto>(`${BASE}/categories`, request);
  }

  updateCategory(id: number, request: CategoryUpsertRequest): Observable<CategoryDto> {
    return this.http.put<CategoryDto>(`${BASE}/categories/${segment(id)}`, request);
  }

  deleteCategory(id: number): Observable<void> {
    return this.http.delete<void>(`${BASE}/categories/${segment(id)}`);
  }

  groups(): Observable<GroupDto[]> {
    return this.http.get<GroupDto[]>(`${BASE}/groups`);
  }

  createGroup(request: GroupUpsertRequest): Observable<GroupDto> {
    return this.http.post<GroupDto>(`${BASE}/groups`, request);
  }

  updateGroup(id: number, request: GroupUpsertRequest): Observable<GroupDto> {
    return this.http.put<GroupDto>(`${BASE}/groups/${segment(id)}`, request);
  }

  deleteGroup(id: number): Observable<void> {
    return this.http.delete<void>(`${BASE}/groups/${segment(id)}`);
  }

  settings(): Observable<SettingsDto> {
    return this.http.get<SettingsDto>(`${BASE}/settings`);
  }

  updateSettings(dto: SettingsDto): Observable<SettingsDto> {
    return this.http.put<SettingsDto>(`${BASE}/settings`, dto);
  }

  priorityMatrix(): Observable<PriorityMatrixDto> {
    return this.http.get<PriorityMatrixDto>(`${BASE}/priority-matrix`);
  }

  updatePriorityMatrix(dto: PriorityMatrixDto): Observable<PriorityMatrixDto> {
    return this.http.put<PriorityMatrixDto>(`${BASE}/priority-matrix`, dto);
  }

  schedule(): Observable<WorkScheduleDto> {
    return this.http.get<WorkScheduleDto>(`${BASE}/calendar/schedule`);
  }

  updateSchedule(dto: WorkScheduleDto): Observable<WorkScheduleDto> {
    return this.http.put<WorkScheduleDto>(`${BASE}/calendar/schedule`, dto);
  }

  exceptions(year: number): Observable<CalendarExceptionDto[]> {
    return this.http.get<CalendarExceptionDto[]>(`${BASE}/calendar/exceptions`, {
      params: toHttpParams({ year }),
    });
  }

  putException(dto: CalendarExceptionDto): Observable<CalendarExceptionDto> {
    return this.http.put<CalendarExceptionDto>(`${BASE}/calendar/exceptions/${segment(dto.date)}`, dto);
  }

  deleteException(date: IsoDate): Observable<void> {
    return this.http.delete<void>(`${BASE}/calendar/exceptions/${segment(date)}`);
  }

  templates(): Observable<NotificationTemplateDto[]> {
    return this.http.get<NotificationTemplateDto[]>(`${BASE}/notification-templates`);
  }

  updateTemplate(
    code: NotificationType,
    request: TemplateUpdateRequest,
  ): Observable<NotificationTemplateDto> {
    return this.http.put<NotificationTemplateDto>(`${BASE}/notification-templates/${segment(code)}`, request);
  }

  previewTemplate(
    code: NotificationType,
    request: TemplateUpdateRequest,
  ): Observable<TemplatePreviewResponse> {
    return this.http.post<TemplatePreviewResponse>(
      `${BASE}/notification-templates/${segment(code)}/preview`,
      request,
    );
  }

  securityEvents(query: SecurityEventQuery): Observable<PageResponse<SecurityEventDto>> {
    return this.http.get<PageResponse<SecurityEventDto>>(`${BASE}/security-events`, {
      params: toHttpParams(query),
    });
  }

  emailOutbox(query: EmailOutboxQuery): Observable<PageResponse<EmailOutboxDto>> {
    return this.http.get<PageResponse<EmailOutboxDto>>(`${BASE}/email-outbox`, {
      params: toHttpParams(query),
    });
  }

  retryEmail(id: number): Observable<void> {
    return this.http.post<void>(`${BASE}/email-outbox/${segment(id)}/retry`, {});
  }
}
