import { HttpRequest } from '@angular/common/http';

import { mockStore } from '../db';
import type { MockContext } from '../router';
import { logFromContext, logSecurityEvent } from './security-log';

const NOW = new Date('2026-06-10T09:00:00Z');

describe('mock security log', () => {
  beforeEach(() => mockStore.reset(false));

  it('assigns increasing ids', () => {
    const db = mockStore.db();

    logSecurityEvent(db, NOW, { type: 'LOGIN_SUCCESS', username: 'user' });
    logSecurityEvent(db, NOW, { type: 'LOGIN_SUCCESS', username: 'user' });

    expect(db.securityEvents.map((event) => event.id)).toEqual([1, 2]);
    expect(db.securityEvents[0]).toMatchObject({
      ip: '127.0.0.1',
      method: null,
      path: null,
      details: null,
      createdAt: '2026-06-10T09:00:00Z',
    });
  });

  it('keeps the newest 1000 events', () => {
    const db = mockStore.db();

    for (let i = 0; i < 1005; i++) {
      logSecurityEvent(db, NOW, { type: 'LOGIN_SUCCESS', username: 'user' });
    }

    expect(db.securityEvents).toHaveLength(1000);
    expect(db.securityEvents[0]!.id).toBe(6);
    expect(db.securityEvents.at(-1)!.id).toBe(1005);
  });

  it('takes method and path from the context', () => {
    const db = mockStore.db();
    const ctx = {
      req: new HttpRequest('POST', '/api/auth/login?x=1', null),
      db,
      now: NOW,
    } as unknown as MockContext;

    logFromContext(ctx, 'LOGIN_FAILURE', 'user', 'Неверный логин или пароль');

    expect(db.securityEvents[0]).toMatchObject({
      type: 'LOGIN_FAILURE',
      username: 'user',
      method: 'POST',
      path: '/api/auth/login',
      details: 'Неверный логин или пароль',
    });
  });
});
