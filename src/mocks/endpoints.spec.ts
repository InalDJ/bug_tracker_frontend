import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';

import { issueToken } from './auth/token';
import { hdMock } from './control';
import { mockStore } from './db';
import { API_ENDPOINTS } from './endpoints';
import { MOCK_HANDLERS, mockBackendInterceptor, mockRouter } from './mock-backend.interceptor';

const SAMPLES: Record<string, string> = { ':id': '1', ':date': '2026-06-09', ':code': 'SLA_WARNING' };

function asAdmin(): { headers: Record<string, string> } {
  const admin = mockStore.db().users.find((user) => user.username === 'admin');
  if (!admin) {
    throw new Error('No admin in the seed');
  }
  return { headers: { Authorization: `Bearer ${issueToken(admin, new Date()).accessToken}` } };
}

describe('mock endpoints', () => {
  beforeEach(() => {
    hdMock.reset(false);
    hdMock.setLatency(0, 0);
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withInterceptors([mockBackendInterceptor]))],
    });
  });

  afterEach(() => {
    hdMock.setLatency(150, 400);
  });

  it('lists all 59 endpoints of the contract once', () => {
    expect(API_ENDPOINTS).toHaveLength(59);
    expect(new Set(API_ENDPOINTS).size).toBe(59);
  });

  it('registers a route for every endpoint', () => {
    for (const endpoint of API_ENDPOINTS) {
      const [method = '', pattern = ''] = endpoint.split(' ');
      const path = pattern.replace(/:\w+/g, (name) => SAMPLES[name] ?? name);
      expect(mockRouter.match(method, path)?.pattern, endpoint).toBe(pattern);
    }
  });

  it('implements every endpoint', () => {
    expect(API_ENDPOINTS.filter((endpoint) => !(endpoint in MOCK_HANDLERS))).toEqual([]);
  });

  it('answers 404 for an unregistered path', async () => {
    const request = TestBed.inject(HttpClient).get('/api/unknown', asAdmin());
    await expect(firstValueFrom(request)).rejects.toMatchObject({
      status: 404,
      error: { code: 'NOT_FOUND', instance: '/api/unknown' },
    });
  });
});
