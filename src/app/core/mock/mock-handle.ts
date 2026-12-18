/** Часть `window.hdMock`, нужная интерфейсу; объект есть только в сборке mock. */
export interface MockHandle {
  reset(): void;
  offline(on: boolean): void;
  setLatency(min: number, max: number): void;
}

export function mockHandle(): MockHandle | undefined {
  return (window as Window & { hdMock?: MockHandle }).hdMock;
}
