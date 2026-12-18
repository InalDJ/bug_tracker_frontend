import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { CatalogApi } from './catalog-api.service';

describe('CatalogApi', () => {
  let api: CatalogApi;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(CatalogApi);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('loads categories and groups', () => {
    api.categories().subscribe();
    api.groups().subscribe();
    expect(http.expectOne('/api/categories').request.method).toBe('GET');
    expect(http.expectOne('/api/groups').request.method).toBe('GET');
  });

  it('loads the priority matrix', () => {
    api.priorityMatrix().subscribe();
    const req = http.expectOne('/api/priority-matrix');
    expect(req.request.method).toBe('GET');
    req.flush({ entries: [] });
  });

  it('filters users with repeated roles', () => {
    api.users({ role: ['EXECUTOR', 'OPERATOR'], active: true }).subscribe();
    const req = http.expectOne((r) => r.url === '/api/users');
    expect(req.request.params.getAll('role')).toEqual(['EXECUTOR', 'OPERATOR']);
    expect(req.request.params.get('active')).toBe('true');
    expect(req.request.params.has('groupId')).toBe(false);
    req.flush([]);
  });
});
