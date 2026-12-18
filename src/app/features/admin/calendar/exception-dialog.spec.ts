import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';

import { ExceptionDialog, ExceptionDialogData } from './exception-dialog';

const URL = '/api/admin/calendar/exceptions/2026-03-09';

describe('ExceptionDialog', () => {
  let http: HttpTestingController;
  let ref: MatDialogRef<ExceptionDialog>;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
  });

  async function open(data: ExceptionDialogData = { year: 2026, existingDates: [] }): Promise<void> {
    ref = TestBed.inject(MatDialog).open(ExceptionDialog, { data });
    TestBed.tick();
    await firstValueFrom(ref.afterOpened());
    form().controls.date.setValue(new Date(2026, 2, 9));
  }

  const form = () => ref.componentInstance['form'];

  function element(selector: string): HTMLElement {
    const found = document.querySelector<HTMLElement>(`hd-exception-dialog ${selector}`);
    if (!found) {
      throw new Error(`No element ${selector}`);
    }
    return found;
  }

  function submit(): void {
    element('button[type="submit"]').click();
    TestBed.tick();
  }

  it('sends a holiday without times', async () => {
    await open();
    submit();

    expect(http.expectOne(URL).request.body).toEqual({
      date: '2026-03-09',
      working: false,
      startTime: null,
      endTime: null,
      breakStart: null,
      breakEnd: null,
      description: null,
    });
  });

  it('blocks a working day that ends before it starts', async () => {
    await open();
    form().patchValue({ working: true, startTime: '18:00', endTime: '09:00' });
    submit();

    http.expectNone(URL);
    expect(element('mat-dialog-content').textContent).toContain('Начало раньше конца');
  });

  it('shows a server date error under the date', async () => {
    await open();
    submit();

    http.expectOne(URL).flush(
      {
        title: 'Ошибка',
        status: 400,
        code: 'VALIDATION_FAILED',
        detail: 'Ошибка',
        errors: [{ field: 'date', message: 'Неверная дата' }],
      },
      { status: 400, statusText: 'Bad Request' },
    );

    await vi.waitFor(() => {
      TestBed.tick();
      const input = element('input[formcontrolname="date"]');
      expect(input.closest('mat-form-field')?.textContent).toContain('Неверная дата');
      expect(document.activeElement).toBe(input);
    });
  });
});
