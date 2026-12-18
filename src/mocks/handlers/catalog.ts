import type { PriorityMatrixDto } from '@core/api/admin-models';
import type { CategoryDto, GroupDto, UserLookupDto, UserRole } from '@core/api/models';

import type { MockDb } from '../db';
import type { ApiEndpoint } from '../endpoints';
import type { MockContext, MockHandler, MockResult } from '../router';
import type { MockCategory } from '../seed/catalog';
import { malformed } from './validation';

const ROLES: readonly string[] = [
  'REQUESTER',
  'OPERATOR',
  'EXECUTOR',
  'ANALYST',
  'ADMIN',
] satisfies UserRole[];

function byName(a: { name: string }, b: { name: string }): number {
  return a.name.localeCompare(b.name, 'ru');
}

function byFullName(a: { fullName: string }, b: { fullName: string }): number {
  return a.fullName.localeCompare(b.fullName, 'ru');
}

export function categoryTree(
  db: MockDb,
  parent: MockCategory | null,
  includeInactive = false,
): CategoryDto[] {
  return db.categories
    .filter((category) => (includeInactive || category.active) && category.parentId === (parent?.id ?? null))
    .sort(byName)
    .map((category) => ({
      id: category.id,
      name: category.name,
      parentId: category.parentId,
      active: category.active,
      slaResponseMinutes: category.slaResponseMinutes,
      slaResolutionMinutes: category.slaResolutionMinutes,
      // У корня SLA обязателен, поэтому 0 недостижим.
      effectiveSlaResponseMinutes: category.slaResponseMinutes ?? parent?.slaResponseMinutes ?? 0,
      effectiveSlaResolutionMinutes: category.slaResolutionMinutes ?? parent?.slaResolutionMinutes ?? 0,
      defaultPriority: category.defaultPriority,
      groupIds: db.groups.filter((group) => group.categoryIds.includes(category.id)).map((group) => group.id),
      children: categoryTree(db, category, includeInactive),
    }));
}

function categories({ db }: MockContext): MockResult {
  return { status: 200, body: categoryTree(db, null) satisfies CategoryDto[] };
}

export function groupDtos(db: MockDb): GroupDto[] {
  return [...db.groups].sort(byName).map((group) => ({
    id: group.id,
    name: group.name,
    members: db.users
      .filter((user) => user.groupIds.includes(group.id))
      .sort(byFullName)
      .map(({ id, fullName, role }) => ({ id, fullName, role })),
    categoryIds: [...group.categoryIds],
  }));
}

function groups({ db }: MockContext): MockResult {
  return { status: 200, body: groupDtos(db) satisfies GroupDto[] };
}

function users({ db, query }: MockContext): MockResult {
  const roles = query.getAll('role') ?? [];
  const active = query.get('active');
  const groupId = query.get('groupId');
  if (roles.some((role) => !ROLES.includes(role))) {
    throw malformed('role');
  }
  if (active !== null && active !== 'true' && active !== 'false') {
    throw malformed('active');
  }
  if (groupId !== null && !/^\d+$/.test(groupId)) {
    throw malformed('groupId');
  }
  const body = db.users
    .filter(
      (user) =>
        (!roles.length || roles.includes(user.role)) &&
        (active === null || user.active === (active === 'true')) &&
        (groupId === null || user.groupIds.includes(Number(groupId))),
    )
    .sort(byFullName)
    .map(({ id, fullName, role, groupIds }) => ({ id, fullName, role, groupIds: [...groupIds] }));
  return { status: 200, body: body satisfies UserLookupDto[] };
}

function priorityMatrix({ db }: MockContext): MockResult {
  const body = { entries: db.matrix.map((entry) => ({ ...entry })) };
  return { status: 200, body: body satisfies PriorityMatrixDto };
}

export const CATALOG_HANDLERS: Partial<Record<ApiEndpoint, MockHandler>> = {
  'GET /api/categories': categories,
  'GET /api/groups': groups,
  'GET /api/users': users,
  'GET /api/priority-matrix': priorityMatrix,
};
