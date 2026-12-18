import type {
  ImpactLevel,
  IsoDate,
  IsoDateTime,
  NotificationType,
  TicketPriority,
  UserDto,
  UserRole,
} from './models';

export type IsoTime = string; // 'HH:mm'
export interface UserCreateRequest {
  username: string;
  fullName: string;
  email: string;
  role: UserRole;
  password?: string;
  groupIds: number[];
}
export interface UserUpdateRequest {
  fullName: string;
  email: string;
  role: UserRole;
  active: boolean;
  groupIds: number[];
}
export interface UserCreatedResponse {
  user: UserDto;
  temporaryPassword: string | null;
}
export interface PasswordResetResponse {
  temporaryPassword: string;
}
export interface CategoryUpsertRequest {
  name: string;
  parentId: number | null;
  slaResponseMinutes: number | null;
  slaResolutionMinutes: number | null;
  defaultPriority: TicketPriority | null;
  active: boolean;
}
export interface GroupUpsertRequest {
  name: string;
  memberIds: number[];
  categoryIds: number[];
}
export interface SettingsDto {
  slaWarningThresholdPercent: number;
  slaDefaultResponseMinutes: number;
  slaDefaultResolutionMinutes: number;
  priorityFactors: Record<TicketPriority, number>;
  autoCloseWorkingDays: number;
  maxAssignmentsPerExecutor: number;
  readonly timezone: string;
}
export interface PriorityMatrixEntry {
  impact: ImpactLevel;
  urgency: ImpactLevel;
  priority: TicketPriority;
}
export interface PriorityMatrixDto {
  entries: PriorityMatrixEntry[]; // ровно 9
}
export interface WorkDayDto {
  dayOfWeek: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  working: boolean;
  startTime: IsoTime | null;
  endTime: IsoTime | null;
  breakStart: IsoTime | null;
  breakEnd: IsoTime | null;
}
export interface WorkScheduleDto {
  days: WorkDayDto[]; // ровно 7
}
export interface CalendarExceptionDto {
  date: IsoDate;
  working: boolean;
  startTime: IsoTime | null;
  endTime: IsoTime | null;
  breakStart: IsoTime | null;
  breakEnd: IsoTime | null;
  description: string | null;
}
export interface NotificationTemplateDto {
  code: NotificationType;
  name: string;
  subject: string;
  body: string;
  enabled: boolean;
  variables: string[];
  updatedAt: IsoDateTime;
}
export interface TemplateUpdateRequest {
  subject: string;
  body: string;
  enabled: boolean;
}
export interface TemplatePreviewResponse {
  subject: string;
  body: string;
}
export type SecurityEventType =
  | 'LOGIN_SUCCESS'
  | 'LOGIN_FAILURE'
  | 'LOGIN_LOCKED'
  | 'ACCESS_DENIED'
  | 'TOKEN_REJECTED'
  | 'PASSWORD_CHANGED'
  | 'PASSWORD_RESET'
  | 'USER_CREATED'
  | 'USER_UPDATED'
  | 'SETTINGS_CHANGED';
export interface SecurityEventDto {
  id: number;
  type: SecurityEventType;
  username: string | null;
  ip: string | null;
  method: string | null;
  path: string | null;
  details: string | null;
  createdAt: IsoDateTime;
}
export type EmailStatus = 'PENDING' | 'SENT' | 'FAILED';
export interface EmailOutboxDto {
  id: number;
  recipientEmail: string;
  subject: string;
  status: EmailStatus;
  attempts: number;
  lastError: string | null;
  createdAt: IsoDateTime;
  sentAt: IsoDateTime | null;
}
export interface AdminUserQuery {
  q?: string;
  role?: UserRole;
  active?: boolean;
  page?: number;
  size?: number;
}
export interface SecurityEventQuery {
  type?: SecurityEventType;
  from?: IsoDate;
  to?: IsoDate;
  q?: string;
  page?: number;
  size?: number;
}
export interface EmailOutboxQuery {
  status?: EmailStatus;
  page?: number;
  size?: number;
}
