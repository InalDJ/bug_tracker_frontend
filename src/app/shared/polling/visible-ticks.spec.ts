import type { Subscription } from 'rxjs';

import { visibleTicks } from './visible-ticks';

describe('visibleTicks', () => {
  let state: DocumentVisibilityState;
  let ticks: number;
  let subscription: Subscription;

  beforeEach(() => {
    vi.useFakeTimers();
    state = 'visible';
    ticks = 0;
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
    subscription = visibleTicks(30_000, document).subscribe(() => ticks++);
  });

  afterEach(() => {
    subscription.unsubscribe();
    Reflect.deleteProperty(document, 'visibilityState');
    vi.useRealTimers();
  });

  function setVisibility(next: DocumentVisibilityState): void {
    state = next;
    document.dispatchEvent(new Event('visibilitychange'));
  }

  it('ticks once per period', () => {
    vi.advanceTimersByTime(29_999);
    expect(ticks).toBe(0);
    vi.advanceTimersByTime(1);
    expect(ticks).toBe(1);
    vi.advanceTimersByTime(30_000);
    expect(ticks).toBe(2);
  });

  it('is quiet while hidden and ticks at once on return', () => {
    setVisibility('hidden');
    vi.advanceTimersByTime(90_000);
    expect(ticks).toBe(0);

    setVisibility('visible');
    vi.advanceTimersByTime(0);
    expect(ticks).toBe(1);
    vi.advanceTimersByTime(30_000);
    expect(ticks).toBe(2);
  });
});
