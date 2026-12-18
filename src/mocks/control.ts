import type { MockHandle } from '@core/mock/mock-handle';

import { setTokenTtl } from './auth/token';
import { MockDb, mockStore } from './db';
import { MockProblem } from './problem';

/** Маркер сборки с моком: по нему проверяется, что в production мока нет. */
export const MOCK_SENTINEL = '__HD_MOCK_BACKEND__';

const DEFAULT_CODES: Record<number, string> = {
  400: 'VALIDATION_FAILED',
  401: 'UNAUTHORIZED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'VERSION_CONFLICT',
  413: 'ATTACHMENT_TOO_LARGE',
  415: 'ATTACHMENT_TYPE_NOT_ALLOWED',
  429: 'TOO_MANY_ATTEMPTS',
  502: 'SERVICE_UNAVAILABLE',
  503: 'SERVICE_UNAVAILABLE',
};

const latency = { min: 150, max: 400 };
let offline = false;
const failures = new Map<string, MockProblem>();

export const mockState = {
  isOffline: (): boolean => offline,
  latencyMs: (): number => Math.round(latency.min + Math.random() * (latency.max - latency.min)),
  /** Возвращает и снимает заданную `failNext` ошибку для первого подходящего ключа. */
  takeFailure(keys: string[]): MockProblem | undefined {
    const key = keys.find((candidate) => failures.has(candidate));
    if (key === undefined) {
      return undefined;
    }
    const problem = failures.get(key);
    failures.delete(key);
    return problem;
  },
};

export interface HdMock extends MockHandle {
  [MOCK_SENTINEL]: true;
  reset(demo?: boolean): void;
  failNext(key: string, status: number, code?: string): void;
  setTokenTtl(seconds: number): void;
  dump(): MockDb;
}

export const hdMock: HdMock = {
  [MOCK_SENTINEL]: true,
  reset(demo?: boolean): void {
    failures.clear();
    mockStore.reset(demo);
  },
  setLatency(min: number, max: number): void {
    latency.min = min;
    latency.max = max;
  },
  failNext(key: string, status: number, code = DEFAULT_CODES[status] ?? 'INTERNAL_ERROR'): void {
    failures.set(key, new MockProblem(status, code, 'Ошибка, заданная в демо-режиме.'));
  },
  offline(on: boolean): void {
    offline = on;
  },
  setTokenTtl,
  dump: () => structuredClone(mockStore.db()),
};
