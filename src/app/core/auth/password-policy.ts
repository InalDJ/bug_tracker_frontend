import type { ValidationErrors, ValidatorFn } from '@angular/forms';

export interface PasswordRules {
  length: boolean;
  letter: boolean;
  digit: boolean;
}

export function passwordRules(value: string): PasswordRules {
  return {
    length: value.length >= 8 && value.length <= 72,
    letter: /\p{L}/u.test(value),
    digit: /\d/.test(value),
  };
}

/** Empty value is left to Validators.required. */
export const passwordPolicyValidator: ValidatorFn = (control) => {
  const value: unknown = control.value;
  if (typeof value !== 'string' || value === '') {
    return null;
  }
  const rules = passwordRules(value);
  return rules.length && rules.letter && rules.digit ? null : { passwordPolicy: rules };
};

/** Group validator: keeps `mismatch` on the confirm control, preserving its other errors. */
export function passwordsMatchValidator(newKey: string, confirmKey: string): ValidatorFn {
  return (group) => {
    const confirm = group.get(confirmKey);
    if (!confirm) {
      return null;
    }
    const errors: ValidationErrors = { ...confirm.errors };
    if (confirm.value && confirm.value !== group.get(newKey)?.value) {
      errors['mismatch'] = true;
    } else {
      delete errors['mismatch'];
    }
    confirm.setErrors(Object.keys(errors).length ? errors : null);
    return null;
  };
}
