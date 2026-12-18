import type { SecurityEventType } from '@core/api/admin-models';

import { MockDb, nextId } from '../db';
import type { MockContext } from '../router';
import { toIsoDateTime } from '../time';

const CAP = 1000;

export function logSecurityEvent(
  db: MockDb,
  now: Date,
  e: {
    type: SecurityEventType;
    username: string | null;
    details?: string | null;
    method?: string | null;
    path?: string | null;
  },
): void {
  db.securityEvents.push({
    id: nextId(db.securityEvents),
    type: e.type,
    username: e.username,
    ip: '127.0.0.1',
    method: e.method ?? null,
    path: e.path ?? null,
    details: e.details ?? null,
    createdAt: toIsoDateTime(now),
  });
  if (db.securityEvents.length > CAP) {
    db.securityEvents.splice(0, db.securityEvents.length - CAP);
  }
}

export function logFromContext(
  ctx: MockContext,
  type: SecurityEventType,
  username: string | null,
  details?: string | null,
): void {
  logSecurityEvent(ctx.db, ctx.now, {
    type,
    username,
    details,
    method: ctx.req.method,
    path: new URL(ctx.req.url, 'http://mock').pathname,
  });
}
