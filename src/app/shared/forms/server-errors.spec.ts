import { FormArray, FormControl, FormGroup } from '@angular/forms';

import type { ApiProblem } from '@core/api/models';

import { applyServerErrors } from './server-errors';

describe('applyServerErrors', () => {
  const createForm = () => new FormGroup({ title: new FormControl('') });
  const problem = (errors?: ApiProblem['errors']): ApiProblem => ({
    title: 'Ошибка',
    status: 400,
    detail: 'Проверьте введенные данные.',
    code: 'VALIDATION_FAILED',
    errors,
  });

  it('sets errors on matching controls and returns null', () => {
    const form = createForm();
    expect(applyServerErrors(form, problem([{ field: 'title', message: 'Плохо' }]))).toBeNull();
    expect(form.controls.title.errors).toEqual({ server: 'Плохо' });
    expect(form.controls.title.touched).toBe(true);
  });

  it('returns detail when a field has no control', () => {
    const form = createForm();
    const errors = [
      { field: 'title', message: 'Плохо' },
      { field: 'other', message: 'Тоже' },
    ];
    expect(applyServerErrors(form, problem(errors))).toBe('Проверьте введенные данные.');
    expect(form.controls.title.errors).toEqual({ server: 'Плохо' });
  });

  it.each([undefined, []])('returns detail without field errors (%s)', (errors) => {
    expect(applyServerErrors(createForm(), problem(errors))).toBe('Проверьте введенные данные.');
  });

  it('maps indexed server fields to control paths', () => {
    const day = () => new FormGroup({ startTime: new FormControl('') });
    const form = new FormGroup({ days: new FormArray([day(), day()]) });
    expect(applyServerErrors(form, problem([{ field: 'days[1].startTime', message: 'Плохо' }]))).toBeNull();
    expect(form.get('days.1.startTime')?.errors).toEqual({ server: 'Плохо' });
  });

  it('uses a field alias', () => {
    const form = createForm();
    const errors = [{ field: 'name', message: 'Плохо' }];
    expect(applyServerErrors(form, problem(errors), { fields: { name: 'title' } })).toBeNull();
    expect(form.controls.title.errors).toEqual({ server: 'Плохо' });
  });

  it('falls back to the control of the problem code without errors[]', () => {
    const form = createForm();
    expect(applyServerErrors(form, problem(), { codes: { VALIDATION_FAILED: 'title' } })).toBeNull();
    expect(form.controls.title.errors).toEqual({ server: 'Проверьте введенные данные.' });
    expect(form.controls.title.touched).toBe(true);
  });

  it('treats a disabled control as unmatched', () => {
    const form = createForm();
    form.controls.title.disable();
    expect(applyServerErrors(form, problem([{ field: 'title', message: 'Плохо' }]))).toBe(
      'Проверьте введенные данные.',
    );
    expect(form.controls.title.errors).toBeNull();
  });

  it('returns detail when the code maps to a disabled control', () => {
    const form = createForm();
    form.controls.title.disable();
    expect(applyServerErrors(form, problem(), { codes: { VALIDATION_FAILED: 'title' } })).toBe(
      'Проверьте введенные данные.',
    );
    expect(form.controls.title.errors).toBeNull();
  });

  it('returns detail for an unknown code', () => {
    const form = createForm();
    expect(applyServerErrors(form, problem(), { codes: { OTHER: 'title' } })).toBe(
      'Проверьте введенные данные.',
    );
    expect(form.controls.title.errors).toBeNull();
  });
});
