import type { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

import { partsToMinutes } from './admin-ui';

export const USERNAME_PATTERN = /^[A-Za-z0-9._-]{3,100}$/;

export const ADMIN_ERROR_TEXT: Record<string, string> = {
  slaRange: 'От 1 минуты до 365 дней',
  slaOrder: 'Норматив решения не меньше норматива реакции',
  step: 'От 0,1 до 10 с шагом 0,1',
  timeRequired: 'Укажите время',
  timeOrder: 'Начало раньше конца',
  breakPair: 'Укажите начало и конец перерыва',
  breakRange: 'Перерыв внутри рабочего дня',
  noWorkingDays: 'Нужен хотя бы один рабочий день',
};

interface Parts {
  hours: number | null;
  minutes: number | null;
}

function intIn(value: number, min: number, max: number): boolean {
  return Number.isInteger(value) && value >= min && value <= max;
}

/** Группа `{ hours, minutes }`. */
export function slaParts(min = 1, max = 525600): ValidatorFn {
  return (group) => {
    const { hours, minutes } = group.value as Parts;
    const valid =
      intIn(hours ?? 0, 0, 8760) &&
      intIn(minutes ?? 0, 0, 59) &&
      intIn(partsToMinutes(hours, minutes), min, max);
    return valid ? null : { slaRange: true };
  };
}

/** Валидатор родителя: норматив решения не меньше норматива реакции. */
export function slaOrder(responsePath: string, resolutionPath: string): ValidatorFn {
  return (parent) => {
    const response = parent.get(responsePath);
    const resolution = parent.get(resolutionPath);
    if (!response || !resolution) {
      return null;
    }
    if ([response, resolution].some((control) => control.disabled || control.invalid)) {
      return null;
    }
    const total = (control: AbstractControl): number => {
      const { hours, minutes } = control.value as Parts;
      return partsToMinutes(hours, minutes);
    };
    return total(resolution) < total(response) ? { slaOrder: true } : null;
  };
}

export const oneDecimal: ValidatorFn = (control) => {
  const value: unknown = control.value;
  if (typeof value !== 'number') {
    return null;
  }
  return Math.abs(value * 10 - Math.round(value * 10)) < 1e-9 ? null : { step: true };
};

interface DayValue {
  working?: boolean;
  startTime?: string | null;
  endTime?: string | null;
  breakStart?: string | null;
  breakEnd?: string | null;
}

/** Группа рабочего дня; времена `HH:mm` сравниваются лексикографически. */
export const dayRule: ValidatorFn = (group) => {
  const { working, startTime, endTime, breakStart, breakEnd } = group.value as DayValue;
  if (!working) {
    return null;
  }
  const errors: ValidationErrors = {};
  const ordered = !!startTime && !!endTime && startTime < endTime;
  if (!startTime || !endTime) {
    errors['timeRequired'] = true;
  } else if (!ordered) {
    errors['timeOrder'] = true;
  }
  if (!!breakStart !== !!breakEnd) {
    errors['breakPair'] = true;
  } else if (breakStart && breakEnd && startTime && endTime && ordered) {
    if (!(startTime <= breakStart && breakStart < breakEnd && breakEnd <= endTime)) {
      errors['breakRange'] = true;
    }
  }
  return Object.keys(errors).length ? errors : null;
};

/** Валидатор FormArray дней недели. */
export const atLeastOneWorkingDay: ValidatorFn = (array) => {
  const days = array.value as DayValue[];
  return days.some((day) => day.working) ? null : { noWorkingDays: true };
};
