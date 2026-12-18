import { BreakpointObserver } from '@angular/cdk/layout';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject, of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import type { ReportSummaryDto } from '@core/api/models';
import { NotifyService } from '@shared/notify/notify.service';
import { ECHARTS_INIT, EchartsInit } from '@shared/ui/chart/chart';
import { ErrorState } from '@shared/ui/error-state/error-state';
import { REPORT_TODAY } from '@shared/ui/period-picker/period';

import { emptySummaryFixture, summaryFixture } from '../reports/common/report-fixtures';

import { DashboardPage } from './dashboard.page';

function setup(params: Record<string, string> = {}) {
  const chart = {
    setOption: vi.fn<(option: unknown, opts?: unknown) => void>(),
    resize: vi.fn(),
    dispose: vi.fn(),
  };
  const init = (() => chart) as unknown as EchartsInit;
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter([]),
      {
        provide: ActivatedRoute,
        useValue: { queryParamMap: new BehaviorSubject(convertToParamMap(params)) },
      },
      { provide: REPORT_TODAY, useValue: () => new Date(2026, 5, 18) },
      { provide: ECHARTS_INIT, useValue: () => Promise.resolve(init) },
      {
        provide: BreakpointObserver,
        useValue: { observe: () => of({ matches: false, breakpoints: {} }) },
      },
      { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
      { provide: NotifyService, useValue: { error: vi.fn() } },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const http = TestBed.inject(HttpTestingController);
  const fixture = TestBed.createComponent(DashboardPage);
  fixture.autoDetectChanges();
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const request = () => http.expectOne((r) => r.url === '/api/reports/summary');
  const settle = async () => {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
    await fixture.whenStable();
  };
  const respond = async (data: ReportSummaryDto) => {
    request().flush(data);
    await settle();
  };
  const kpiValues = () => Array.from(el.querySelectorAll('dd.value'), (dd) => dd.textContent?.trim());
  return { fixture, el, chart, navigate, request, respond, settle, kpiValues };
}

describe('DashboardPage', () => {
  it('requests the current month by default', () => {
    const { request } = setup();

    const { params } = request().request;

    expect(params.get('start')).toBe('2026-06-01');
    expect(params.get('end')).toBe('2026-06-18');
    expect(params.get('granularity')).toBe('DAY');
  });

  it('renders KPI, charts and passes the timeline to the chart', async () => {
    const { el, chart, respond, kpiValues } = setup();

    await respond(summaryFixture());

    expect(el.querySelector('h1')?.textContent).toContain('Аналитика');
    expect(kpiValues()).toEqual(['30', '5', '1,5', '80,0%', '0,5', '4,5']);
    expect(el.textContent).toContain('В срок SLA, 4 из 5');
    expect(el.querySelectorAll('hd-chart')).toHaveLength(5);
    const options = chart.setOption.mock.calls.map(([option]) => option as { series: { data: unknown }[] });
    expect(options.map((option) => option.series[0]?.data)).toContainEqual([30, 0]);
  });

  it('shows dashes, hints and empty cards without charts', async () => {
    const { el, respond, kpiValues } = setup();

    await respond(emptySummaryFixture());

    expect(kpiValues()).toEqual(['0', '0', '-', '-', '-', '-']);
    expect(el.textContent).toContain('Нет ответов за период');
    expect(el.textContent).toContain('Нет данных за период');
    expect(el.textContent).toContain('Нет назначенных заявок за период');
    expect(el.querySelector('hd-chart')).toBeNull();
  });

  it('writes the preset period to the URL', async () => {
    const { el, navigate, respond, settle } = setup();
    await respond(summaryFixture());

    Array.from(el.querySelectorAll('mat-button-toggle'))
      .find((toggle) => toggle.textContent?.trim() === '7 дней')!
      .querySelector('button')!
      .click();
    await settle();

    expect(navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({
        queryParams: {
          start: '2026-06-12',
          end: '2026-06-18',
          granularity: null,
          compareStart: null,
          compareEnd: null,
        },
      }),
    );
  });

  it('writes the granularity only when it is not the default', async () => {
    const { fixture, navigate, respond } = setup();
    await respond(summaryFixture());
    const select = fixture.debugElement.query(By.css('.step mat-select'));

    select.triggerEventHandler('selectionChange', { value: 'WEEK' });
    select.triggerEventHandler('selectionChange', { value: 'DAY' });

    expect(navigate.mock.calls.map(([, extras]) => extras?.queryParams?.['granularity'])).toEqual([
      'WEEK',
      null,
    ]);
  });

  it('retries after an error', async () => {
    const { fixture, request, settle } = setup();
    request().flush(null, { status: 500, statusText: 'Server Error' });
    await settle();

    const errorState = fixture.debugElement.query(By.directive(ErrorState));
    (errorState.componentInstance as ErrorState).retry.emit();

    expect(request().request.params.get('start')).toBe('2026-06-01');
  });

  it.each([
    { breached: 1, danger: false },
    { breached: 2, danger: true },
  ])('marks $breached of 20 SLA breaches as danger: $danger', async ({ breached, danger }) => {
    const { el, respond } = setup();

    await respond(
      summaryFixture({
        sla: {
          evaluated: 20,
          met: 20 - breached,
          breached,
          compliancePercent: 100 - breached * 5,
          responseBreached: 0,
        },
      }),
    );

    expect(el.querySelector('.chip.danger') !== null).toBe(danger);
  });
});
