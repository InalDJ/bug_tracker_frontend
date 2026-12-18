import type { IsoDateTime, UserRole } from '@core/api/models';

import type { MockDb } from '../db';
import { MockProblem } from '../problem';
import type { MockUser } from '../seed/users';
import { toIsoDateTime } from '../time';

interface TokenPayload {
  uid: number;
  role: UserRole;
  ver: number;
  exp: number;
}

const DEFAULT_TTL_SECONDS = 24 * 60 * 60;

let ttlSeconds = DEFAULT_TTL_SECONDS;

export function setTokenTtl(seconds: number): void {
  ttlSeconds = seconds;
}

export function issueToken(user: MockUser, now: Date): { accessToken: string; expiresAt: IsoDateTime } {
  const exp = now.getTime() + ttlSeconds * 1000;
  const payload: TokenPayload = { uid: user.id, role: user.role, ver: user.ver, exp };
  const encoded = btoa(JSON.stringify(payload)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return { accessToken: `mock.${encoded}.sig`, expiresAt: toIsoDateTime(new Date(exp)) };
}

function unauthorized(): MockProblem {
  return new MockProblem(401, 'UNAUTHORIZED', 'Требуется вход в систему.');
}

function decode(header: string | null): TokenPayload {
  const encoded = /^Bearer mock\.([\w-]+)\.sig$/.exec(header ?? '')?.[1];
  if (!encoded) {
    throw unauthorized();
  }
  try {
    return JSON.parse(atob(encoded.replace(/-/g, '+').replace(/_/g, '/'))) as TokenPayload;
  } catch {
    throw unauthorized();
  }
}

export function authenticate(header: string | null, db: MockDb, now: Date): MockUser {
  const payload = decode(header);
  if (payload.exp <= now.getTime()) {
    throw new MockProblem(401, 'TOKEN_EXPIRED', 'Срок действия сессии истек. Войдите снова.');
  }
  const user = db.users.find((candidate) => candidate.id === payload.uid);
  if (!user || !user.active || user.ver !== payload.ver || user.role !== payload.role) {
    throw unauthorized();
  }
  return user;
}
