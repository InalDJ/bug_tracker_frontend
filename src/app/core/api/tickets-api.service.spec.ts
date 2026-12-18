import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { Observable } from 'rxjs';

import { SILENT_ERRORS } from '../http/error.interceptor';
import { TicketsApi } from './tickets-api.service';

describe('TicketsApi', () => {
  let api: TicketsApi;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(TicketsApi);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('lists with repeated array params and skips empty ones', () => {
    api.list({ status: ['NEW', 'RESOLVED'], priority: [], q: '', page: 0 }).subscribe();
    const req = http.expectOne((r) => r.url === '/api/tickets');
    expect(req.request.method).toBe('GET');
    expect(req.request.params.getAll('status')).toEqual(['NEW', 'RESOLVED']);
    expect(req.request.params.keys()).toEqual(['status', 'page']);
    req.flush({});
  });

  it.each<[string, () => Observable<unknown>, string]>([
    ['counters', () => api.counters(), '/api/tickets/counters'],
    ['get', () => api.get(5), '/api/tickets/5'],
    ['comments', () => api.comments(5), '/api/tickets/5/comments'],
    ['history', () => api.history(5), '/api/tickets/5/history'],
    ['events', () => api.events(5), '/api/tickets/5/events'],
  ])('%s sends GET', (_name, call, url) => {
    call().subscribe();
    const req = http.expectOne(url);
    expect(req.request.method).toBe('GET');
    req.flush({});
  });

  it.each<[string, () => Observable<unknown>, string, string, object]>([
    [
      'changeStatus',
      () => api.changeStatus(5, { status: 'IN_PROGRESS', version: 1 }, { silent: true }),
      'PATCH',
      '/api/tickets/5/status',
      { status: 'IN_PROGRESS', version: 1 },
    ],
    [
      'assign',
      () => api.assign(5, { assigneeId: 2, groupId: null, version: 1 }, { silent: true }),
      'PATCH',
      '/api/tickets/5/assignee',
      { assigneeId: 2, groupId: null, version: 1 },
    ],
    [
      'classify',
      () => api.classify(5, { categoryId: 3, priority: 'HIGH', version: 1 }, { silent: true }),
      'PATCH',
      '/api/tickets/5/classification',
      { categoryId: 3, priority: 'HIGH', version: 1 },
    ],
    [
      'escalate',
      () => api.escalate(5, { comment: 'Причина', version: 1 }, { silent: true }),
      'POST',
      '/api/tickets/5/escalate',
      { comment: 'Причина', version: 1 },
    ],
    [
      'rate',
      () => api.rate(5, { score: 5 }, { silent: true }),
      'POST',
      '/api/tickets/5/rating',
      { score: 5 },
    ],
  ])('%s sends the body silently', (_name, call, method, url, body) => {
    call().subscribe();
    const req = http.expectOne(url);
    expect(req.request.method).toBe(method);
    expect(req.request.body).toEqual(body);
    expect(req.request.context.get(SILENT_ERRORS)).toBe(true);
    req.flush({});
  });

  it.each<[string, () => Observable<unknown>, string]>([
    ['get', () => api.get(5, { silent: true }), '/api/tickets/5'],
    ['comments', () => api.comments(5, { silent: true }), '/api/tickets/5/comments'],
    ['history', () => api.history(5, { silent: true }), '/api/tickets/5/history'],
    ['events', () => api.events(5, { silent: true }), '/api/tickets/5/events'],
  ])('%s can be silent', (_name, call, url) => {
    call().subscribe();
    const req = http.expectOne(url);
    expect(req.request.context.get(SILENT_ERRORS)).toBe(true);
    req.flush({});
  });

  it('is not silent by default', () => {
    api.get(5).subscribe();
    const req = http.expectOne('/api/tickets/5');
    expect(req.request.context.get(SILENT_ERRORS)).toBe(false);
    req.flush({});
  });

  it('creates a ticket', () => {
    const body = { title: 'Тема', description: 'Описание' };
    api.create(body).subscribe();
    const req = http.expectOne('/api/tickets');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(body);
    req.flush({});
  });

  it('adds a comment', () => {
    const body = { body: 'Текст', internal: false };
    api.addComment(5, body).subscribe();
    const req = http.expectOne('/api/tickets/5/comments');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(body);
    req.flush({});
  });
});
