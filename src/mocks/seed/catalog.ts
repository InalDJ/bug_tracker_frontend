import type { PriorityMatrixEntry } from '@core/api/admin-models';
import type { CategoryDto, GroupDto, TicketPriority } from '@core/api/models';

export type MockCategory = Pick<
  CategoryDto,
  'id' | 'name' | 'parentId' | 'active' | 'slaResponseMinutes' | 'slaResolutionMinutes' | 'defaultPriority'
>;

/** Участники группы определяются по `MockUser.groupIds`. */
export type MockGroup = Pick<GroupDto, 'id' | 'name' | 'categoryIds'>;

export const SEED_GROUP_ID = { network: 1, workstations: 2, software: 3 } as const;

function root(id: number, name: string, response: number, resolution: number): MockCategory {
  return {
    id,
    name,
    parentId: null,
    active: true,
    slaResponseMinutes: response,
    slaResolutionMinutes: resolution,
    defaultPriority: null,
  };
}

function child(
  id: number,
  parentId: number,
  name: string,
  defaultPriority: TicketPriority | null = null,
): MockCategory {
  return {
    id,
    name,
    parentId,
    active: true,
    slaResponseMinutes: null,
    slaResolutionMinutes: null,
    defaultPriority,
  };
}

export const SEED_CATEGORIES: readonly MockCategory[] = [
  root(1, 'Программные сбои (AutoCAD, Autodesk Revit, ЛИРА-САПР, 1С)', 120, 480),
  root(2, 'Рабочая станция и периферия', 240, 1440),
  root(3, 'Сетевые инциденты и удаленный доступ', 240, 1440),
  root(4, 'Управление доступом и учетными записями', 480, 1440),
  root(5, 'Прочие обращения', 1440, 2400),
  child(6, 1, 'AutoCAD'),
  child(7, 1, 'Autodesk Revit'),
  child(8, 1, 'ЛИРА-САПР'),
  child(9, 1, '1С', 'HIGH'),
  child(10, 2, 'Принтеры и плоттеры'),
];

export const SEED_GROUPS: readonly MockGroup[] = [
  { id: SEED_GROUP_ID.network, name: 'Сеть', categoryIds: [3] },
  { id: SEED_GROUP_ID.workstations, name: 'Рабочие станции', categoryIds: [2] },
  { id: SEED_GROUP_ID.software, name: 'Лицензионное ПО', categoryIds: [1] },
];

export const SEED_PRIORITY_MATRIX: readonly PriorityMatrixEntry[] = [
  { impact: 'HIGH', urgency: 'HIGH', priority: 'CRITICAL' },
  { impact: 'HIGH', urgency: 'MEDIUM', priority: 'HIGH' },
  { impact: 'HIGH', urgency: 'LOW', priority: 'MEDIUM' },
  { impact: 'MEDIUM', urgency: 'HIGH', priority: 'HIGH' },
  { impact: 'MEDIUM', urgency: 'MEDIUM', priority: 'MEDIUM' },
  { impact: 'MEDIUM', urgency: 'LOW', priority: 'LOW' },
  { impact: 'LOW', urgency: 'HIGH', priority: 'MEDIUM' },
  { impact: 'LOW', urgency: 'MEDIUM', priority: 'LOW' },
  { impact: 'LOW', urgency: 'LOW', priority: 'LOW' },
];
