import { HttpErrorResponse } from '@angular/common/http';

import { isApiProblem, toApiProblem } from './api-problem';
import type { ApiProblem } from './models';

const HTML = '<html><body>error</body></html>';

describe('toApiProblem', () => {
  it('returns a problem+json body as is', () => {
    const body: ApiProblem = { title: 'Conflict', status: 409, detail: 'Конфликт', code: 'VERSION_CONFLICT' };
    expect(toApiProblem(new HttpErrorResponse({ status: 409, error: body }))).toBe(body);
  });

  it.each([
    [0, new ProgressEvent('error'), 'NETWORK_ERROR'],
    [502, HTML, 'SERVICE_UNAVAILABLE'],
    [413, HTML, 'ATTACHMENT_TOO_LARGE'],
    [500, HTML, 'INTERNAL_ERROR'],
  ])('normalises status %i without a problem body', (status, error, code) => {
    const problem = toApiProblem(new HttpErrorResponse({ status, error }));
    expect(problem).toMatchObject({ status, code });
    expect(isApiProblem(problem)).toBe(true);
  });
});

describe('isApiProblem', () => {
  it('rejects values that are not problems', () => {
    expect(isApiProblem(null)).toBe(false);
    expect(isApiProblem(HTML)).toBe(false);
    expect(isApiProblem({ status: 500 })).toBe(false);
  });
});
