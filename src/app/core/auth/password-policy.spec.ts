import { FormControl, FormGroup, Validators } from '@angular/forms';

import { passwordPolicyValidator, passwordRules, passwordsMatchValidator } from './password-policy';

function valid(value: string): boolean {
  return passwordPolicyValidator(new FormControl(value)) === null;
}

describe('password policy', () => {
  it.each([
    ['abcde12', false],
    ['abcdefg1', true],
    [`${'a'.repeat(71)}1`, true],
    [`${'a'.repeat(72)}1`, false],
    ['пароль12', true],
    ['12345678', false],
    ['abcdefgh', false],
  ])('validates %s as %s', (value, expected) => {
    expect(valid(value)).toBe(expected);
  });

  it('reports each rule separately', () => {
    expect(passwordRules('abc')).toEqual({ length: false, letter: true, digit: false });
    expect(passwordPolicyValidator(new FormControl('12345678'))).toEqual({
      passwordPolicy: { length: true, letter: false, digit: true },
    });
  });

  it('leaves an empty value to required', () => {
    expect(valid('')).toBe(true);
  });

  it('sets and clears mismatch on the confirm control', () => {
    const group = new FormGroup(
      {
        newPassword: new FormControl('', { nonNullable: true }),
        confirmPassword: new FormControl('', { nonNullable: true, validators: Validators.minLength(5) }),
      },
      { validators: passwordsMatchValidator('newPassword', 'confirmPassword') },
    );
    const { newPassword, confirmPassword } = group.controls;

    newPassword.setValue('abcdefg1');
    confirmPassword.setValue('abc');
    expect(confirmPassword.errors).toMatchObject({ mismatch: true, minlength: expect.anything() });

    confirmPassword.setValue('abcdefg1');
    expect(confirmPassword.errors).toBeNull();
    expect(group.valid).toBe(true);

    newPassword.setValue('abcdefg2');
    expect(confirmPassword.errors).toEqual({ mismatch: true });
    expect(group.valid).toBe(false);
  });
});
