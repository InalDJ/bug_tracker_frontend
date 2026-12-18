export type UserRole = 'REQUESTER' | 'OPERATOR' | 'EXECUTOR' | 'ANALYST' | 'ADMIN';
export type TicketStatus = 'NEW' | 'IN_PROGRESS' | 'AWAITING_REQUESTER' | 'RESOLVED' | 'CLOSED' | 'CANCELLED';
export type TicketPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type ImpactLevel = 'LOW' | 'MEDIUM' | 'HIGH';
export type SlaState = 'OK' | 'WARNING' | 'BREACHED' | 'MET' | 'NOT_APPLICABLE';
export type SlaTarget = 'RESPONSE' | 'RESOLUTION';
export type ReportGranularity = 'DAY' | 'WEEK' | 'MONTH';
export type TicketEventType =
  | 'AUTO_ASSIGNED'
  | 'ROUTING_FAILED'
  | 'ASSIGNEE_CHANGED'
  | 'GROUP_CHANGED'
  | 'CATEGORY_CHANGED'
  | 'PRIORITY_CHANGED'
  | 'SLA_WARNING'
  | 'SLA_BREACHED'
  | 'ATTACHMENT_ADDED'
  | 'RATED'
  | 'ESCALATED';
export type IsoDateTime = string; // '2026-06-09T20:48:00Z'
export type IsoDate = string; // '2026-06-09'

export type ApiErrorCode =
  | 'VALIDATION_FAILED'
  | 'INVALID_SORT_FIELD'
  | 'MALFORMED_REQUEST'
  | 'UNAUTHORIZED'
  | 'TOKEN_EXPIRED'
  | 'INVALID_CREDENTIALS'
  | 'FORBIDDEN'
  | 'PASSWORD_CHANGE_REQUIRED'
  | 'NOT_FOUND'
  | 'VERSION_CONFLICT'
  | 'USERNAME_TAKEN'
  | 'EMAIL_TAKEN'
  | 'CATEGORY_NAME_TAKEN'
  | 'GROUP_NAME_TAKEN'
  | 'CATEGORY_IN_USE'
  | 'GROUP_IN_USE'
  | 'LAST_ADMIN'
  | 'ALREADY_RATED'
  | 'ATTACHMENT_TOO_LARGE'
  | 'ATTACHMENT_TYPE_NOT_ALLOWED'
  | 'INVALID_STATUS_TRANSITION'
  | 'RESOLUTION_REQUIRED'
  | 'COMMENT_REQUIRED'
  | 'TICKET_CLOSED'
  | 'TICKET_NOT_CLOSED'
  | 'INVALID_ASSIGNEE'
  | 'CATEGORY_INACTIVE'
  | 'CATEGORY_DEPTH_EXCEEDED'
  | 'UNKNOWN_TEMPLATE_VARIABLE'
  | 'INVALID_CURRENT_PASSWORD'
  | 'MEMBER_NOT_EXECUTOR'
  | 'SCHEDULE_NO_WORKING_DAYS'
  | 'TOO_MANY_ATTEMPTS'
  | 'INTERNAL_ERROR'
  | 'NETWORK_ERROR'
  | 'SERVICE_UNAVAILABLE';

export interface PageResponse<T> {
  content: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
}
export interface ApiProblem {
  type?: string;
  title: string;
  status: number;
  detail: string;
  instance?: string;
  code: string;
  errors?: { field: string; message: string }[];
  traceId?: string;
}

export interface UserShortDto {
  id: number;
  fullName: string;
  role: UserRole;
}
export interface GroupRefDto {
  id: number;
  name: string;
}
export interface UserDto {
  id: number;
  username: string;
  fullName: string;
  email: string;
  role: UserRole;
  active: boolean;
  mustChangePassword: boolean;
  createdAt: IsoDateTime;
  lastLoginAt: IsoDateTime | null;
  groups: GroupRefDto[];
}
export interface UserLookupDto {
  id: number;
  fullName: string;
  role: UserRole;
  groupIds: number[];
}
export interface LoginRequest {
  username: string;
  password: string;
}
export interface LoginResponse {
  accessToken: string;
  tokenType: 'Bearer';
  expiresAt: IsoDateTime;
  user: UserDto;
}
export interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
}

