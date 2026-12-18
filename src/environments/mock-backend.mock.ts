import { HttpInterceptorFn } from '@angular/common/http';

import { HdMock, hdMock } from '../mocks/control';
import { mockBackendInterceptor } from '../mocks/mock-backend.interceptor';

declare global {
  interface Window {
    hdMock?: HdMock;
  }
}

window.hdMock = hdMock;

export const MOCK_ENABLED = true;
export const MOCK_INTERCEPTORS: HttpInterceptorFn[] = [mockBackendInterceptor];
