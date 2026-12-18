import { TestBed } from '@angular/core/testing';
import { FormControl } from '@angular/forms';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';

import type { GroupDto, UserLookupDto } from '@core/api/models';

import { UserPicker } from './user-picker';

const GROUPS: GroupDto[] = [
  { id: 1, name: 'Сеть', members: [], categoryIds: [] },
  { id: 2, name: 'Рабочие места', members: [], categoryIds: [] },
  { id: 3, name: 'Пустая', members: [], categoryIds: [] },
];

const USERS: UserLookupDto[] = [
  { id: 10, fullName: 'Яков Орлов', role: 'EXECUTOR', groupIds: [1] },
  { id: 11, fullName: 'Анна Белова', role: 'OPERATOR', groupIds: [1, 2] },
  { id: 12, fullName: 'Петр Сомов', role: 'EXECUTOR', groupIds: [] },
];

describe('UserPicker', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [{ provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } }],
    });
  });

  async function setup(initial: number | null = null) {
    const control = new FormControl<number | null>(initial);
    const fixture = TestBed.createComponent(UserPicker);
    fixture.componentRef.setInput('users', USERS);
    fixture.componentRef.setInput('groups', GROUPS);
    fixture.componentRef.setInput('control', control);
    fixture.componentRef.setInput('label', 'Исполнитель');
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    const input = host.querySelector('input')!;
    const clearButton = () => host.querySelector<HTMLButtonElement>('[aria-label="Очистить: Исполнитель"]');
    const open = async () => {
      input.focus();
      input.dispatchEvent(new Event('focusin'));
      await fixture.whenStable();
    };
    const type = async (value: string) => {
      await open();
      input.value = value;
      input.dispatchEvent(new Event('input'));
      await fixture.whenStable();
    };
    return { fixture, control, host, input, clearButton, open, type };
  }

  function sections(): { name: string; users: string[] }[] {
    return Array.from(document.querySelectorAll('mat-optgroup')).map((group) => ({
      name: group.querySelector('.mat-mdc-optgroup-label')?.textContent?.trim() ?? '',
      users: Array.from(group.querySelectorAll('mat-option')).map((option) =>
        option.textContent!.replace(/\s+/g, ' ').trim(),
      ),
    }));
  }

  it('groups users, sorts them and hides empty groups', async () => {
    const { open } = await setup();

    await open();

    expect(sections()).toEqual([
      { name: 'Сеть', users: ['Анна Белова Оператор', 'Яков Орлов Исполнитель'] },
      { name: 'Рабочие места', users: ['Анна Белова Оператор'] },
      { name: 'Без группы', users: ['Петр Сомов Исполнитель'] },
    ]);
  });

  it('filters by the full name ignoring case', async () => {
    const { type } = await setup();

    await type('орл');

    expect(sections()).toEqual([{ name: 'Сеть', users: ['Яков Орлов Исполнитель'] }]);
  });

  it('writes the selected user into the control', async () => {
    const { fixture, control, input, open } = await setup();
    await open();

    document.querySelector<HTMLElement>('mat-option')!.click();
    await fixture.whenStable();

    expect(control.value).toBe(11);
    expect(input.value).toBe('Анна Белова');
  });

  it('clears the value', async () => {
    const { fixture, control, input, clearButton } = await setup(12);

    clearButton()!.click();
    await fixture.whenStable();

    expect(control.value).toBeNull();
    expect(input.value).toBe('');
    expect(clearButton()).toBeNull();
  });

  it('follows a value set from outside', async () => {
    const { fixture, control, input } = await setup();

    control.setValue(10);
    await fixture.whenStable();

    expect(input.value).toBe('Яков Орлов');
  });
});