export interface CategoryRefDto {
  id: number;
  name: string;
  parentId: number | null;
  parentName: string | null;
}
export interface CategoryDto {
  id: number;
  name: string;
  parentId: number | null;
  active: boolean;
  slaResponseMinutes: number | null;
  slaResolutionMinutes: number | null;
  effectiveSlaResponseMinutes: number;
  effectiveSlaResolutionMinutes: number;
  defaultPriority: TicketPriority | null;
  groupIds: number[];
  children: CategoryDto[];
}
export interface GroupDto {
  id: number;
  name: string;
  members: UserShortDto[];
  categoryIds: number[];
}

export interface SlaBriefDto {
  state: SlaState;
  activeTarget: SlaTarget | null;
  activeDueAt: IsoDateTime | null;
}
export interface SlaInfoDto extends SlaBriefDto {
  responseDueAt: IsoDateTime;
  resolutionDueAt: IsoDateTime;
  firstResponseAt: IsoDateTime | null;
  responseBreachedAt: IsoDateTime | null;
  resolutionBreachedAt: IsoDateTime | null;
}
export interface TicketSummaryDto {
  id: number;
  number: string;
  title: string;
  status: TicketStatus;
  priority: TicketPriority;
  category: CategoryRefDto | null;
  requester: UserShortDto;
  assignee: UserShortDto | null;
  group: GroupRefDto | null;
  createdAt: IsoDateTime;
  updatedAt: IsoDateTime;
  sla: SlaBriefDto;
}
export interface TicketPermissionsDto {
  canComment: boolean;
  canCommentInternal: boolean;
  canAssign: boolean;
  canClassify: boolean;
  canRate: boolean;
  canAttach: boolean;
  canEscalate: boolean;
}
export interface EscalateRequest {
  comment: string;
  version?: number;
}
export interface RatingDto {
  score: number;
  comment: string | null;
  ratedAt: IsoDateTime;
}
export interface TicketDto {
  id: number;
  number: string;
  title: string;
  description: string;
  status: TicketStatus;
  priority: TicketPriority;
  impact: ImpactLevel | null;
  urgency: ImpactLevel | null;
  category: CategoryRefDto | null;
  requester: UserShortDto;
  assignee: UserShortDto | null;
  group: GroupRefDto | null;
  resolution: string | null;
  createdAt: IsoDateTime;
  updatedAt: IsoDateTime;
  resolvedAt: IsoDateTime | null;
  closedAt: IsoDateTime | null;
  autoCloseAt: IsoDateTime | null;
  sla: SlaInfoDto;
  rating: RatingDto | null;
  allowedTransitions: TicketStatus[];
  permissions: TicketPermissionsDto;
  version: number;
}
export interface TicketCreateRequest {
  title: string;
  description: string;
  categoryId?: number;
  priority?: TicketPriority;
}
export interface ChangeStatusRequest {
  status: TicketStatus;
  comment?: string;
  resolution?: string;
  version?: number;
}
export interface AssignRequest {
  assigneeId: number | null;
  groupId: number | null;
  version?: number;
}
export interface ClassificationRequest {
  categoryId: number | null;
  priority?: TicketPriority;
  impact?: ImpactLevel;
  urgency?: ImpactLevel;
  version?: number;
}
export interface CommentCreateRequest {
  body: string;
  internal: boolean;
}
export interface AttachmentDto {
  id: number;
  ticketId: number;
  commentId: number | null;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  internal: boolean;
  uploadedBy: UserShortDto;
  createdAt: IsoDateTime;
  canDelete: boolean;
}
export interface CommentDto {
  id: number;
  ticketId: number;
  author: UserShortDto;
  body: string;
  internal: boolean;
  createdAt: IsoDateTime;
  attachments: AttachmentDto[];
}
export interface StatusHistoryDto {
  id: number;
  fromStatus: TicketStatus;
  toStatus: TicketStatus;
  changedBy: UserShortDto | null;
  changedAt: IsoDateTime;
  comment: string | null;
  commentId: number | null;
}
export interface TicketEventDto {
  id: number;
  type: TicketEventType;
  actor: UserShortDto | null;
  oldValue: string | null;
  newValue: string | null;
  createdAt: IsoDateTime;
}
export interface RatingRequest {
  score: number;
  comment?: string;
}
export interface TicketCountersDto {
  unassigned: number;
  myActive: number;
  awaitingRequester: number;
  resolvedAwaitingConfirmation: number;
  slaWarning: number;
  slaBreached: number;
}
export interface TicketListQuery {
  status?: TicketStatus[];
  priority?: TicketPriority[];
  categoryId?: number;
  assigneeId?: number;
  unassigned?: boolean;
  groupId?: number;
  createdFrom?: IsoDate;
  createdTo?: IsoDate;
  q?: string;
  mine?: boolean;
  sla?: 'OK' | 'WARNING' | 'BREACHED';
  page?: number;
  size?: number;
  sortBy?: 'id' | 'createdAt' | 'priority' | 'status' | 'updatedAt' | 'resolutionDueAt';
  sortDir?: 'asc' | 'desc';
}
export interface NotificationListQuery {
  unreadOnly?: boolean;
  page?: number;
  size?: number;
}

