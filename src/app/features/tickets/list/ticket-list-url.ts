import type { ParamMap, Params } from '@angular/router';

import { fromIsoDate } from '@core/api/http-params';
import type {
  IsoDate,
  TicketCountersDto,
  TicketListQuery,
  TicketPriority,
  TicketStatus,
  UserRole,
} from '@core/api/models';
import { PRIORITY_META, STATUS_META } from '@shared/format/labels';

export type ViewId =
  'active' | 'confirm' | 'all' | 'queue' | 'mine' | 'awaiting' | 'sla-warning' | 'sla-breached' | 'group';
type CounterKey = keyof TicketCountersDto;
export type SlaFilter = NonNullable<TicketListQuery['sla']>;
export type SortField = NonNullable<TicketListQuery['sortBy']>;
export type SortDir = NonNullable<TicketListQuery['sortDir']>;

export interface ViewDef {
  id: ViewId;
  label: string;
  base: Partial<TicketListQuery>;
  locks: (keyof TicketListQuery)[];
  count?: CounterKey[];
}

export interface ListFilters {
  q?: string | undefined;
  status?: TicketStatus[] | undefined;
  priority?: TicketPriority[] | undefined;
  categoryId?: number | undefined;
  assigneeId?: number | undefined;
  groupId?: number | undefined;
  createdFrom?: IsoDate | undefined;
  createdTo?: IsoDate | undefined;
  sla?: SlaFilter | undefined;
}

export interface ListState {
  view: ViewId;
  filters: ListFilters;
  page: number;
  size: number;
  sortBy?: SortField | undefined;
  sortDir?: SortDir | undefined;
}

/** Все ключи фильтров заданы явно: слияние с таким объектом снимает каждый фильтр. */
export const NO_FILTERS: ListFilters = {
  q: undefined,
  status: undefined,
  priority: undefined,
  categoryId: undefined,
  assigneeId: undefined,
  groupId: undefined,
  createdFrom: undefined,
  createdTo: undefined,
  sla: undefined,
};

export const PAGE_SIZES = [20, 50, 100];
export const MAX_QUERY_LENGTH = 200;
const DEFAULT_SIZE = 20;
const SORT_FIELDS: readonly SortField[] = [
  'id',
  'createdAt',
  'priority',
  'status',
  'updatedAt',
  'resolutionDueAt',
];
const SLA_FILTERS: readonly SlaFilter[] = ['OK', 'WARNING', 'BREACHED'];

const ACTIVE3: TicketStatus[] = ['NEW', 'IN_PROGRESS', 'AWAITING_REQUESTER'];

export const VIEWS: Record<ViewId, ViewDef> = {
  active: {
    id: 'active',
    label: 'Активные',
    base: { status: [...ACTIVE3, 'RESOLVED'] },
    locks: ['status'],
    count: ['myActive', 'resolvedAwaitingConfirmation'],
  },
  confirm: {
    id: 'confirm',
    label: 'Ждут подтверждения',
    base: { status: ['RESOLVED'] },
    locks: ['status'],
    count: ['resolvedAwaitingConfirmation'],
  },
  all: { id: 'all', label: 'Все', base: {}, locks: [] },
  queue: {
    id: 'queue',
    label: 'Очередь',
    base: { unassigned: true, status: ['NEW'] },
    locks: ['unassigned', 'status', 'assigneeId'],
    count: ['unassigned'],
  },
  mine: {
    id: 'mine',
    label: 'Мои',
    base: { mine: true, status: ACTIVE3 },
    locks: ['mine', 'status'],
    count: ['myActive'],
  },
  awaiting: {
    id: 'awaiting',
    label: 'Ожидают ответа',
    base: { status: ['AWAITING_REQUESTER'] },
    locks: ['status'],
    count: ['awaitingRequester'],
  },
  'sla-warning': {
    id: 'sla-warning',
    label: 'Под угрозой SLA',
    base: { sla: 'WARNING' },
    locks: ['sla'],
    count: ['slaWarning'],
  },
  'sla-breached': {
    id: 'sla-breached',
    label: 'Нарушен SLA',
    base: { sla: 'BREACHED' },
    locks: ['sla'],
    count: ['slaBreached'],
  },
  group: {
    id: 'group',
    label: 'Группа',
    base: { unassigned: true, status: ['NEW'] },
    locks: ['unassigned', 'status', 'assigneeId'],
    count: ['unassigned'],
  },
};

export const VIEWS_BY_ROLE: Record<UserRole, ViewId[]> = {
  REQUESTER: ['active', 'confirm', 'all'],
  OPERATOR: ['queue', 'mine', 'awaiting', 'sla-warning', 'sla-breached', 'all'],
  ADMIN: ['queue', 'mine', 'awaiting', 'sla-warning', 'sla-breached', 'all'],
  EXECUTOR: ['mine', 'group', 'awaiting', 'all'],
  ANALYST: [],
};

