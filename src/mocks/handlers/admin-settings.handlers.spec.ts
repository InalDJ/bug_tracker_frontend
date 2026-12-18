import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';

import type {
  CalendarExceptionDto,
  PriorityMatrixDto,
  SettingsDto,
  WorkScheduleDto,
} from '@core/api/admin-models';
import type { TicketDto } from '@core/api/models';

import { issueToken } from '../auth/token';
import { hdMock } from '../control';
import { mockStore } from '../db';
import { mockBackendInterceptor } from '../mock-backend.interceptor';

interface Auth {
  headers: Record<string, string>;
}

describe('mock admin settings handlers', () => {
  let http: HttpClient;

  beforeEach(() => {
    hdMock.reset(false);
    hdMock.setLatency(0, 0);
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withInterceptors([mockBackendInterceptor]))],
    });
    http = TestBed.inject(HttpClient);
  });

  afterEach(() => {
    vi.useRealTimers();
    hdMock.setLatency(150, 400);
  });

  function as(username: string): Auth {
    const user = mockStore.db().users.find((candidate) => candidate.username === username);
    if (!user) {
      throw new Error(`No user "${username}" in the seed`);
    }
    return { headers: { Authorization: `Bearer ${issueToken(user, new Date()).accessToken}` } };
  }

  function get<T>(path: string): Promise<T> {
    return firstValueFrom(http.get<T>(`/api/admin/${path}`, as('admin')));
  }

  function put<T>(path: string, body: unknown): Promise<T> {
    return firstValueFrom(http.put<T>(`/api/admin/${path}`, body, as('admin')));
  }

  async function putSettings(changes: Record<string, unknown>): Promise<SettingsDto> {
    return put<SettingsDto>('settings', { ...(await get<SettingsDto>('settings')), ...changes });
  }

  async function putMonday(changes: Record<string, unknown>): Promise<WorkScheduleDto> {
    const { days } = await get<WorkScheduleDto>('calendar/schedule');
    return put<WorkScheduleDto>('calendar/schedule', {
      days: days.map((day) => (day.dayOfWeek === 1 ? { ...day, ...changes } : day)),
    });
  }

  function holiday(date: string, description: string | null = null): CalendarExceptionDto {
    return {
      date,
      working: false,
      startTime: null,
      endTime: null,
      breakStart: null,
      breakEnd: null,
      description,
    };
  }

  it('saves the settings and ignores the timezone', async () => {
    const before = await get<SettingsDto>('settings');
    await putSettings({ slaWarningThresholdPercent: 70, timezone: 'Mars/Olympus' });
    expect(await get<SettingsDto>('settings')).toEqual({ ...before, slaWarningThresholdPercent: 70 });
  });

  it.each([49, 96])('rejects the threshold %i', async (value) => {
    await expect(putSettings({ slaWarningThresholdPercent: value })).rejects.toMatchObject({
      status: 400,
      error: { errors: [{ field: 'slaWarningThresholdPercent' }] },
    });
  });

  it('validates the factors and the default norms', async () => {
    const { priorityFactors } = await get<SettingsDto>('settings');
    await expect(putSettings({ priorityFactors: { ...priorityFactors, HIGH: 0.15 } })).rejects.toMatchObject({
      status: 400,
      error: { errors: [{ field: 'priorityFactors.HIGH' }] },
    });
    await expect(
      putSettings({ slaDefaultResponseMinutes: 100, slaDefaultResolutionMinutes: 50 }),
    ).rejects.toMatchObject({ status: 400, error: { errors: [{ field: 'slaDefaultResolutionMinutes' }] } });
  });

  it('requires nine distinct matrix cells', async () => {
    const { entries } = await get<PriorityMatrixDto>('priority-matrix');
    for (const broken of [entries.slice(1), [...entries.slice(1), entries[1]]]) {
      await expect(put('priority-matrix', { entries: broken })).rejects.toMatchObject({
        status: 400,
        error: { errors: [{ field: 'entries' }] },
      });
    }
    const saved = await put<PriorityMatrixDto>('priority-matrix', { entries: [...entries].reverse() });
    expect(saved.entries[0]).toMatchObject({ impact: 'HIGH', urgency: 'HIGH' });
  });

  it('validates the weekly schedule', async () => {
    const { days } = await get<WorkScheduleDto>('calendar/schedule');
    await expect(
      put('calendar/schedule', { days: days.map((day) => ({ ...day, working: false })) }),
    ).rejects.toMatchObject({
      status: 422,
      error: { code: 'SCHEDULE_NO_WORKING_DAYS', errors: [{ field: 'days' }] },
    });
    await expect(
      putMonday({ working: true, startTime: '18:00', endTime: '09:00', breakStart: null, breakEnd: null }),
    ).rejects.toMatchObject({ status: 400, error: { errors: [{ field: 'days[0].endTime' }] } });
    await expect(
      putMonday({
        working: true,
        startTime: '09:00',
        endTime: '18:00',
        breakStart: '08:00',
        breakEnd: '10:00',
      }),
    ).rejects.toMatchObject({ status: 400, error: { errors: [{ field: 'days[0].breakStart' }] } });
  });

  it('filters, replaces and deletes calendar exceptions', async () => {
    await put('calendar/exceptions/2026-03-09', holiday('2026-03-09', 'Перенос'));
    await put('calendar/exceptions/2027-01-01', holiday('2027-01-01'));
    await put('calendar/exceptions/2026-03-09', holiday('2026-03-09', ' Выходной '));

    expect(await get<CalendarExceptionDto[]>('calendar/exceptions?year=2026')).toEqual([
      holiday('2026-03-09', 'Выходной'),
    ]);
    await expect(put('calendar/exceptions/2026-03-10', holiday('2026-03-09'))).rejects.toMatchObject({
      status: 400,
      error: { errors: [{ field: 'date' }] },
    });
    const remove = () =>
      firstValueFrom(
        http.delete('/api/admin/calendar/exceptions/2026-03-09', { ...as('admin'), observe: 'response' }),
      );
    expect((await remove()).status).toBe(204);
    await expect(remove()).rejects.toMatchObject({ status: 404 });
  });

  it('moves the deadline of a new ticket past a non-working day', async () => {
    // Среда, середина рабочего дня.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 5, 10, 12, 0));
    const deadline = async (): Promise<number> => {
      const body = { title: 'Нет сети', description: 'Пропал доступ', categoryId: 3 };
      const { id } = await firstValueFrom(http.post<TicketDto>('/api/tickets', body, as('user')));
      const ticket = mockStore.db().tickets.find((item) => item.id === id);
      return Date.parse(ticket?.responseDueAt ?? '');
    };
    const before = await deadline();
    await put('calendar/exceptions/2026-06-10', holiday('2026-06-10'));
    expect(await deadline()).toBeGreaterThan(before);
  });
});
