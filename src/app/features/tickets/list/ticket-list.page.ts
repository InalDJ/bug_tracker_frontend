import { BreakpointObserver } from '@angular/cdk/layout';
import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  linkedSignal,
  signal,
  viewChild,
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
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { EMPTY, catchError, filter, map, of, switchMap, tap } from 'rxjs';

import { toApiProblem } from '@core/api/api-problem';
import type { ApiProblem, PageResponse, TicketSummaryDto } from '@core/api/models';
import { TicketsApi } from '@core/api/tickets-api.service';
import { AuthService } from '@core/auth/auth.service';
import { formatRelative } from '@shared/format/relative';
import { NotifyService } from '@shared/notify/notify.service';
import { visibleTicks } from '@shared/polling/visible-ticks';
import { NowService } from '@shared/time/now.service';
import { MOBILE_QUERY } from '@shared/ui/breakpoints';
import { EmptyState } from '@shared/ui/empty-state/empty-state';
import { ErrorState } from '@shared/ui/error-state/error-state';
import { FORM_FIELD_DEFAULTS } from '@shared/ui/form-field-defaults';
import { PageHeader } from '@shared/ui/page-header/page-header';
import { RuPaginatorIntl } from '@shared/ui/paginator-intl';
import { Skeleton } from '@shared/ui/skeleton/skeleton';

import { TicketCards } from './ticket-cards';
import { TicketFilters } from './ticket-filters';
import {
  ListFilters,
  ListState,
  NO_FILTERS,
  PAGE_SIZES,
  SortDir,
  SortField,
  counterFor,
  hasFilters,
  parseListUrl,
  switchView,
  toApiQuery,
  toQueryParams,
  viewsFor,
  withFilters,
} from './ticket-list-url';
import { TicketTable } from './ticket-table';

const REFRESH_MS = 60_000;
const STAFF_ROLES: readonly string[] = ['OPERATOR', 'EXECUTOR', 'ADMIN'];

interface ListResult {
  status: 'loading' | 'ok' | 'error';
  page?: PageResponse<TicketSummaryDto> | undefined;
  problem?: ApiProblem;
  silent?: boolean;
}