export const DEFAULT_VIEW: Record<UserRole, ViewId> = {
  REQUESTER: 'active',
  OPERATOR: 'queue',
  ADMIN: 'all',
  EXECUTOR: 'mine',
  ANALYST: 'all',
};

/** Только полный номер: строка из цифр остается обычным поиском. */
export function parseTicketRef(value: string): string | null {
  return /^(?:№|#)?\s*(\d{8}-\d{4,})$/.exec(value.trim())?.[1] ?? null;
}

export function viewsFor(role: UserRole): ViewDef[] {
  return VIEWS_BY_ROLE[role].map((id) =>
    role === 'EXECUTOR' && id === 'all' ? { ...VIEWS[id], label: 'Все доступные' } : VIEWS[id],
  );
}

function compact<T extends object>(value: T): T {
  return Object.fromEntries(
    Object.entries(value).filter(
      ([, item]) => item !== undefined && item !== '' && !(Array.isArray(item) && item.length === 0),
    ),
  ) as T;
}

function withoutLocked(filters: ListFilters, view: ViewId): ListFilters {
  const locks: readonly string[] = VIEWS[view].locks;
  return Object.fromEntries(Object.entries(filters).filter(([key]) => !locks.includes(key))) as ListFilters;
}

function pick<T extends string>(value: string | null, allowed: readonly T[]): T | undefined {
  return allowed.find((item) => item === value);
}

function enums<T extends string>(values: string[], allowed: readonly string[]): T[] {
  return [...new Set(values)].filter((value) => allowed.includes(value)) as T[];
}

function integer(value: string | null): number | undefined {
  return value !== null && /^\d+$/.test(value) ? Number(value) : undefined;
}

function isoDate(value: string | null): IsoDate | undefined {
  return value !== null && fromIsoDate(value) ? value : undefined;
}

export function parseListUrl(params: ParamMap, role: UserRole): ListState {
  const view = pick(params.get('view'), VIEWS_BY_ROLE[role]) ?? DEFAULT_VIEW[role];
  const staff = role !== 'REQUESTER';
  const filters: ListFilters = {
    q: params.get('q')?.trim().slice(0, MAX_QUERY_LENGTH),
    status: enums<TicketStatus>(params.getAll('status'), Object.keys(STATUS_META)),
    priority: enums<TicketPriority>(params.getAll('priority'), Object.keys(PRIORITY_META)),
    categoryId: integer(params.get('categoryId')),
    assigneeId: staff ? integer(params.get('assigneeId')) : undefined,
    groupId: staff ? integer(params.get('groupId')) : undefined,
    createdFrom: isoDate(params.get('createdFrom')),
    createdTo: isoDate(params.get('createdTo')),
    sla: staff ? pick(params.get('sla'), SLA_FILTERS) : undefined,
  };
  const size = integer(params.get('size'));
  const sortBy = pick(params.get('sortBy'), SORT_FIELDS);
  return {
    view,
    filters: withoutLocked(compact(filters), view),
    page: integer(params.get('page')) ?? 0,
    size: size !== undefined && PAGE_SIZES.includes(size) ? size : DEFAULT_SIZE,
    ...(sortBy ? { sortBy, sortDir: pick(params.get('sortDir'), ['asc', 'desc'] as const) ?? 'asc' } : {}),
  };
}

export function toQueryParams(state: ListState): Params {
  const params: Params = { view: state.view };
  for (const [key, value] of Object.entries(compact(state.filters)) as [string, unknown][]) {
    params[key] = Array.isArray(value) ? value : String(value);
  }
  if (state.page > 0) {
    params['page'] = String(state.page);
  }
  if (state.size !== DEFAULT_SIZE) {
    params['size'] = String(state.size);
  }
  if (state.sortBy) {
    params['sortBy'] = state.sortBy;
    params['sortDir'] = state.sortDir ?? 'asc';
  }
  return params;
}

export function toApiQuery(state: ListState): TicketListQuery {
  return compact({
    ...VIEWS[state.view].base,
    ...compact(state.filters),
    page: state.page,
    size: state.size,
    sortBy: state.sortBy,
    sortDir: state.sortBy ? (state.sortDir ?? 'asc') : undefined,
  }) as TicketListQuery;
}

export function counterFor(view: ViewId, counters: TicketCountersDto): number | null {
  return VIEWS[view].count?.reduce((sum, key) => sum + counters[key], 0) ?? null;
}

export function hasFilters(state: ListState): boolean {
  return Object.keys(compact(state.filters)).length > 0;
}

export function withFilters(state: ListState, patch: ListFilters): ListState {
  return { ...state, filters: compact({ ...state.filters, ...patch }), page: 0 };
}

export function switchView(state: ListState, view: ViewId): ListState {
  return { ...state, view, filters: withoutLocked(state.filters, view), page: 0 };
}
