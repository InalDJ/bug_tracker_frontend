import type { HttpErrorResponse } from '@angular/common/http';
import { Signal, computed, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable, Subject, catchError, map, of, switchMap, tap } from 'rxjs';

import { toApiProblem } from '@core/api/api-problem';
import type { ApiProblem } from '@core/api/models';

export type LoadState<T> =
  { status: 'loading' } | { status: 'ok'; data: T } | { status: 'error'; problem: ApiProblem };

export interface AdminResource<T> {
  readonly state: Signal<LoadState<T>>;
  readonly data: Signal<T | null>;
  /** Со скелетоном: первая загрузка и «Повторить». */
  reload(): void;
  /** Данные остаются на экране; промис выполняется, когда новые данные установлены. */
  refresh(): Promise<void>;
}

/** Вызывать в контексте внедрения (инициализатор поля). */
export function adminResource<T>(load: () => Observable<T>): AdminResource<T> {
  const state = signal<LoadState<T>>({ status: 'loading' });
  const requests = new Subject<{ keep: boolean; done?: () => void }>();
  requests
    .pipe(
      switchMap(({ keep, done }) => {
        if (!keep || state().status !== 'ok') state.set({ status: 'loading' });
        return load().pipe(
          map((data): LoadState<T> => ({ status: 'ok', data })),
          catchError((error: unknown) =>
            of<LoadState<T>>({ status: 'error', problem: toApiProblem(error as HttpErrorResponse) }),
          ),
          tap((next) => {
            state.set(next);
            done?.();
          }),
        );
      }),
      takeUntilDestroyed(),
    )
    .subscribe();
  requests.next({ keep: false });
  return {
    state: state.asReadonly(),
    data: computed(() => {
      const s = state();
      return s.status === 'ok' ? s.data : null;
    }),
    reload: () => requests.next({ keep: false }),
    refresh: () => new Promise<void>((resolve) => requests.next({ keep: true, done: resolve })),
  };
}
