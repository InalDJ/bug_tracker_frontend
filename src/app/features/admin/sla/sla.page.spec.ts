import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import type { PriorityMatrixDto, SettingsDto } from '@core/api/admin-models';
import { NotifyService } from '@shared/notify/notify.service';

import { SlaPage } from './sla.page';

const SETTINGS: SettingsDto = {
  slaWarningThresholdPercent: 80,
  slaDefaultResponseMinutes: 240,
  slaDefaultResolutionMinutes: 1440,
  priorityFactors: { CRITICAL: 0.5, HIGH: 0.8, MEDIUM: 1, LOW: 1.5 },
  autoCloseWorkingDays: 3,
  maxAssignmentsPerExecutor: 10,
  timezone: 'Europe/Moscow',
};

const LEVELS = ['HIGH', 'MEDIUM', 'LOW'] as const;
const MATRIX: PriorityMatrixDto = {
  entries: LEVELS.flatMap((impact) =>
    LEVELS.map((urgency) => ({ impact, urgency, priority: 'MEDIUM' as const })),
  ),
};

describe('SlaPage', () => {
  let fixture: ComponentFixture<SlaPage>;
  let http: HttpTestingController;
  const notify = { success: vi.fn(), error: vi.fn() };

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
    fixture = TestBed.createComponent(SlaPage);
    fixture.detectChanges();
    http.expectOne('/api/admin/settings').flush(SETTINGS);
    http.expectOne('/api/admin/priority-matrix').flush(MATRIX);
    render();
  });

  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;

  function render(): void {
    fixture.detectChanges();
    TestBed.tick();
  }

  function input(selector: string): HTMLInputElement {
    const found = root().querySelector<HTMLInputElement>(selector);
    if (!found) {
      throw new Error(`No input ${selector}`);
    }
    return found;
  }

  const resolutionHours = () => input('fieldset fieldset:nth-of-type(2) input[formcontrolname="hours"]');

  function type(target: HTMLInputElement, value: string): void {
    target.value = value;
    target.dispatchEvent(new Event('input'));
    render();
  }

  function submit(): void {
    input('button[type="submit"]').click();
    render();
  }

  function reject(field: string, message: string): void {
    http.expectOne('/api/admin/settings').flush(
      {
        title: 'Ошибка',
        status: 400,
        code: 'VALIDATION_FAILED',
        detail: 'Ошибка',
        errors: [{ field, message }],
      },
      { status: 400, statusText: 'Bad Request' },
    );
    render();
  }

  const priorityFactorInput = () =>
    input('fieldset[formgroupname="priorityFactors"] mat-form-field:nth-of-type(2) input');

  it('shows the loaded values', () => {
    expect(input('input[formcontrolname="slaWarningThresholdPercent"]').value).toBe('80');
    expect(resolutionHours().value).toBe('24');
    expect(priorityFactorInput().value).toBe('0.8');
    expect(root().textContent).toContain('Часовой пояс: Europe/Moscow');
  });

  it('blocks a factor with two decimals', () => {
    type(priorityFactorInput(), '0.15');
    submit();

    http.expectNone('/api/admin/settings');
    expect(priorityFactorInput().closest('mat-form-field')?.textContent).toContain(
      'От 0,1 до 10 с шагом 0,1',
    );
  });

  it('shows a server factor error under its field', () => {
    submit();
    reject('priorityFactors.HIGH', 'Серверная ошибка коэффициента');

    const field = priorityFactorInput().closest('mat-form-field');
    expect(field?.textContent).toContain('Высокий');
    expect(field?.textContent).toContain('Серверная ошибка коэффициента');
  });

  it('shows a server resolution error under the resolution hours', () => {
    submit();
    reject('slaDefaultResolutionMinutes', 'Слишком малый норматив');

    expect(resolutionHours().closest('mat-form-field')?.textContent).toContain('Слишком малый норматив');
  });

  it('sends nine matrix entries', () => {
    input('button.save-matrix').click();

    const request = http.expectOne('/api/admin/priority-matrix');
    expect(request.request.method).toBe('PUT');
    expect((request.request.body as PriorityMatrixDto).entries).toHaveLength(9);
  });

  it('tracks unsaved changes until saved', () => {
    expect(fixture.componentInstance.hasUnsavedChanges()).toBe(false);
    type(input('input[formcontrolname="autoCloseWorkingDays"]'), '5');
    expect(fixture.componentInstance.hasUnsavedChanges()).toBe(true);

    submit();
    http.expectOne('/api/admin/settings').flush({ ...SETTINGS, autoCloseWorkingDays: 5 });

    expect(fixture.componentInstance.hasUnsavedChanges()).toBe(false);
    expect(notify.success).toHaveBeenCalledWith('Параметры сохранены');
  });
});
