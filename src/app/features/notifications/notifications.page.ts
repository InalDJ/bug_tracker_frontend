import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import {
  MAT_PAGINATOR_DEFAULT_OPTIONS,
  MatPaginatorIntl,
  MatPaginatorModule,
  PageEvent,
} from '@angular/material/paginator';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { catchError, map, of, switchMap, tap } from 'rxjs';

import { toApiProblem } from '@core/api/api-problem';
import type { ApiProblem, NotificationDto, PageResponse } from '@core/api/models';
import { NotificationsApi } from '@core/api/notifications-api.service';
import { NotificationsState } from '@core/notifications/notifications-state';
import { NotifyService } from '@shared/notify/notify.service';
import { EmptyState } from '@shared/ui/empty-state/empty-state';
import { ErrorState } from '@shared/ui/error-state/error-state';
import { FORM_FIELD_DEFAULTS } from '@shared/ui/form-field-defaults';
import { PageHeader } from '@shared/ui/page-header/page-header';
import { RuPaginatorIntl } from '@shared/ui/paginator-intl';
import { RelativeTime } from '@shared/ui/relative-time/relative-time';
import { Skeleton } from '@shared/ui/skeleton/skeleton';

const PAGE_SIZES = [10, 20, 50];
const DEFAULT_SIZE = 20;

interface ListQuery {
  unreadOnly: boolean;
  page: number;
  size: number;
}

interface LoadState {
  status: 'loading' | 'ok' | 'error';
  page?: PageResponse<NotificationDto> | undefined;
  problem?: ApiProblem;
}

@Component({
  selector: 'hd-notifications-page',
  imports: [
    EmptyState,
    ErrorState,
    MatButtonModule,
    MatIconModule,
    MatPaginatorModule,
    MatSlideToggleModule,
    PageHeader,
    RelativeTime,
    RouterLink,
    Skeleton,
  ],
  providers: [
    FORM_FIELD_DEFAULTS,
    { provide: MatPaginatorIntl, useClass: RuPaginatorIntl },
    { provide: MAT_PAGINATOR_DEFAULT_OPTIONS, useValue: { formFieldAppearance: 'outline' } },
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './notifications.page.html',
  styleUrl: './notifications.page.scss',
})
export class NotificationsPage {
  private readonly api = inject(NotificationsApi);
  private readonly router = inject(Router);
  private readonly notify = inject(NotifyService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly state = inject(NotificationsState);

  private readonly params = toSignal(inject(ActivatedRoute).queryParamMap, { requireSync: true });
  protected readonly query = computed((): ListQuery => {
    const params = this.params();
    const page = Number(params.get('page'));
    const size = Number(params.get('size'));
    return {
      unreadOnly: params.get('unread') === 'true',
      page: Number.isInteger(page) && page > 0 ? page : 0,
      size: PAGE_SIZES.includes(size) ? size : DEFAULT_SIZE,
    };
  });
  protected readonly pageSizes = PAGE_SIZES;

  private readonly refresh = signal(0);
  private readonly request = computed(() => ({
    query: this.query(),
    refresh: this.refresh(),
    readAll: this.state.readAllVersion(),
  }));
  protected readonly result = signal<LoadState>({ status: 'loading' });
  protected readonly marking = signal(false);
  protected readonly busyId = signal<number | null>(null);
  /** Позиция отмеченной строки: после обновления списка фокус переносится туда. */
  private focusIndex: number | null = null;

  constructor() {
    toObservable(this.request)
      .pipe(
        tap(() => this.result.update(({ page }) => ({ status: 'loading', page }))),
        switchMap(({ query }) =>
          this.api.list(query).pipe(
            map((page): LoadState => ({ status: 'ok', page })),
            catchError((error: HttpErrorResponse) =>
              of<LoadState>({ status: 'error', problem: toApiProblem(error) }),
            ),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((result) => {
        const { page } = result;
        // Страница за концом списка (все на ней уже прочитано): переход на последнюю.
        if (page && result.status === 'ok' && !page.content.length) {
          if (this.query().page > 0 && page.totalPages > 0) {
            this.go({ ...this.query(), page: page.totalPages - 1 });
            return;
          }
        }
        this.result.set(result);
        if (result.status === 'error') {
          this.focusIndex = null;
          this.busyId.set(null);
        } else if (page && this.focusIndex !== null) {
          const item = page.content[Math.min(this.focusIndex, page.content.length - 1)];
          this.focusIndex = null;
          this.busyId.set(null);
          this.focusAfterRender(item ? `#hd-notification-${item.id}` : 'h1');
        }
      });
  }

  protected reload(): void {
    this.refresh.update((value) => value + 1);
  }

  protected setUnreadOnly(unreadOnly: boolean): void {
    this.go({ ...this.query(), unreadOnly, page: 0 });
  }

  protected onPage(event: PageEvent): void {
    this.go({ ...this.query(), page: event.pageIndex, size: event.pageSize });
  }

  protected open(item: NotificationDto): void {
    if (!item.readAt) {
      this.state.markRead(item.id);
    }
  }

  protected markOne(item: NotificationDto): void {
    if (this.query().unreadOnly) {
      this.markAndRemove(item);
      return;
    }
    this.setReadAt(item.id, new Date().toISOString());
    this.state
      .markRead(item.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        error: (error: HttpErrorResponse) => {
          this.setReadAt(item.id, null);
          void this.notify.error(toApiProblem(error).detail);
        },
      });
    // Кнопка исчезает вместе с отметкой: фокус переносится на заголовок.
    this.focusAfterRender(`#hd-notification-${item.id}`);
  }

  protected markAll(): void {
    if (this.marking() || this.state.unread() === 0) {
      return;
    }
    this.marking.set(true);
    this.state
      .markAllRead()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.marking.set(false);
          void this.notify.success('Уведомления отмечены прочитанными');
        },
        error: (error: HttpErrorResponse) => {
          this.marking.set(false);
          void this.notify.error(toApiProblem(error).detail);
        },
      });
  }

  /** «Только непрочитанные»: список на сервере сдвигается, поэтому строка уходит после перезагрузки. */
  private markAndRemove(item: NotificationDto): void {
    if (this.busyId() !== null) {
      return;
    }
    const index = this.result().page?.content.findIndex((row) => row.id === item.id) ?? 0;
    this.busyId.set(item.id);
    this.state
      .markRead(item.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.focusIndex = index;
          this.reload();
        },
        error: (error: HttpErrorResponse) => {
          this.busyId.set(null);
          void this.notify.error(toApiProblem(error).detail);
        },
      });
  }

  private setReadAt(id: number, readAt: string | null): void {
    this.result.update((result) =>
      result.page
        ? {
            ...result,
            page: {
              ...result.page,
              content: result.page.content.map((row) => (row.id === id ? { ...row, readAt } : row)),
            },
          }
        : result,
    );
  }

  private focusAfterRender(selector: string): void {
    afterNextRender(
      () => {
        const target = this.host.nativeElement.querySelector<HTMLElement>(selector);
        if (target?.isConnected) {
          if (selector === 'h1') {
            target.tabIndex = -1;
          }
          target.focus();
        }
      },
      { injector: this.injector },
    );
  }

  private go(next: ListQuery): void {
    void this.router.navigate([], {
      queryParams: {
        unread: next.unreadOnly ? 'true' : null,
        page: next.page || null,
        size: next.size === DEFAULT_SIZE ? null : next.size,
      },
      replaceUrl: true,
    });
  }
}
