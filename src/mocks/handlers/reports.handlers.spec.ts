import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';

import { toIsoDate } from '@core/api/http-params';
import type { ReportComparisonDto, ReportSummaryDto } from '@core/api/models';

import { issueToken } from '../auth/token';
import { hdMock } from '../control';
import { mockStore } from '../db';
import { mockBackendInterceptor } from '../mock-backend.interceptor';
import { XLSX_MIME } from '../xlsx/workbook';

function daysAgo(days: number): string {
  const now = new Date();
  return toIsoDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - days));
}

function readBytes(blob: Blob): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });
}

describe('mock report handlers', () => {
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

  function month(): Record<string, string> {
    return { start: daysAgo(29), end: daysAgo(0) };
  }

  function summary(params: Record<string, string>, username = 'analyst'): Promise<ReportSummaryDto> {
    return firstValueFrom(http.get<ReportSummaryDto>('/api/reports/summary', { ...as(username), params }));
  }

  function compare(params: Record<string, string>): Promise<ReportComparisonDto> {
    return firstValueFrom(
      http.get<ReportComparisonDto>('/api/reports/compare', { ...as('analyst'), params }),
    );
  }

  it.each(['user', 'operator', 'exec.net'])('forbids reports to %s', async (username) => {
    await expect(summary(month(), username)).rejects.toMatchObject({ status: 403 });
  });

  it.each(['analyst', 'admin'])('allows reports to %s', async (username) => {
    await expect(summary(month(), username)).resolves.toMatchObject({ total: 0 });
  });

  it('chooses the granularity by the period length unless it is given', async () => {
    const short = await summary(month());
    const long = await summary({ start: daysAgo(89), end: daysAgo(0) });
    const explicit = await summary({ ...month(), granularity: 'MONTH' });

    expect(short).toMatchObject({ total: 0, closed: 0, byCategory: [], period: { granularity: 'DAY' } });
    expect(long.period.granularity).toBe('WEEK');
    expect(explicit.period.granularity).toBe('MONTH');
  });

  it.each<[string, Record<string, string>, string]>([
    ['a missing start', { end: '2026-06-10' }, 'start'],
    ['a bad date', { start: '2026-02-30', end: '2026-06-10' }, 'start'],
    ['start after end', { start: '2026-06-11', end: '2026-06-10' }, 'end'],
    ['732 days', { start: '2024-01-01', end: '2026-01-01' }, 'end'],
    ['a bad granularity', { start: '2026-06-01', end: '2026-06-10', granularity: 'YEAR' }, 'granularity'],
  ])('rejects %s', async (_name, params, field) => {
    await expect(summary(params)).rejects.toMatchObject({
      status: 400,
      error: { code: 'VALIDATION_FAILED', errors: [{ field }] },
    });
  });

  it('rejects a comparison without compareEnd', async () => {
    await expect(compare({ ...month(), compareStart: daysAgo(59) })).rejects.toMatchObject({
      status: 400,
      error: { code: 'VALIDATION_FAILED', errors: [{ field: 'compareEnd' }] },
    });
  });

  it('counts a ticket created today', async () => {
    const body = { title: 'Нет сети', description: 'Пропал доступ', categoryId: 3 };
    await firstValueFrom(http.post('/api/tickets', body, as('user')));

    const report = await summary(month());

    expect(report.total).toBe(1);
    expect(report.timeline.at(-1)).toMatchObject({ bucketStart: daysAgo(0), created: 1 });
  });

  it('returns both periods of a comparison', async () => {
    const report = await compare({ ...month(), compareStart: daysAgo(59), compareEnd: daysAgo(30) });

    expect(report.current.period).toMatchObject({ start: daysAgo(29), end: daysAgo(0) });
    expect(report.comparison.period).toMatchObject({ start: daysAgo(59), end: daysAgo(30) });
  });

  it('exports an xlsx file', async () => {
    const response = await firstValueFrom(
      http.get('/api/reports/export', {
        ...as('analyst'),
        params: month(),
        responseType: 'blob',
        observe: 'response',
      }),
    );
    const name = `report_${daysAgo(29).replaceAll('-', '')}_${daysAgo(0).replaceAll('-', '')}.xlsx`;
    const bytes = await readBytes(response.body as Blob);

    expect(response.headers.get('Content-Type')).toBe(XLSX_MIME);
    expect(response.headers.get('Content-Disposition')).toContain(name);
    expect(String.fromCharCode(...bytes.slice(0, 2))).toBe('PK');
  });
});
