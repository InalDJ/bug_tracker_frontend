import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import type { TicketDto } from '@core/api/models';
import { TicketsApi } from '@core/api/tickets-api.service';
import { SILENT_ERRORS } from '@core/http/error.interceptor';

import { StepFailedError, closingOutcome, runAction } from './action-runner';
import { buildActions } from './ticket-actions';

const TICKET = {
  id: 5,
  version: 3,
  status: 'NEW',
  allowedTransitions: ['IN_PROGRESS', 'CANCELLED'],
  requester: { id: 1 },
  permissions: { canEscalate: true },
} as TicketDto;

function action(id: string, me: 'ADMIN' | 'REQUESTER' = 'ADMIN') {
  const found = buildActions(TICKET, { id: me === 'ADMIN' ? 2 : 1, role: me }).find((a) => a.id === id);
  return found!;
}

describe('runAction', () => {
  let api: TicketsApi;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(TicketsApi);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('runs the steps in order with the version of the previous response', () => {
    let result: TicketDto | undefined;
    runAction(api, TICKET, action('resolveNow'), 'Готово').subscribe((t) => (result = t));

    const first = http.expectOne('/api/tickets/5/status');
    expect(first.request.method).toBe('PATCH');
    expect(first.request.body).toEqual({ status: 'IN_PROGRESS', version: 3 });
    expect(first.request.context.get(SILENT_ERRORS)).toBe(true);
    first.flush({ ...TICKET, status: 'IN_PROGRESS', version: 4 });

    const second = http.expectOne('/api/tickets/5/status');
    expect(second.request.body).toEqual({ status: 'RESOLVED', version: 4, resolution: 'Готово' });
    expect(second.request.context.get(SILENT_ERRORS)).toBe(true);
    second.flush({ ...TICKET, status: 'RESOLVED', version: 5 });

    expect(result?.version).toBe(5);
  });

  it('reports how many steps succeeded before the failure', () => {
    let failure: unknown;
    runAction(api, TICKET, action('resolveNow'), 'Готово').subscribe({
      error: (error: unknown) => (failure = error),
    });

    http.expectOne('/api/tickets/5/status').flush({ ...TICKET, version: 4 });
    http.expectOne('/api/tickets/5/status').flush(null, { status: 500, statusText: 'Error' });

    expect(failure).toBeInstanceOf(StepFailedError);
    expect((failure as StepFailedError).completed).toBe(1);
    expect(closingOutcome(failure)?.kind).toBe('partial');
  });

  it('does not send a blank optional reason', () => {
    runAction(api, TICKET, action('withdraw', 'REQUESTER'), '   ').subscribe();

    const req = http.expectOne('/api/tickets/5/status');
    expect(req.request.body).toEqual({ status: 'CANCELLED', version: 3 });
    req.flush(TICKET);
  });

  it('escalates with the reason', () => {
    runAction(api, TICKET, action('escalate'), 'Срочно').subscribe();

    const req = http.expectOne('/api/tickets/5/escalate');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ comment: 'Срочно', version: 3 });
    expect(req.request.context.get(SILENT_ERRORS)).toBe(true);
    req.flush(TICKET);
  });
});

describe('closingOutcome', () => {
  const problem = (status: number) => ({
    status,
    title: 'Error',
    detail: 'Error',
    code: 'INTERNAL_ERROR' as const,
  });

  it('closes on a conflict at the first step only', () => {
    expect(closingOutcome(new StepFailedError(problem(409), 0))).toEqual({ kind: 'conflict' });
    expect(closingOutcome(new StepFailedError(problem(422), 0))).toBeNull();
  });

  it('accepts a raw HTTP error', () => {
    expect(closingOutcome(new HttpErrorResponse({ status: 409 }))).toEqual({ kind: 'conflict' });
    expect(closingOutcome(new HttpErrorResponse({ status: 400 }))).toBeNull();
  });

  it('ignores unknown errors', () => {
    expect(closingOutcome(new Error('x'))).toBeNull();
  });
});
