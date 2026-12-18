import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { ReportsApiService } from './reports-api.service';
import { requestContext } from './request-options';

describe('ReportsApiService', () => {
  let api: ReportsApiService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(ReportsApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('requests the summary with period params', () => {
    api.summary({ start: '2026-06-01', end: '2026-06-18', granularity: 'DAY' }).subscribe();

    const req = http.expectOne((r) => r.url === '/api/reports/summary');
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('start')).toBe('2026-06-01');
    expect(req.request.params.get('end')).toBe('2026-06-18');
    expect(req.request.params.get('granularity')).toBe('DAY');
    req.flush({});
  });

  it('requests the comparison with both periods', () => {
    api
      .compare({
        start: '2026-06-01',
        end: '2026-06-18',
        compareStart: '2026-05-14',
        compareEnd: '2026-05-31',
      })
      .subscribe();

    const req = http.expectOne((r) => r.url === '/api/reports/compare');
    expect(req.request.params.get('compareStart')).toBe('2026-05-14');
    expect(req.request.params.get('compareEnd')).toBe('2026-05-31');
    expect(req.request.params.has('granularity')).toBe(false);
    req.flush({});
  });

  it('exports a blob and honours silent mode', () => {
    api.export({ start: '2026-06-01', end: '2026-06-18' }, { silent: true }).subscribe();

    const req = http.expectOne((r) => r.url === '/api/reports/export');
    expect(req.request.responseType).toBe('blob');
    expect(req.request.params.get('start')).toBe('2026-06-01');
    const [silentToken] = [...requestContext({ silent: true }).keys()];
    expect(req.request.context.get(silentToken!)).toBe(true);
    req.flush(new Blob());
  });
});
