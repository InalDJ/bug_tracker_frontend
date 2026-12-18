import { TestBed } from '@angular/core/testing';
import { FormControl } from '@angular/forms';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';

import type { CategoryDto } from '@core/api/models';

import { CategorySelect } from './category-select';

function category(id: number, name: string, children: CategoryDto[] = []): CategoryDto {
  return {
    id,
    name,
    parentId: null,
    active: true,
    slaResponseMinutes: null,
    slaResolutionMinutes: null,
    effectiveSlaResponseMinutes: 1440,
    effectiveSlaResolutionMinutes: 2400,
    defaultPriority: null,
    groupIds: [],
    children,
  };
}

const CATEGORIES = [category(1, 'Рабочая станция', [category(11, 'Принтеры')]), category(2, 'Сеть')];

describe('CategorySelect', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [{ provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } }],
    });
  });

  async function setup(initial: number | null = null) {
    const control = new FormControl<number | null>(initial);
    const fixture = TestBed.createComponent(CategorySelect);
    fixture.componentRef.setInput('categories', CATEGORIES);
    fixture.componentRef.setInput('control', control);
    fixture.componentRef.setInput('label', 'Категория');
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    return { control, fixture, host, input: host.querySelector('input')! };
  }

  function options(): HTMLElement[] {
    return Array.from(document.querySelectorAll<HTMLElement>('mat-option'));
  }

  it('filters by substring and selects an option', async () => {
    const { control, fixture, input } = await setup();

    input.focus();
    input.dispatchEvent(new Event('focusin'));
    input.value = 'принт';
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();

    await vi.waitFor(() =>
      expect(options().map((o) => o.textContent?.trim())).toEqual(['Рабочая станция / Принтеры']),
    );
    options()[0]!.click();
    await fixture.whenStable();

    expect(control.value).toBe(11);
    await vi.waitFor(() => expect(input.value).toBe('Рабочая станция / Принтеры'));
  });

  it('clears the value with the button', async () => {
    const { control, fixture, host, input } = await setup(2);
    await vi.waitFor(() => expect(input.value).toBe('Сеть'));

    host.querySelector<HTMLButtonElement>('button[aria-label="Очистить: Категория"]')!.click();
    await fixture.whenStable();

    expect(control.value).toBeNull();
    await vi.waitFor(() => expect(input.value).toBe(''));
    expect(host.querySelector('button')).toBeNull();
  });

  it('sets null when the text is erased', async () => {
    const { control, input } = await setup(2);

    input.value = '';
    input.dispatchEvent(new Event('input'));

    expect(control.value).toBeNull();
  });

  it('follows external value and disabled state', async () => {
    const { control, fixture, input } = await setup();

    control.setValue(11);
    await fixture.whenStable();
    await vi.waitFor(() => expect(input.value).toBe('Рабочая станция / Принтеры'));

    control.disable();
    await fixture.whenStable();
    expect(input.disabled).toBe(true);
  });
});
