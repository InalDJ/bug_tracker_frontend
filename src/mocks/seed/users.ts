import type { IsoDateTime, UserDto, UserRole } from '@core/api/models';

import { SEED_GROUP_ID } from './catalog';

export interface MockUser extends Omit<UserDto, 'groups'> {
  password: string;
  ver: number;
  groupIds: number[];
  lastAssignedAt: IsoDateTime | null;
}

function user(
  id: number,
  username: string,
  fullName: string,
  role: UserRole,
  overrides: Partial<MockUser> = {},
): MockUser {
  return {
    id,
    username,
    fullName,
    email: `${username}@example.com`,
    role,
    password: 'Demo2026',
    active: true,
    mustChangePassword: false,
    ver: 0,
    groupIds: [],
    createdAt: '2026-01-12T06:00:00Z',
    lastLoginAt: null,
    lastAssignedAt: null,
    ...overrides,
  };
}

export const SEED_USERS: readonly MockUser[] = [
  user(1, 'admin', 'Андрей Смирнов', 'ADMIN'),
  user(2, 'operator', 'Ольга Кузнецова', 'OPERATOR'),
  user(3, 'exec.net', 'Дмитрий Волков', 'EXECUTOR', { groupIds: [SEED_GROUP_ID.network] }),
  user(4, 'exec.ws', 'Сергей Морозов', 'EXECUTOR', { groupIds: [SEED_GROUP_ID.workstations] }),
  user(5, 'exec.sw', 'Елена Павлова', 'EXECUTOR', { groupIds: [SEED_GROUP_ID.software] }),
  user(6, 'analyst', 'Наталья Соколова', 'ANALYST'),
  user(7, 'user', 'Иван Петров', 'REQUESTER'),
  user(8, 'user2', 'Мария Орлова', 'REQUESTER'),
  user(9, 'newbie', 'Павел Зайцев', 'REQUESTER', { mustChangePassword: true }),
  user(10, 'blocked', 'Олег Лебедев', 'REQUESTER', { active: false }),
];
