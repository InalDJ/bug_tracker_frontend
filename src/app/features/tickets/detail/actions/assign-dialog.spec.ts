import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { MatDialog } from '@angular/material/dialog';

import type { TicketDto, UserRole } from '@core/api/models';

import { AssignDialog } from './assign-dialog';

const TICKET = {
  id: 5,
  version: 3,
  assignee: null,
  group: { id: 1, name: 'Сеть' },
} as unknown as TicketDto;

describe('AssignDialog', () => {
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

  function open(role: UserRole) {
    const ref = TestBed.inject(MatDialog).open(AssignDialog, {
      data: { ticket: TICKET, me: { id: 9, role } },
    });
    const close = vi.spyOn(ref, 'close');
    http.expectOne('/api/groups').flush([{ id: 1, name: 'Сеть', members: [], categoryIds: [] }]);
    http
      .expectOne((request) => request.url === '/api/users')
      .flush([{ id: 9, fullName: 'Яков Орлов', role: 'EXECUTOR', groupIds: [1] }]);
    tick();
    const container = document.querySelector<HTMLElement>('mat-dialog-container')!;
    const button = (text: string) =>
      Array.from(container.querySelectorAll('button')).find((b) => b.textContent?.trim() === text);
    const click = (text: string) => {
      button(text)!.click();
      tick();
    };
    return { close, button, click };
  }

  it('hides "assign me" for an administrator', () => {
    const { button } = open('ADMIN');

    expect(button('Назначить меня')).toBeUndefined();
  });

  it('sends both fields and the version', () => {
    const { close, click } = open('EXECUTOR');

    click('Назначить меня');
    click('Назначить');
    const request = http.expectOne('/api/tickets/5/assignee');
    request.flush(TICKET);

    expect(request.request.method).toBe('PATCH');
    expect(request.request.body).toEqual({ assigneeId: 9, groupId: 1, version: 3 });
    expect(close).toHaveBeenCalledWith({ kind: 'done', ticket: TICKET });
  });

  it('closes on a conflict', () => {
    const { close, click } = open('OPERATOR');

    click('Назначить');
    http
      .expectOne('/api/tickets/5/assignee')
      .flush(
        { status: 409, title: 'Conflict', detail: 'Заявка изменена', code: 'VERSION_CONFLICT' },
        { status: 409, statusText: 'Conflict' },
      );

    expect(close).toHaveBeenCalledWith({ kind: 'conflict' });
  });
});
