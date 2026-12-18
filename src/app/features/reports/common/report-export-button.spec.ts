import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { NotifyService } from '@shared/notify/notify.service';

import { ReportExportButton } from './report-export-button';

const QUERY = { start: '2026-06-01', end: '2026-06-18', granularity: 'DAY' as const };

function setup() {
  Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:report'), revokeObjectURL: vi.fn() });
  const names: string[] = [];
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    names.push(this.download);
  });
  const notify = { error: vi.fn(() => Promise.resolve()) };
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: NotifyService, useValue: notify },
    ],
  });
  const fixture = TestBed.createComponent(ReportExportButton);
  fixture.componentRef.setInput('query', QUERY);
  fixture.detectChanges();
  const button = (fixture.nativeElement as HTMLElement).querySelector('button')!;
  const click = () => {
    button.click();
    fixture.detectChanges();
    return TestBed.inject(HttpTestingController).expectOne((r) => r.url === '/api/reports/export');
  };
  return { fixture, button, click, names, notify };
}

describe('ReportExportButton', () => {
  afterEach(() => vi.restoreAllMocks());

  it('requests the export and saves the file under the header name', () => {
    const { fixture, button, click, names } = setup();

    const request = click();

    expect(request.request.params.get('start')).toBe('2026-06-01');
    expect(request.request.params.get('end')).toBe('2026-06-18');
    expect(request.request.params.get('granularity')).toBe('DAY');
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(button.textContent).toContain('Выгрузка…');

    request.flush(new Blob(['PK']), {
      headers: { 'Content-Disposition': 'attachment; filename="server.xlsx"' },
    });
    fixture.detectChanges();

    expect(names).toEqual(['server.xlsx']);
    expect(button.getAttribute('aria-disabled')).not.toBe('true');
    expect(button.textContent).toContain('Выгрузить в Excel');
  });

  it('falls back to a name built from the period', () => {
    const { click, names } = setup();

    click().flush(new Blob(['PK']));

    expect(names).toEqual(['report_20260601_20260618.xlsx']);
  });

  it('stays focusable while busy and ignores a second click', () => {
    const { button, click } = setup();

    click();
    button.click();

    expect(button.hasAttribute('disabled')).toBe(false);
    expect(button.getAttribute('aria-disabled')).toBe('true');
    TestBed.inject(HttpTestingController).expectNone((r) => r.url === '/api/reports/export');
  });

  it('shows the fallback toast for an unreadable error body', async () => {
    const { fixture, button, click, notify, names } = setup();

    click().flush(new Blob(['<html>']), { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    await vi.waitFor(() => expect(notify.error).toHaveBeenCalledWith('Не удалось выгрузить отчет'));
    expect(notify.error).toHaveBeenCalledOnce();
    expect(names).toEqual([]);
    expect(button.getAttribute('aria-disabled')).not.toBe('true');
  });

  it('shows the detail from a Blob error body', async () => {
    const { click, notify } = setup();
    const body = { title: 'Ошибка валидации', status: 400, code: 'VALIDATION_FAILED', detail: 'X' };

    click().flush(new Blob([JSON.stringify(body)]), { status: 400, statusText: 'Bad Request' });

    await vi.waitFor(() => expect(notify.error).toHaveBeenCalledWith('X'));
  });
});
