import { BreakpointObserver } from '@angular/cdk/layout';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { ActivatedRoute, Params, Router, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject, of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '@shared/notify/notify.service';
import { REPORT_TODAY } from '@shared/ui/period-picker/period';

import { emptySummaryFixture, summaryFixture } from './common/report-fixtures';
import { ReportsPage } from './reports.page';

function setup() {
  const params = new BehaviorSubject(convertToParamMap({}));
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter([]),
      { provide: ActivatedRoute, useValue: { queryParamMap: params } },
      { provide: REPORT_TODAY, useValue: () => new Date(2026, 5, 18) },
      {
        provide: BreakpointObserver,
        useValue: { observe: () => of({ matches: false, breakpoints: {} }) },
      },
      { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
      { provide: NotifyService, useValue: { error: vi.fn() } },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockImplementation((_, extras) => {
    const next: Params = extras?.queryParams ?? {};
    params.next(
      convertToParamMap(Object.fromEntries(Object.entries(next).filter(([, value]) => value !== null))),
    );
    return Promise.resolve(true);
  });
  const http = TestBed.inject(HttpTestingController);
  const fixture = TestBed.createComponent(ReportsPage);
  fixture.autoDetectChanges();
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const request = (url: string) => http.expectOne((r) => r.url === url);
  const toggle = () => {
    el.querySelector<HTMLButtonElement>('mat-slide-toggle button')!.click();
    fixture.detectChanges();
  };
  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
  };
  const table = (id: string) => {
    const root = el.querySelector(`table[aria-labelledby="report-${id}"]`)!;
    return {
      headers: Array.from(root.querySelectorAll('thead th'), (th) => th.textContent?.trim()),
      row: (index: number) =>
        Array.from(root.querySelectorAll('tbody tr')[index]!.querySelectorAll('td'), (td) =>
          td.textContent?.trim(),
        ),
    };
  };
  return { el, navigate, request, toggle, settle, table };
}

describe('ReportsPage', () => {
  it('requests the summary when comparison is off', async () => {
    const { el, request, settle, table } = setup();

    const summary = request('/api/reports/summary');
    expect(summary.request.params.get('start')).toBe('2026-06-01');
    summary.flush(summaryFixture());
    await settle();

    expect(el.querySelector('h1')?.textContent).toContain('Отчеты');
    expect(table('summary').headers).toEqual(['Показатель', 'Значение']);
    expect(el.querySelectorAll('hd-report-table')).toHaveLength(6);
  });

  it('compares with the previous period and shows deltas', async () => {
    const { navigate, request, toggle, settle, table } = setup();
    request('/api/reports/summary').flush(summaryFixture());
    await settle();

    toggle();

    expect(navigate).toHaveBeenLastCalledWith(
      [],
      expect.objectContaining({
        queryParams: expect.objectContaining({ compareStart: '2026-05-14', compareEnd: '2026-05-31' }),
      }),
    );
    const compare = request('/api/reports/compare');
    expect(compare.request.params.get('compareStart')).toBe('2026-05-14');
    expect(compare.request.params.get('compareEnd')).toBe('2026-05-31');
    compare.flush({ current: summaryFixture(), comparison: emptySummaryFixture() });
    await settle();

    expect(table('summary').headers).toEqual([
      'Показатель',
      'Основной период',
      'Период сравнения',
      'Разница',
    ]);
    expect(table('summary').row(0)).toEqual(['30', '0', '+30']);
    expect(table('timeline').headers).toEqual(['Период', 'Поступило', 'Закрыто']);
  });

  it('drops the comparison params when switched off', async () => {
    const { navigate, request, toggle, settle } = setup();
    request('/api/reports/summary').flush(summaryFixture());
    await settle();
    toggle();
    request('/api/reports/compare').flush({ current: summaryFixture(), comparison: emptySummaryFixture() });
    await settle();

    toggle();

    expect(navigate).toHaveBeenLastCalledWith(
      [],
      expect.objectContaining({
        queryParams: expect.objectContaining({ compareStart: null, compareEnd: null }),
      }),
    );
    request('/api/reports/summary');
  });
});
