import { HttpErrorResponse } from '@angular/common/http';
import { type MonoTypeOperatorFunction, type Observable, catchError, concatMap, of, throwError } from 'rxjs';

import { toApiProblem } from '@core/api/api-problem';
import type { ApiProblem, TicketDto } from '@core/api/models';
import type { TicketsApi } from '@core/api/tickets-api.service';

import type { TicketAction } from './ticket-actions';

export class StepFailedError {
  constructor(
    readonly problem: ApiProblem,
    readonly completed: number,
  ) {}
}

export type ActionOutcome =
  { kind: 'done'; ticket: TicketDto } | { kind: 'conflict' } | { kind: 'partial'; problem: ApiProblem };

const SILENT = { silent: true };

function failAt(completed: number): MonoTypeOperatorFunction<TicketDto> {
  return catchError((e: HttpErrorResponse) =>
    throwError(() => new StepFailedError(toApiProblem(e), completed)),
  );
}

/** Шаги идут по очереди, каждый с version из предыдущего ответа. */
export function runAction(
  api: TicketsApi,
  ticket: TicketDto,
  action: TicketAction,
  text: string | null,
): Observable<TicketDto> {
  const value = text?.trim() ? text : undefined;
  if (action.id === 'escalate') {
    return api.escalate(ticket.id, { comment: value ?? '', version: ticket.version }, SILENT).pipe(failAt(0));
  }
  return action.steps.reduce<Observable<TicketDto>>(
    (prev$, step, index) =>
      prev$.pipe(
        concatMap((current) =>
          api
            .changeStatus(
              current.id,
              {
                status: step.status,
                version: current.version,
                ...(step.with && value !== undefined ? { [step.with]: value } : {}),
              },
              SILENT,
            )
            .pipe(failAt(index)),
        ),
      ),
    of(ticket),
  );
}

/** Outcome for an error: close the dialog, or stay and show the problem. */
export function closingOutcome(error: unknown): ActionOutcome | null {
  // Назначение и классификация отдают HttpErrorResponse напрямую: это всегда шаг 0.
  const failure = error instanceof HttpErrorResponse ? new StepFailedError(toApiProblem(error), 0) : error;
  if (!(failure instanceof StepFailedError)) {
    return null;
  }
  if (failure.completed > 0) {
    return { kind: 'partial', problem: failure.problem };
  }
  return failure.problem.status === 409 ? { kind: 'conflict' } : null;
}
