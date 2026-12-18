import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { MatDialog } from '@angular/material/dialog';
import { Subject } from 'rxjs';

import type { ApiProblem, TicketDto } from '@core/api/models';

import { ActionDialog, type ActionDialogData } from './action-dialog';
import { StepFailedError } from './action-runner';
import { buildActions } from './ticket-actions';

const TICKET = {
  id: 5,
  status: 'IN_PROGRESS',
  allowedTransitions: ['RESOLVED'],
  requester: { id: 1 },
  permissions: { canEscalate: false },
} as TicketDto;

const RESOLVE = buildActions(TICKET, { id: 2, role: 'EXECUTOR' })[0]!;

function problem(status: number, extra: Partial<ApiProblem> = {}): ApiProblem {
  return { status, title: 'Error', detail: 'Что-то пошло не так', code: 'INTERNAL_ERROR', ...extra };
}

describe('ActionDialog', () => {
  let result$: Subject<TicketDto>;
  let submit: ReturnType<typeof vi.fn<ActionDialogData['submit']>>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [{ provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } }],
    });
    result$ = new Subject<TicketDto>();
    submit = vi.fn<ActionDialogData['submit']>(() => result$);
  });

  afterEach(() => TestBed.inject(MatDialog).closeAll());

  async function open() {
    const ref = TestBed.inject(MatDialog).open(ActionDialog, {
      data: { action: RESOLVE, submit },
    });
    const close = vi.spyOn(ref, 'close');
    await stable();
    const container = document.querySelector<HTMLElement>('mat-dialog-container')!;
    return { ref, close, container };
  }

  async function stable(): Promise<void> {
    await TestBed.inject(ApplicationRef).whenStable();
  }

  async function send(container: HTMLElement, text: string): Promise<void> {
    const textarea = container.querySelector('textarea')!;
    textarea.value = text;
    textarea.dispatchEvent(new Event('input'));
    Array.from(container.querySelectorAll('button'))
      .find((button) => button.textContent?.trim() === 'Отметить решенной')!
      .click();
    await stable();
  }

  it('does not submit without the required text', async () => {
    const { container } = await open();

    await send(container, '  ');

    expect(submit).not.toHaveBeenCalled();
    expect(container.textContent).toContain('Введите текст');
  });

  it('closes with the ticket when done', async () => {
    const { close, container } = await open();

    await send(container, 'Готово');
    result$.next(TICKET);

    expect(submit).toHaveBeenCalledWith('Готово');
    expect(close).toHaveBeenCalledWith({ kind: 'done', ticket: TICKET });
  });

  it('closes on a conflict', async () => {
    const { close, container } = await open();

    await send(container, 'Готово');
    result$.error(new StepFailedError(problem(409), 0));

    expect(close).toHaveBeenCalledWith({ kind: 'conflict' });
  });

  it('closes after a partial failure', async () => {
    const { close, container } = await open();

    await send(container, 'Готово');
    result$.error(new StepFailedError(problem(500), 1));

    expect(close).toHaveBeenCalledWith({ kind: 'partial', problem: problem(500) });
  });

  it('shows a server field error under the field', async () => {
    const { close, container } = await open();

    await send(container, 'Готово');
    result$.error(
      new StepFailedError(problem(400, { errors: [{ field: 'resolution', message: 'Слишком коротко' }] }), 0),
    );
    await stable();

    expect(close).not.toHaveBeenCalled();
    expect(container.querySelector('mat-error')?.textContent).toContain('Слишком коротко');
    expect(container.querySelector('hd-inline-alert')).toBeNull();
  });

  it('cannot be closed while the request is pending', async () => {
    const { ref, container } = await open();

    await send(container, 'Готово');
    expect(ref.disableClose).toBe(true);

    result$.error(new StepFailedError(problem(422), 0));
    await stable();

    expect(ref.disableClose).toBe(false);
    expect(container.querySelector('hd-inline-alert')?.textContent).toContain('Что-то пошло не так');
  });

  it('does not close after being destroyed during a request', async () => {
    const { ref, close, container } = await open();
    await send(container, 'Готово');

    ref.close();
    await vi.waitFor(() => expect(result$.observed).toBe(false));
    result$.next(TICKET);

    expect(close).toHaveBeenCalledTimes(1);
  });
});
