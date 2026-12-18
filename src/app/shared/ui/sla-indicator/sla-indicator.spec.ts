import { TestBed } from '@angular/core/testing';
import { MatIconTestingModule } from '@angular/material/icon/testing';

import type { SlaBriefDto } from '@core/api/models';

import { SlaIndicator } from './sla-indicator';

function due(hours: number, minutes: number): string {
  return new Date(2026, 5, 10, hours, minutes).toISOString();
}

async function render(sla: SlaBriefDto, mode: 'compact' | 'full' = 'compact'): Promise<HTMLElement> {
  const fixture = TestBed.createComponent(SlaIndicator);
  fixture.componentRef.setInput('sla', sla);
  fixture.componentRef.setInput('mode', mode);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

function text(element: HTMLElement, selector: string): string | undefined {
  return element.querySelector(selector)?.textContent?.trim();
}

describe('SlaIndicator', () => {
  beforeEach(() => {
    // Подменяется только Date: планировщику zoneless нужны настоящие таймеры.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 5, 10, 12, 0));
    TestBed.configureTestingModule({ imports: [MatIconTestingModule] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it.each<[SlaBriefDto, string, string, string, string]>([
    [
      { state: 'OK', activeTarget: 'RESPONSE', activeDueAt: due(14, 0) },
      'В норме',
      'timer',
      'до 10.06 14:00, через 2 ч',
      'SLA в норме: ответить до 10.06 14:00, через 2 ч',
    ],
    [
      { state: 'WARNING', activeTarget: 'RESOLUTION', activeDueAt: due(13, 10) },
      'Под угрозой',
      'warning',
      'до 10.06 13:10, через 1 ч 10 мин',
      'SLA под угрозой: решить до 10.06 13:10, через 1 ч 10 мин',
    ],
    [
      { state: 'BREACHED', activeTarget: 'RESOLUTION', activeDueAt: due(11, 25) },
      'Нарушен',
      'error',
      'до 10.06 11:25, просрочено на 35 мин',
      'SLA нарушен: решить до 10.06 11:25, просрочено на 35 мин',
    ],
  ])('shows text, icon and due time for an active SLA', async (sla, label, icon, dueText, full) => {
    const element = await render(sla);

    expect(text(element, '.hd-chip')).toBe(label);
    expect(element.querySelector('mat-icon')?.getAttribute('data-mat-icon-name')).toBe(icon);
    expect(text(element, '.sla-due')).toBe(dueText);
    expect(text(element, '.hd-visually-hidden')).toBe(full);
    expect(element.querySelector('span[aria-label]')).toBeNull();
  });

  it('shows text and icon for MET without a due time', async () => {
    const element = await render({ state: 'MET', activeTarget: null, activeDueAt: null });

    expect(text(element, '.hd-chip')).toBe('Выполнен');
    expect(element.querySelector('mat-icon')?.getAttribute('data-mat-icon-name')).toBe('check');
    expect(element.querySelector('.sla-due')).toBeNull();
    expect(text(element, '.hd-visually-hidden')).toBe('SLA выполнен');
  });

  it('shows a dash for NOT_APPLICABLE', async () => {
    const element = await render({ state: 'NOT_APPLICABLE', activeTarget: null, activeDueAt: null });

    expect(text(element, '.sla-none')).toBe('-');
    expect(element.querySelector('.hd-chip')).toBeNull();
    expect(text(element, '.hd-visually-hidden')).toBe('SLA не применяется');
    expect(element.querySelector('span[aria-label]')).toBeNull();
  });

  it('puts the full text into the chip in full mode', async () => {
    const element = await render(
      { state: 'WARNING', activeTarget: 'RESOLUTION', activeDueAt: due(13, 10) },
      'full',
    );

    expect(text(element, '.hd-chip')).toBe('SLA под угрозой: решить до 10.06 13:10, через 1 ч 10 мин');
    expect(element.querySelector('.sla-due')).toBeNull();
  });
});
