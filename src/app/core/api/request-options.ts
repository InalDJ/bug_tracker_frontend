import { HttpContext } from '@angular/common/http';

import { SILENT_ERRORS } from '../http/error.interceptor';

export interface RequestOptions {
  silent?: boolean;
}

export function requestContext(o?: RequestOptions): HttpContext {
  const context = new HttpContext();
  return o?.silent ? context.set(SILENT_ERRORS, true) : context;
}