@Component({
  selector: 'hd-ticket-list-page',
  imports: [
    EmptyState,
    ErrorState,
    MatButtonModule,
    MatIconModule,
    MatPaginatorModule,
    MatProgressBarModule,
    PageHeader,
    RouterLink,
    Skeleton,
    TicketCards,
    TicketFilters,
    TicketTable,
  ],
  providers: [
    FORM_FIELD_DEFAULTS,
    { provide: MatPaginatorIntl, useClass: RuPaginatorIntl },
    { provide: MAT_PAGINATOR_DEFAULT_OPTIONS, useValue: { formFieldAppearance: 'outline' } },
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ticket-list.page.html',
  styleUrl: './ticket-list.page.scss',
})
export class TicketListPage {
  private readonly api = inject(TicketsApi);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly breakpoints = inject(BreakpointObserver);
  private readonly now = inject(NowService).now;
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly notify = inject(NotifyService);
  private jumping = false;
  private readonly results = viewChild.required<ElementRef<HTMLElement>>('results');

  private readonly params = toSignal(inject(ActivatedRoute).queryParamMap, { requireSync: true });
  protected readonly role = computed(() => this.auth.currentUser()?.role ?? 'REQUESTER');
  protected readonly requester = computed(() => this.role() === 'REQUESTER');
  protected readonly state = computed(() => parseListUrl(this.params(), this.role()));
  protected readonly filtered = computed(() => hasFilters(this.state()));
  protected readonly listUrl = computed(() => {
    this.params();
    return this.router.url;
  });
  protected readonly mobile = toSignal(
    this.breakpoints.observe(MOBILE_QUERY).pipe(map((result) => result.matches)),
    { initialValue: this.breakpoints.isMatched(MOBILE_QUERY) },
  );
  protected readonly pageSizes = PAGE_SIZES;

  private readonly refresh = signal(0);
  /** Фоновое обновление: данные остаются на экране, ошибки не показываются. */
  private readonly silent = linkedSignal({ source: this.params, computation: (): boolean => false });
  private readonly request = computed(() => ({
    query: toApiQuery(this.state()),
    refresh: this.refresh(),
    silent: this.silent(),
  }));
  protected readonly result = signal<ListResult>({ status: 'loading' });
  private readonly loadedAt = signal<Date | null>(null);
  protected readonly updated = computed(() => {
    const loadedAt = this.loadedAt();
    if (!loadedAt) {
      return null;
    }
    // Общие часы тикают раз в 30 с и могут отставать от момента загрузки.
    const now = new Date(Math.max(this.now().getTime(), loadedAt.getTime()));
    return formatRelative(loadedAt.toISOString(), now);
  });

  private readonly counters = toSignal(
    toObservable(this.request).pipe(
      switchMap(({ silent }) => this.api.counters().pipe(catchError(() => (silent ? EMPTY : of(null))))),
    ),
    { initialValue: null },
  );
  protected readonly views = computed(() => {
    const counters = this.counters();
    const state = this.state();
    return viewsFor(this.role()).map((view) => ({
      id: view.id,
      label: view.label,
      params: toQueryParams(switchView(state, view.id)),
      count: counters ? counterFor(view.id, counters) : null,
    }));
  });

  constructor() {
    toObservable(this.request)
      .pipe(
        tap(({ silent }) => {
          if (!silent) {
            this.result.update(({ page }) => ({ status: 'loading', page }));
          }
        }),
        switchMap(({ query, silent }) =>
          this.api.list(query).pipe(
            map((page): ListResult => ({ status: 'ok', page, silent })),
            catchError((error: HttpErrorResponse) =>
              silent ? EMPTY : of<ListResult>({ status: 'error', problem: toApiProblem(error) }),
            ),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((result) => {
        if (result.silent) {
          this.keepFocus();
        }
        this.result.set(result);
        if (result.status === 'ok') {
          this.loadedAt.set(new Date());
        }
      });

    if (STAFF_ROLES.includes(this.role())) {
      visibleTicks(REFRESH_MS, this.document)
        .pipe(
          // Без сети фоновый запрос только показал бы сообщение об ошибке.
          filter(() => navigator.onLine),
          // Тик не должен отменять запрос пользователя или убирать экран ошибки.
          filter(() => this.result().status === 'ok'),
          takeUntilDestroyed(),
        )
        .subscribe(() => this.reload(true));
    }
  }

  protected reload(silent = false): void {
    this.silent.set(silent);
    this.refresh.update((value) => value + 1);
  }

  protected onFilters(filters: ListFilters): void {
    const current = this.state();
    const next = withFilters(current, filters);
    this.go(next, next.filters.q !== current.filters.q);
  }

  protected resetFilters(): void {
    this.onFilters(NO_FILTERS);
  }

  protected onSort(sort: { sortBy?: SortField | undefined; sortDir?: SortDir | undefined }): void {
    this.go({ ...this.state(), ...sort, page: 0 });
  }

  protected onPage(event: PageEvent): void {
    this.go({ ...this.state(), page: event.pageIndex, size: event.pageSize });
  }

  /** Без параметров представления: иначе оно спрятало бы заявку. */
  protected openTicket(ref: string): void {
    if (this.jumping) {
      return;
    }
    this.jumping = true;
    this.api
      .list({ q: ref, page: 0, size: 100 })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ content }) => {
          this.jumping = false;
          // Поиск на сервере может вернуть и текстовые совпадения.
          const ticket = content.find((item) => item.number === ref);
          if (ticket) {
            void this.router.navigate(['/tickets', ticket.id]);
          } else {
            void this.notify.info(`Заявка № ${ref} не найдена или недоступна`);
          }
        },
        error: () => {
          this.jumping = false;
          void this.notify.info('Не удалось проверить номер заявки. Повторите попытку.');
        },
      });
  }

  /** Если фоновое обновление убрало строку с фокусом, он переходит на контейнер списка. */
  private keepFocus(): void {
    const focused = this.document.activeElement;
    const list = this.results().nativeElement;
    if (!focused || !list.contains(focused)) {
      return;
    }
    afterNextRender(
      () => {
        if (!focused.isConnected && list.isConnected) {
          list.focus({ preventScroll: true });
        }
      },
      { injector: this.injector },
    );
  }

  private go(next: ListState, replaceUrl = false): void {
    void this.router.navigate([], { queryParams: toQueryParams(next), replaceUrl });
  }
}
