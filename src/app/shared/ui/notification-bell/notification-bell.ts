import { DOCUMENT } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
  viewChildren,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuItem, MatMenuModule, MatMenuTrigger } from '@angular/material/menu';
import { RouterLink } from '@angular/router';
import {
  EMPTY,
  Subject,
  catchError,
  distinctUntilChanged,
  filter,
  map,
  merge,
  of,
  switchMap,
  tap,
} from 'rxjs';

import { toApiProblem } from '@core/api/api-problem';
import type { NotificationDto } from '@core/api/models';
import { NotificationsApi } from '@core/api/notifications-api.service';
import { NOTIFICATION_ROLES } from '@core/auth/access';
import { AuthService } from '@core/auth/auth.service';
import { NotificationsState } from '@core/notifications/notifications-state';
import { NotifyService } from '@shared/notify/notify.service';
import { visibleTicks } from '@shared/polling/visible-ticks';
import { RelativeTime } from '@shared/ui/relative-time/relative-time';

const POLL_MS = 60_000;

interface Panel {
  status: 'loading' | 'ok' | 'error';
  items: NotificationDto[];
}

@Component({
  selector: 'hd-notification-bell',
  imports: [MatButtonModule, MatIconModule, MatMenuModule, RelativeTime, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './notification-bell.html',
  styleUrl: './notification-bell.scss',
})
export class NotificationBell {
  private readonly api = inject(NotificationsApi);
  private readonly auth = inject(AuthService);
  private readonly notify = inject(NotifyService);
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  protected readonly state = inject(NotificationsState);

  private readonly trigger = viewChild.required(MatMenuTrigger);
  private readonly menuItems = viewChildren(MatMenuItem);

  protected readonly count = computed(() => this.state.unread() ?? 0);
  protected readonly countText = computed(() => (this.count() > 99 ? '99+' : String(this.count())));
  protected readonly label = computed(() =>
    this.count() > 0 ? `Уведомления, непрочитанных: ${this.countText()}` : 'Уведомления',
  );
  protected readonly panel = signal<Panel>({ status: 'loading', items: [] });
  private readonly loads = new Subject<'load' | 'reset'>();

  private readonly pollUserId = computed(() => {
    const user = this.auth.currentUser();
    return user && !user.mustChangePassword && NOTIFICATION_ROLES.includes(user.role) ? user.id : null;
  });

  constructor() {
    this.destroyRef.onDestroy(() => this.state.clear());

    toObservable(this.pollUserId)
      .pipe(
        distinctUntilChanged(),
        switchMap((id, index) => {
          // Сменился пользователь: меню и список прежнего не остаются. На первом значении вида еще нет.
          if (index > 0) {
            this.trigger().closeMenu();
            this.loads.next('reset');
          }
          if (id === null) {
            this.state.clear();
            return EMPTY;
          }
          return merge(of(undefined), visibleTicks(POLL_MS, this.document), this.state.refreshRequests$).pipe(
            filter(() => navigator.onLine),
            switchMap(() =>
              this.api.unreadCount().pipe(
                map(({ count }) => ({ id, count })),
                catchError(() => EMPTY),
              ),
            ),
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe(({ id, count }) => this.state.set(id, count));

    this.loads
      .pipe(
        tap(() => this.panel.set({ status: 'loading', items: [] })),
        switchMap((kind) =>
          kind === 'reset'
            ? of<Panel>({ status: 'loading', items: [] })
            : this.api.list({ page: 0, size: 10 }).pipe(
                map((page): Panel => ({ status: 'ok', items: page.content })),
                catchError(() => of<Panel>({ status: 'error', items: [] })),
              ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((panel) => {
        this.panel.set(panel);
        if (panel.status !== 'loading') {
          this.focusFirstItem();
        }
      });
  }

  protected load(): void {
    this.state.refresh();
    this.loads.next('load');
  }

  protected open(notification: NotificationDto): void {
    if (!notification.readAt) {
      this.state.markRead(notification.id);
    }
  }

  protected markAll(): void {
    this.state
      .markAllRead()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => void this.notify.success('Уведомления отмечены прочитанными'),
        error: (error: HttpErrorResponse) => void this.notify.error(toApiProblem(error).detail),
      });
  }

  /** Список приходит после открытия меню: фокус переносится на первый доступный пункт. */
  private focusFirstItem(): void {
    afterNextRender(
      () => {
        if (!this.trigger().menuOpen) {
          return;
        }
        const items = this.menuItems();
        const active = this.document.activeElement;
        const menu = active?.closest('.hd-notifications-menu');
        // При открытии MatMenu ставит фокус на первый доступный из двух нижних пунктов.
        const initial = items.slice(-2).find((item) => !item.disabled);
        // Фокус, перемещенный пользователем во время загрузки, не трогаем.
        if (menu && menu !== active && active !== initial?._getHostElement()) {
          return;
        }
        items.find((item) => !item.disabled)?.focus();
      },
      { injector: this.injector },
    );
  }
}
