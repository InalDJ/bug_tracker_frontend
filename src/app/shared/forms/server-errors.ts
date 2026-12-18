import type { FormGroup } from '@angular/forms';

import type { ApiProblem } from '@core/api/models';

export interface ServerErrorMapping {
  /** Поле сервера -> путь контрола формы. */
  fields?: Readonly<Record<string, string>>;
  /** Код ошибки -> путь контрола, если сервер не прислал errors[]. */
  codes?: Readonly<Record<string, string>>;
}

const toPath = (field: string): string => field.replace(/\[(\d+)\]/g, '.$1');

/**
 * Возвращает detail, если ошибки не удалось целиком разложить по полям формы.
 * Отключенный контрол не показывает ошибку, поэтому считается ненайденным.
 */
export function applyServerErrors(
  form: FormGroup,
  problem: ApiProblem,
  mapping: ServerErrorMapping = {},
): string | null {
  const errors = problem.errors ?? [];
  if (!errors.length) {
    const path = mapping.codes?.[problem.code];
    const control = path ? form.get(path) : null;
    if (control?.enabled) {
      control.setErrors({ server: problem.detail });
      control.markAsTouched();
      return null;
    }
    return problem.detail;
  }
  let unmatched = false;
  for (const { field, message } of errors) {
    const control = form.get(mapping.fields?.[field] ?? toPath(field));
    if (control?.enabled) {
      control.setErrors({ server: message });
      control.markAsTouched();
    } else {
      unmatched = true;
    }
  }
  return unmatched ? problem.detail : null;
}
