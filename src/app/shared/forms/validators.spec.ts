import { FormControl } from '@angular/forms';

import { notBlank, trimmedLength } from './validators';

describe('trimmedLength', () => {
  const validate = (value: string | null) => trimmedLength(3, 5)(new FormControl(value));

  it.each(['abc', 'abcde', '  abc  '])('accepts "%s"', (value) => {
    expect(validate(value)).toBeNull();
  });

  it.each([null, '', '  ab  ', 'abcdef'])('rejects "%s"', (value) => {
    expect(validate(value)).toHaveProperty('trimmedLength');
  });
});

describe('notBlank', () => {
  it('accepts text', () => {
    expect(notBlank(new FormControl(' a '))).toBeNull();
  });

  it.each([null, '', ' \n\t '])('rejects "%s"', (value) => {
    expect(notBlank(new FormControl(value))).toEqual({ blank: true });
  });
});
