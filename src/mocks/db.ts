import type {
  CalendarExceptionDto,
  EmailOutboxDto,
  NotificationTemplateDto,
  PriorityMatrixEntry,
  SecurityEventDto,
  SettingsDto,
  WorkDayDto,
} from '@core/api/admin-models';
import type {
  ImpactLevel,
  IsoDateTime,
  NotificationDto,
  RatingDto,
  TicketEventType,
  TicketPriority,
  TicketStatus,
} from '@core/api/models';

import { seedAdminDemo } from './seed/admin-demo';
import { MockCategory, MockGroup, SEED_CATEGORIES, SEED_GROUPS, SEED_PRIORITY_MATRIX } from './seed/catalog';
import { buildDemoData } from './seed/demo-tickets';
import { seedDemoNotifications } from './seed/notifications-demo';
import { SEED_SCHEDULE, SEED_SETTINGS } from './seed/reference';
import { seedTemplates } from './seed/templates';
import { MockUser, SEED_USERS } from './seed/users';

export interface MockTicket {
  id: number;
  number: string;
  title: string;
  description: string;
  status: TicketStatus;
  priority: TicketPriority;
  impact: ImpactLevel | null;
  urgency: ImpactLevel | null;
  categoryId: number | null;
  requesterId: number;
  assigneeId: number | null;
  groupId: number | null;
  resolution: string | null;
  createdAt: IsoDateTime;
  updatedAt: IsoDateTime;
  resolvedAt: IsoDateTime | null;
  closedAt: IsoDateTime | null;
  autoCloseAt: IsoDateTime | null;
  firstResponseAt: IsoDateTime | null;
  responseDueAt: IsoDateTime;
  responseWarningAt: IsoDateTime;
  resolutionDueAt: IsoDateTime;
  resolutionWarningAt: IsoDateTime;
  responseBreachedAt: IsoDateTime | null;
  resolutionBreachedAt: IsoDateTime | null;
  rating: RatingDto | null;
  version: number;
}

export interface MockComment {
  id: number;
  ticketId: number;
  authorId: number;
  body: string;
  internal: boolean;
  createdAt: IsoDateTime;
}

export interface MockHistory {
  id: number;
  ticketId: number;
  fromStatus: TicketStatus;
  toStatus: TicketStatus;
  changedById: number | null;
  changedAt: IsoDateTime;
  commentId: number | null;
}

export interface MockEvent {
  id: number;
  ticketId: number;
  type: TicketEventType;
  actorId: number | null;
  oldValue: string | null;
  newValue: string | null;
  createdAt: IsoDateTime;
}

export interface MockAttachment {
  id: number;
  ticketId: number;
  commentId: number | null;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  internal: boolean;
  uploaderId: number;
  createdAt: IsoDateTime;
  content?: Blob;
}

export interface MockLoginFailure {
  username: string;
  at: number;
}

export interface MockNotification extends NotificationDto {
  userId: number;
}

export interface MockDb {
  users: MockUser[];
  groups: MockGroup[];
  categories: MockCategory[];
  tickets: MockTicket[];
  comments: MockComment[];
  history: MockHistory[];
  events: MockEvent[];
  attachments: MockAttachment[];
  notifications: MockNotification[];
  settings: SettingsDto;
  matrix: PriorityMatrixEntry[];
  schedule: WorkDayDto[];
  exceptions: CalendarExceptionDto[];
  templates: NotificationTemplateDto[];
  securityEvents: SecurityEventDto[];
  outbox: EmailOutboxDto[];
  loginFailures: MockLoginFailure[];
}

const STORAGE_KEY = 'hd.mock.db.v4';

/** Значение `'empty'` отключает демонстрационные заявки. */
export const SEED_FLAG_KEY = 'hd.mock.seed';

export function demoSeedEnabled(): boolean {
  return localStorage.getItem(SEED_FLAG_KEY) !== 'empty';
}

export function nextId(items: { id: number }[]): number {
  return items.reduce((max, item) => Math.max(max, item.id), 0) + 1;
}

function seed(demo: boolean): MockDb {
  const now = new Date();
  const db: MockDb = {
    users: [...structuredClone(SEED_USERS)],
    groups: [...structuredClone(SEED_GROUPS)],
    categories: [...structuredClone(SEED_CATEGORIES)],
    tickets: [],
    comments: [],
    history: [],
    events: [],
    attachments: [],
    notifications: [],
    settings: structuredClone(SEED_SETTINGS),
    matrix: [...structuredClone(SEED_PRIORITY_MATRIX)],
    schedule: structuredClone(SEED_SCHEDULE),
    exceptions: [],
    templates: seedTemplates(now),
    securityEvents: [],
    outbox: [],
    loginFailures: [],
  };
  if (demo) {
    buildDemoData(db, now);
    seedAdminDemo(db, now);
    seedDemoNotifications(db, now);
  }
  return db;
}

export function load(): MockDb | null {
  const raw = sessionStorage.getItem(STORAGE_KEY);
  if (!raw) {
    return null;
  }
  try {
    const db = JSON.parse(raw) as MockDb;
    // Содержимое вложений не сохраняется: вместо него заглушка.
    db.attachments = db.attachments.map((item) => ({
      ...item,
      content: new Blob(['Содержимое вложения не сохраняется в демо-режиме.'], { type: 'text/plain' }),
    }));
    return db;
  } catch {
    // Испорченное состояние удаляется: дальше используется seed.
    sessionStorage.removeItem(STORAGE_KEY);
    return null;
  }
}

let current: MockDb | null = null;

export const mockStore = {
  db(): MockDb {
    current ??= load() ?? seed(demoSeedEnabled());
    return current;
  },
  save(): void {
    sessionStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(this.db(), (key, value: unknown) => (key === 'content' ? undefined : value)),
    );
  },
  reset(demo: boolean = demoSeedEnabled()): void {
    current = seed(demo);
    this.save();
  },
};