export type NotificationType =
  | 'TICKET_CREATED_REQUESTER'
  | 'TICKET_CREATED_OPERATOR'
  | 'TICKET_ASSIGNED_EXECUTOR'
  | 'TICKET_STATUS_CHANGED_REQUESTER'
  | 'TICKET_RESOLVED_REQUESTER'
  | 'TICKET_CLOSED_REQUESTER'
  | 'TICKET_COMMENT_REQUESTER'
  | 'TICKET_COMMENT_STAFF'
  | 'TICKET_REOPENED_STAFF'
  | 'TICKET_ESCALATED'
  | 'SLA_WARNING'
  | 'SLA_BREACHED'
  | 'SLA_DIGEST_OPERATOR';
export interface NotificationDto {
  id: number;
  type: NotificationType;
  title: string;
  body: string;
  ticketId: number | null;
  ticketNumber: string | null;
  createdAt: IsoDateTime;
  readAt: IsoDateTime | null;
}
export interface UnreadCountDto {
  count: number;
}

export interface ReportSummaryDto {
  period: { start: IsoDate; end: IsoDate; granularity: ReportGranularity };
  total: number;
  byStatus: Record<TicketStatus, number>;
  closed: number;
  avgResolutionMinutes: number | null;
  avgFirstResponseMinutes: number | null;
  sla: {
    evaluated: number;
    met: number;
    breached: number;
    compliancePercent: number | null;
    responseBreached: number;
  };
  rating: { avgRating: number | null; ratedCount: number };
  byCategory: {
    categoryId: number | null;
    categoryName: string;
    total: number;
    closed: number;
    avgResolutionMinutes: number | null;
    slaBreaches: number;
    avgFirstResponseMinutes: number | null;
  }[];
  byPriority: {
    priority: TicketPriority;
    total: number;
    closed: number;
    avgResolutionMinutes: number | null;
    slaBreaches: number;
  }[];
  byAssignee: {
    userId: number;
    fullName: string;
    assigned: number;
    closed: number;
    avgResolutionMinutes: number | null;
    slaBreaches: number;
  }[];
  timeline: { bucketStart: IsoDate; created: number; closed: number }[];
}
export interface ReportComparisonDto {
  current: ReportSummaryDto;
  comparison: ReportSummaryDto;
}
export interface ReportQuery {
  start: IsoDate;
  end: IsoDate;
  granularity?: ReportGranularity;
}
export interface ReportCompareQuery extends ReportQuery {
  compareStart: IsoDate;
  compareEnd: IsoDate;
}
