import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { MatDialog } from '@angular/material/dialog';

import type { TicketDto } from '@core/api/models';

import { ClassificationDialog } from './classification-dialog';

const MATRIX = {
  entries: [
    { impact: 'HIGH', urgency: 'HIGH', priority: 'CRITICAL' },
    { impact: 'LOW', urgency: 'HIGH', priority: 'MEDIUM' },
  ],
};

function ticket(patch: Partial<TicketDto> = {}): TicketDto {
  return {
    id: 5,
    version: 3,
    category: null,
    priority: 'LOW',
    impact: 'HIGH',
    urgency: 'HIGH',
    ...patch,
  } as TicketDto;
}

describe('ClassificationDialog', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    TestBed.inject(MatDialog).closeAll();
    http.verify();
  });

  // `whenStable` ждал бы незавершенные запросы, поэтому только `tick`.
  function tick(): void {
    TestBed.inject(ApplicationRef).tick();
  }

  function open(data: TicketDto, matrixFails = false) {
    TestBed.inject(MatDialog).open(ClassificationDialog, { data: { ticket: data } });
    http.expectOne('/api/categories').flush([]);
    const matrix = http.expectOne('/api/priority-matrix');
    if (matrixFails) {
      matrix.error(new ProgressEvent('error'));
    } else {
      matrix.flush(MATRIX);
    }
    tick();
    const container = document.querySelector<HTMLElement>('mat-dialog-container')!;
    const save = () => {
      Array.from(container.querySelectorAll('button'))
        .find((button) => button.textContent?.trim() === 'Сохранить')!
        .click();
      tick();
    };
    return { container, save };
  }

  it('updates the matrix preview', () => {
    const { container } = open(ticket());
    expect(container.querySelector('.preview')?.textContent).toContain('Критический');

    container.querySelector<HTMLElement>('mat-select[formcontrolname="impact"]')!.click();
    tick();
    Array.from(document.querySelectorAll<HTMLElement>('mat-option'))
      .find((option) => option.textContent?.trim() === 'Низкое')!
      .click();
    tick();

    expect(container.querySelector('.preview')?.textContent).toContain('Средний');
  });

  it('sends impact and urgency with the version in matrix mode', () => {
    const { save } = open(ticket());

    save();
    const request = http.expectOne('/api/tickets/5/classification');
    request.flush(ticket());

    expect(request.request.method).toBe('PATCH');
    expect(request.request.body).toEqual({ categoryId: null, version: 3, impact: 'HIGH', urgency: 'HIGH' });
  });

  it('sends only the priority in manual mode', () => {
    const { save } = open(ticket({ impact: null, urgency: null }));

    save();
    const request = http.expectOne('/api/tickets/5/classification');
    request.flush(ticket());

    expect(request.request.body).toEqual({ categoryId: null, version: 3, priority: 'LOW' });
  });

  it('explains a missing matrix', () => {
    const { container } = open(ticket(), true);

    expect(container.textContent).toContain('Приоритет будет рассчитан после сохранения');
    expect(container.querySelector('.preview')).toBeNull();
  });
});
