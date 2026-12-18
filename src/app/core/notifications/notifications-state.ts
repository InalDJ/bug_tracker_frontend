import { Injectable, computed, inject, signal } from '@angular/core';
import { AsyncSubject, type Observable, Subject, tap } from 'rxjs';

import { NotificationsApi } from '@core/api/notifications-api.service';
import { AuthService } from '@core/auth/auth.service';

@Injectable({ providedIn: 'root' })
export class NotificationsState {
  private readonly api = inject(NotificationsApi);
  private readonly auth = inject(AuthService);
  private readonly value = signal<{ userId: number; count: number } | null>(null);
  private readonly readAllCount = signal(0);
  private readonly refreshes = new Subject<void>();

  readonly unread = computed(() => {
    const value = this.value();
    return value && value.userId === this.auth.currentUser()?.id ? value.count : null;
  });
  /** Растет на 1 после каждой успешной отметки «все прочитаны». */
  readonly readAllVersion = this.readAllCount.asReadonly();
  readonly refreshRequests$: Observable<void> = this.refreshes.asObservable();

  refresh(): void {
    this.refreshes.next();
  }

  set(userId: number, count: number): void {
    this.value.set({ userId, count });
  }

  clear(): void {
    this.value.set(null);
  }

  /** Подписка здесь: переход по ссылке уничтожает страницу, и ее подписка отменила бы POST. */
  markRead(id: number): Observable<void> {
    const done = new AsyncSubject<void>();
    this.api.markRead(id).subscribe({
      next: () => {
        this.refresh();
        done.next();
        done.complete();
      },
      error: (error: unknown) => done.error(error),
    });
    return done.asObservable();
  }

  markAllRead(): Observable<void> {
    const userId = this.auth.currentUser()?.id;
    return this.api.markAllRead().pipe(
      tap(() => {
        if (userId !== undefined && userId === this.auth.currentUser()?.id) {
          this.set(userId, 0);
        }
        this.readAllCount.update((version) => version + 1);
        // switchMap опроса отменяет устаревший запрос счетчика, который еще в пути.
        this.refresh();
      }),
    );
  }
}
