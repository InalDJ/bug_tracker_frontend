import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import type { WorkDayDto, WorkScheduleDto } from '@core/api/admin-models';
import { NotifyService } from '@shared/notify/notify.service';

import { CalendarPage } from './calendar.page';

const SCHEDULE: WorkScheduleDto = {
  days: ([1, 2, 3, 4, 5, 6, 7] as const).map((dayOfWeek): WorkDayDto => {
    const working = dayOfWeek <= 5;
    return {
      dayOfWeek,
      working,
      startTime: working ? '09:00' : null,
      endTime: working ? '18:00' : null,
      breakStart: working ? '13:00' : null,
      breakEnd: working ? '14:00' : null,
    };
  }),
};

describe('CalendarPage', () => {
  let fixture: ComponentFixture<CalendarPage>;
  let http: HttpTestingController;
  const notify = { success: vi.fn(), error: vi.fn() };
  const year = new Date().getFullYear();

  beforeEach(() => {
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: NotifyService, useValue: notify },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(CalendarPage);
    fixture.detectChanges();
    http.expectOne('/api/admin/calendar/schedule').flush(SCHEDULE);
    exceptionsRequest().flush([]);
    render();
  });

  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const days = () => fixture.componentInstance['scheduleForm'].controls.days.controls;

  function exceptionsRequest(): TestRequest {
    return http.expectOne((request) => request.url === '/api/admin/calendar/exceptions');
  }

  function render(): void {
    fixture.detectChanges();
    TestBed.tick();
  }

  function submit(): void {
    root().querySelector<HTMLButtonElement>('button[type="submit"]')?.click();
    render();
  }

  function toggle(day: string): void {
    root()
      .querySelector<HTMLInputElement>(`input[type="checkbox"][aria-label="Рабочий день: ${day}"]`)
      ?.click();
    render();
  }

  it('shows the server error for days under the table', () => {
    submit();

    http.expectOne('/api/admin/calendar/schedule').flush(
      {
        title: 'Ошибка',
        status: 422,
        code: 'SCHEDULE_NO_WORKING_DAYS',
        detail: 'Ошибка',
        errors: [{ field: 'days', message: 'Нужен хотя бы один рабочий день' }],
      },
      { status: 422, statusText: 'Unprocessable Entity' },
    );
    render();

    expect(root().querySelector('.days-error')?.textContent).toContain('Нужен хотя бы один рабочий день');
  });

  it('blocks saving when every day is off', () => {
    for (const day of ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница']) {
      toggle(day);
    }
    submit();

    http.expectNone('/api/admin/calendar/schedule');
    expect(root().querySelector('.days-error')?.textContent).toContain('Нужен хотя бы один рабочий день');
  });

  it('shows a break outside the working day', () => {
    days()[0]?.controls.breakStart.setValue('08:00');
    submit();

    http.expectNone('/api/admin/calendar/schedule');
    expect(root().textContent).toContain('Перерыв внутри рабочего дня');
  });

  it('fills default times for a day switched on and sends nulls for days off', () => {
    toggle('Суббота');
    submit();

    const body = http.expectOne('/api/admin/calendar/schedule').request.body as WorkScheduleDto;
    expect(body.days[5]).toMatchObject({ working: true, startTime: '09:00', endTime: '18:00' });
    expect(body.days[6]).toMatchObject({ working: false, startTime: null, breakEnd: null });
  });

  it('requests the selected year', () => {
    fixture.componentInstance['yearControl'].setValue(year + 1);

    expect(exceptionsRequest().request.params.get('year')).toBe(String(year + 1));
  });
});
