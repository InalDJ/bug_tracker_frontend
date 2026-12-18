import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';

import type { PriorityMatrixDto } from '@core/api/admin-models';
import { toHttpParams } from '@core/api/http-params';
import type { CategoryDto, UserLookupDto } from '@core/api/models';

import { issueToken } from '../auth/token';
import { hdMock } from '../control';
import { mockStore } from '../db';
import { mockBackendInterceptor } from '../mock-backend.interceptor';

describe('mock catalog handlers', () => {
  let http: HttpClient;

  beforeEach(() => {
    hdMock.reset(false);
    hdMock.setLatency(0, 0);
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withInterceptors([mockBackendInterceptor]))],
    });
    http = TestBed.inject(HttpClient);
  });

  afterEach(() => {
    hdMock.setLatency(150, 400);
  });

  function as(username: string): { headers: Record<string, string> } {
    const user = mockStore.db().users.find((candidate) => candidate.username === username);
    if (!user) {
      throw new Error(`No user "${username}" in the seed`);
    }
    return { headers: { Authorization: `Bearer ${issueToken(user, new Date()).accessToken}` } };
  }

  it('inherits SLA from the parent category', async () => {
    const tree = await firstValueFrom(http.get<CategoryDto[]>('/api/categories', as('user')));
    expect(tree).toHaveLength(5);

    const software = tree.find((category) => category.name.startsWith('Программные сбои'));
    expect(software?.children).toHaveLength(4);
    for (const child of software?.children ?? []) {
      expect(child).toMatchObject({
        slaResponseMinutes: null,
        slaResolutionMinutes: null,
        effectiveSlaResponseMinutes: 120,
        effectiveSlaResolutionMinutes: 480,
      });
    }
    expect(software?.children.find((child) => child.name === '1С')?.defaultPriority).toBe('HIGH');

    const workstation = tree.find((category) => category.name === 'Рабочая станция и периферия');
    expect(workstation?.children[0]).toMatchObject({
      name: 'Принтеры и плоттеры',
      effectiveSlaResponseMinutes: 240,
      effectiveSlaResolutionMinutes: 1440,
    });
  });

  it('filters users by a repeated role parameter and sorts by full name', async () => {
    const users = await firstValueFrom(
      http.get<UserLookupDto[]>('/api/users', {
        ...as('operator'),
        params: toHttpParams({ role: ['ADMIN', 'OPERATOR'] }),
      }),
    );

    expect(users.map((user) => user.fullName)).toEqual(['Андрей Смирнов', 'Ольга Кузнецова']);
  });

  it('gives the 9 entries of the priority matrix to the operator', async () => {
    const matrix = await firstValueFrom(http.get<PriorityMatrixDto>('/api/priority-matrix', as('operator')));
    expect(matrix.entries).toHaveLength(9);
  });

  it('forbids the priority matrix to an executor', async () => {
    await expect(firstValueFrom(http.get('/api/priority-matrix', as('exec.net')))).rejects.toMatchObject({
      status: 403,
      error: { code: 'FORBIDDEN' },
    });
  });
});
