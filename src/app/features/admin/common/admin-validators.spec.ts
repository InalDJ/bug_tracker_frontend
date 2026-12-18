import { FormArray, FormControl, FormGroup } from '@angular/forms';

import {
  USERNAME_PATTERN,
  atLeastOneWorkingDay,
  dayRule,
  oneDecimal,
  slaOrder,
  slaParts,
} from './admin-validators';

describe('admin validators', () => {
  const parts = (hours: number | null, minutes: number | null) =>
    new FormGroup(
      { hours: new FormControl(hours), minutes: new FormControl(minutes) },
      { validators: slaParts() },
    );

  it.each([
    ['ivan.petrov', true],
    ['a_-1', true],
    ['ab', false],
    ['с пробелом', false],
  ])('checks the username %s', (value, valid) => {
    expect(USERNAME_PATTERN.test(value)).toBe(valid);
  });

  it.each([
    [0, 1, true],
    [null, 30, true],
    [8760, 0, true],
    [0, 0, false],
    [1, 60, false],
    [1.5, 0, false],
    [8760, 1, false],
  ])('checks SLA parts %s h %s min', (hours, minutes, valid) => {
    expect(parts(hours, minutes).errors).toEqual(valid ? null : { slaRange: true });
  });

  it('requires resolution not less than response', () => {
    const form = new FormGroup(
      { response: parts(8, 0), resolution: parts(2, 0) },
      { validators: slaOrder('response', 'resolution') },
    );
    expect(form.errors).toEqual({ slaOrder: true });

    form.controls.resolution.setValue({ hours: 8, minutes: 0 });
    expect(form.errors).toBeNull();

    form.controls.resolution.setValue({ hours: 0, minutes: 0 });
    expect(form.errors).toBeNull();

    form.controls.resolution.disable();
    expect(form.errors).toBeNull();
  });

  it.each([
    [1, true],
    [1.5, true],
    [0.15, false],
  ])('checks one decimal of %s', (value, valid) => {
    expect(oneDecimal(new FormControl(value))).toEqual(valid ? null : { step: true });
  });

  const day = (working: boolean, start = '', end = '', breakStart = '', breakEnd = '') =>
    new FormGroup(
      {
        working: new FormControl(working),
        startTime: new FormControl(start),
        endTime: new FormControl(end),
        breakStart: new FormControl(breakStart),
        breakEnd: new FormControl(breakEnd),
      },
      { validators: dayRule },
    );

  it.each([
    [day(false), null],
    [day(true, '09:00', '18:00', '13:00', '14:00'), null],
    [day(true, '09:00', '18:00'), null],
    [day(true), { timeRequired: true }],
    [day(true, '18:00', '09:00'), { timeOrder: true }],
    [day(true, '09:00', '18:00', '13:00'), { breakPair: true }],
    [day(true, '09:00', '18:00', '08:00', '14:00'), { breakRange: true }],
    [day(true, '09:00', '18:00', '14:00', '13:00'), { breakRange: true }],
  ])('checks a day rule (%#)', (group, errors) => {
    expect(group.errors).toEqual(errors);
  });

  it('requires at least one working day', () => {
    const days = new FormArray([day(false), day(false)], { validators: atLeastOneWorkingDay });
    expect(days.errors).toEqual({ noWorkingDays: true });

    days.at(0).controls.working.setValue(true);
    expect(days.errors).toBeNull();
  });
});
