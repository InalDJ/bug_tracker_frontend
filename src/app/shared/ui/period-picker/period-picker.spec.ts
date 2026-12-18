import { BreakpointObserver } from '@angular/cdk/layout';
import { TestBed } from '@angular/core/testing';
import { FormGroup } from '@angular/forms';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { MatDateRangePicker } from '@angular/material/datepicker';
import { By } from '@angular/platform-browser';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { IsoPeriod, REPORT_TODAY } from './period';
import { PeriodPicker } from './period-picker';

const LAST_30: IsoPeriod = { start: '2026-05-20', end: '2026-06-18' };

async function setup(options: { presets?: boolean; mobile?: boolean } = {}) {
  TestBed.configureTestingModule({
    providers: [
      { provide: REPORT_TODAY, useValue: () => new Date(2026, 5, 18) },
      {
        provide: BreakpointObserver,
        useValue: { observe: () => of({ matches: options.mobile ?? false, breakpoints: {} }) },
      },
      { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
    ],
  });
  const fixture = TestBed.createComponent(PeriodPicker);
  fixture.componentRef.setInput('value', LAST_30);
  fixture.componentRef.setInput('presets', options.presets ?? true);
  const emitted = vi.fn();
  fixture.componentInstance.valueChange.subscribe(emitted);
  fixture.autoDetectChanges();
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;

  const toggle = (label: string) =>
    Array.from(el.querySelectorAll('mat-button-toggle')).find((t) => t.textContent?.trim() === label)!;
  const click = async (label: string) => {
    toggle(label).querySelector('button')!.click();
    await fixture.whenStable();
  };
  const type = async (selector: string, value: string) => {
    const input = el.querySelector<HTMLInputElement>(selector)!;
    input.value = value;
    for (const event of ['input', 'change', 'blur']) input.dispatchEvent(new Event(event));
    fixture.detectChanges();
    await fixture.whenStable();
  };
  return { fixture, el, emitted, toggle, click, type };
}

describe('PeriodPicker', () => {
  it('selects the preset matching the value', async () => {
    const { el, toggle } = await setup();

    expect(toggle('30 дней').classList).toContain('mat-button-toggle-checked');
    expect(el.textContent).toContain('с 20.05.2026 по 18.06.2026');
    expect(el.querySelector('mat-date-range-input')).toBeNull();
  });

  it('emits the preset period', async () => {
    const { emitted, click } = await setup();

    await click('7 дней');

    expect(emitted).toHaveBeenCalledWith({ start: '2026-06-12', end: '2026-06-18' });
  });

  it('opens the range field for a custom period without emitting', async () => {
    const { el, emitted, click } = await setup();

    await click('Свой период');

    expect(el.querySelector('mat-date-range-input')).not.toBeNull();
    expect(emitted).not.toHaveBeenCalled();
  });

  it('emits a valid typed range', async () => {
    const { emitted, click, type } = await setup();
    await click('Свой период');

    await type('.mat-start-date', '01.06.2026');
    await type('.mat-end-date', '10.06.2026');

    expect(emitted).toHaveBeenLastCalledWith({ start: '2026-06-01', end: '2026-06-10' });
  });

  it('shows an error and does not emit for a too long range', async () => {
    const { fixture, el, emitted, click, type } = await setup();
    await click('Свой период');

    await type('.mat-start-date', '01.01.2024');
    await type('.mat-end-date', '10.03.2026');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(el.textContent).toContain('Период не больше 731 дня');
    expect(emitted).not.toHaveBeenCalled();
  });

  it('shows the length error for a range committed from the calendar popup', async () => {
    const { fixture, el, emitted, click } = await setup();
    await click('Свой период');
    const { form } = fixture.componentInstance as unknown as { form: FormGroup };

    form.setValue({ start: new Date(2024, 0, 1), end: new Date(2026, 2, 10) });
    fixture.debugElement.query(By.directive(MatDateRangePicker)).componentInstance.closedStream.emit();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(el.querySelector('mat-error')?.textContent).toContain('Период не больше 731 дня');
    expect(emitted).not.toHaveBeenCalled();
  });

  it('emits when only the start date changes', async () => {
    const { emitted, click, type } = await setup();
    await click('Свой период');

    await type('.mat-start-date', '01.06.2026');

    expect(emitted).toHaveBeenLastCalledWith({ start: '2026-06-01', end: '2026-06-18' });
  });

  it('selects the preset when the value changes to it from outside', async () => {
    const { fixture, el, toggle, click } = await setup();
    await click('Свой период');

    fixture.componentRef.setInput('value', { start: '2026-06-12', end: '2026-06-18' });
    await fixture.whenStable();

    expect(toggle('7 дней').classList).toContain('mat-button-toggle-checked');
    expect(el.querySelector('mat-date-range-input')).toBeNull();
  });

  it('renders only the range field without presets', async () => {
    const { el } = await setup({ presets: false });

    expect(el.querySelector('mat-button-toggle-group')).toBeNull();
    expect(el.querySelector('mat-select')).toBeNull();
    expect(el.querySelector('mat-date-range-input')).not.toBeNull();
  });

  it('renders a select on mobile', async () => {
    const { el } = await setup({ mobile: true });

    expect(el.querySelector('mat-select')).not.toBeNull();
    expect(el.querySelector('mat-button-toggle-group')).toBeNull();
  });
});
