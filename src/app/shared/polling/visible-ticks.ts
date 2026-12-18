import {
  EMPTY,
  type Observable,
  distinctUntilChanged,
  fromEvent,
  map,
  startWith,
  switchMap,
  timer,
} from 'rxjs';

export function visibleTicks(periodMs: number, doc: Document): Observable<void> {
  return fromEvent(doc, 'visibilitychange').pipe(
    startWith(null),
    map(() => doc.visibilityState === 'visible'),
    distinctUntilChanged(),
    // First subscription: first tick after one period; return to the tab: at once.
    switchMap((visible, index) => (visible ? timer(index === 0 ? periodMs : 0, periodMs) : EMPTY)),
    map(() => undefined),
  );
}
