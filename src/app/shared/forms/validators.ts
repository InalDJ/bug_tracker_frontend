import type { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

function trimmed(control: AbstractControl): string {
  const value: unknown = control.value;
  return typeof value === 'string' ? value.trim() : '';
}

export function trimmedLength(min: number, max: number): ValidatorFn {
  return (control): ValidationErrors | null => {
    const actualLength = trimmed(control).length;
    return actualLength < min || actualLength > max ? { trimmedLength: { min, max, actualLength } } : null;
  };
}

export function notBlank(control: AbstractControl): ValidationErrors | null {
  return trimmed(control) ? null : { blank: true };
}
