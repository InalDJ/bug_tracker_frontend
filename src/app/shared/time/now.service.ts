import { DOCUMENT, DestroyRef, Injectable, inject, signal } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class NowService {
  private readonly state = signal(new Date());

  readonly now = this.state.asReadonly();

  constructor() {
    const doc = inject(DOCUMENT);
    const tick = () => {
      if (doc.visibilityState === 'visible') {
        this.state.set(new Date());
      }
    };
    const timer = setInterval(tick, 30_000);
    doc.addEventListener('visibilitychange', tick);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(timer);
      doc.removeEventListener('visibilitychange', tick);
    });
  }
}
