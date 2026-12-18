import { BreakpointObserver } from '@angular/cdk/layout';
import type { ComponentType } from '@angular/cdk/portal';
import { DOCUMENT, DatePipe, Location } from '@angular/common';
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
  input,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, type MatDialogConfig } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { Title } from '@angular/platform-browser';
import { Router, RouterLink } from '@angular/router';
import {
  type Observable,
  Subject,
  Subscription,
  catchError,
  filter,
  forkJoin,
  map,
  merge,
  of,
  switchMap,
  tap,
} from 'rxjs';

import { toApiProblem } from '@core/api/api-problem';
import { AttachmentsApi } from '@core/api/attachments-api.service';
import type {
  ApiProblem,
  AttachmentDto,
  CommentDto,
  StatusHistoryDto,
  TicketDto,
  TicketEventDto,
} from '@core/api/models';
import type { RequestOptions } from '@core/api/request-options';
import { TicketsApi } from '@core/api/tickets-api.service';
import { AuthService } from '@core/auth/auth.service';
import { PRIORITY_META, STATUS_META } from '@shared/format/labels';
import { splitLinks } from '@shared/format/links';
import { formatDayTime } from '@shared/format/relative';
import type { HasUnsavedChanges } from '@shared/navigation/unsaved-changes.guard';
import { NotifyService } from '@shared/notify/notify.service';
import { visibleTicks } from '@shared/polling/visible-ticks';
import { NowService } from '@shared/time/now.service';
import { AttachmentList } from '@shared/ui/attachment-list/attachment-list';
import { CopyButton } from '@shared/ui/copy-button/copy-button';
import { EmptyState } from '@shared/ui/empty-state/empty-state';
import { ErrorState } from '@shared/ui/error-state/error-state';
import { InlineAlert } from '@shared/ui/inline-alert/inline-alert';
import { PageHeader } from '@shared/ui/page-header/page-header';
import { PriorityBadge } from '@shared/ui/priority-badge/priority-badge';
import { Skeleton } from '@shared/ui/skeleton/skeleton';
import { SlaIndicator } from '@shared/ui/sla-indicator/sla-indicator';
import { StatusBadge } from '@shared/ui/status-badge/status-badge';
import { UserAvatar } from '@shared/ui/user-avatar/user-avatar';

import { PendingUpload, PendingUploadsService } from '../shared/pending-uploads.service';
import { IMPACT_LABEL, URGENCY_LABEL, categoryPath } from '../shared/ticket-labels';
import { trackUpload } from '../shared/upload';
import { ActionDialog, type ActionDialogData } from './actions/action-dialog';
import { type ActionOutcome, type StepFailedError, closingOutcome, runAction } from './actions/action-runner';
import { AssignDialog, type AssignDialogData } from './actions/assign-dialog';
import { ClassificationDialog, type ClassificationDialogData } from './actions/classification-dialog';
import { dialogSize } from './actions/dialog-size';
import { TicketActionBar } from './actions/ticket-action-bar';
import { type TicketAction, buildActions } from './actions/ticket-actions';
import { CommentComposer } from './comment-composer';
import { buildFeed } from './feed';
import { RatingPanel } from './rating-panel';
import { slaTargetView } from './sla-details';
import { TicketFeed } from './ticket-feed';

interface TicketData {
  ticket: TicketDto;
  comments: CommentDto[];
  history: StatusHistoryDto[];
  events: TicketEventDto[];
  attachments: AttachmentDto[];
}

type PageState =
  | { status: 'loading' }
  | { status: 'ok'; data: TicketData }
  | { status: 'notFound' }
  | { status: 'error'; problem: ApiProblem };

type LoadMode = 'full' | 'silent' | 'poll';

const POLL_PERIOD_MS = 30_000;
const SILENT: RequestOptions = { silent: true };

const SLA_ICON: Record<string, string> = {
  'В норме': 'timer',
  'Под угрозой': 'warning',
  Нарушен: 'error',
  Выполнен: 'check',
  'Не применяется': 'schedule',
};

function listUrlFrom(state: unknown): string {
  const url = (state as { hdListUrl?: unknown } | null)?.hdListUrl;
  return typeof url === 'string' && /^\/tickets(?:[/?#]|$)/.test(url) ? url : '/tickets';
}

function unchanged(data: TicketData, ticket: TicketDto, comments: CommentDto[]): boolean {
  const ids = (list: CommentDto[]) =>
    list.map((comment) => `${comment.id}:${comment.attachments.map((a) => a.id).join()}`).join(';');
  return (
    data.ticket.version === ticket.version &&
    data.ticket.updatedAt === ticket.updatedAt &&
    ids(data.comments) === ids(comments)
  );
}

@Component({
  selector: 'hd-ticket-detail-page',
  imports: [
    AttachmentList,
    CommentComposer,
    CopyButton,
    DatePipe,
    EmptyState,
    ErrorState,
    InlineAlert,
    MatButtonModule,
    MatIconModule,
    PageHeader,
    PriorityBadge,
    RatingPanel,
    RouterLink,
    Skeleton,
    SlaIndicator,
    StatusBadge,
    TicketActionBar,
    TicketFeed,
    UserAvatar,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ticket-detail.page.html',
  styleUrl: './ticket-detail.page.scss',
})
export class TicketDetailPage implements HasUnsavedChanges {
  readonly id = input.required<string>();

  private readonly api = inject(TicketsApi);
  private readonly attachmentsApi = inject(AttachmentsApi);
  private readonly uploads = inject(PendingUploadsService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly title = inject(Title);
  private readonly notify = inject(NotifyService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dialog = inject(MatDialog);
  private readonly breakpoints = inject(BreakpointObserver);
  private readonly now = inject(NowService).now;
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);

  private readonly composer = viewChild(CommentComposer);
  private readonly actionBar = viewChild(TicketActionBar);
  private readonly chips = viewChild<ElementRef<HTMLElement>>('chips');
  private readonly refreshButton = viewChild<string, ElementRef<HTMLElement>>('refreshButton', {
    read: ElementRef,
  });

  protected readonly listUrl = this.router.parseUrl(listUrlFrom(inject(Location).getState()));
  protected readonly state = signal<PageState>({ status: 'loading' });
  protected readonly data = computed(() => {
    const state = this.state();
    return state.status === 'ok' ? state.data : null;
  });
  protected readonly feed = computed(() => {
    const data = this.data();
    return data ? buildFeed(data.ticket, data.comments, data.history, data.events) : [];
  });
  protected readonly files = computed(
    () => this.data()?.attachments.filter((attachment) => attachment.commentId === null) ?? [],
  );
  protected readonly description = computed(() => splitLinks(this.data()?.ticket.description ?? ''));
  protected readonly slaPanels = computed(() => {
    const ticket = this.data()?.ticket;
    if (!ticket) {
      return [];
    }
    const now = this.now();
    return [
      { title: 'Реакция', ...slaTargetView('RESPONSE', ticket, now) },
      { title: 'Решение', ...slaTargetView('RESOLUTION', ticket, now) },
    ];
  });
  protected readonly meIsRequester = computed(() => {
    const me = this.auth.currentUser();
    return me?.role === 'REQUESTER' && this.data()?.ticket.requester.id === me.id;
  });
  protected readonly actions = computed(() => {
    const data = this.data();
    const me = this.auth.currentUser();
    return data && me ? buildActions(data.ticket, me) : [];
  });
  private readonly awaitingSince = computed(
    () =>
      this.data()
        ?.history.filter((row) => row.toStatus === 'AWAITING_REQUESTER')
        .at(-1)?.changedAt,
  );
  protected readonly pendingUpload = signal<PendingUpload | null>(null);
  protected readonly retrying = signal(false);
  protected readonly conflict = signal(false);
  private readonly running = signal(false);
  private readonly dialogOpen = signal(false);
  /** Пока идет изменение или открыт диалог, опрос стоит: version на экране не меняется. */
  protected readonly busy = computed(() => this.running() || this.dialogOpen());

  protected readonly statusMeta = STATUS_META;
  protected readonly priorityMeta = PRIORITY_META;
  protected readonly impactLabel = IMPACT_LABEL;
  protected readonly urgencyLabel = URGENCY_LABEL;
  protected readonly categoryPath = categoryPath;
  protected readonly formatDayTime = formatDayTime;
  protected readonly slaIcon = SLA_ICON;

  private readonly reloads = new Subject<'full' | 'silent'>();
  private retrySubscription?: Subscription;
  private actionSubscription?: Subscription;
  /** true, пока выполняется загрузка не из опроса. */
  private refreshing = false;
  /** Исполнитель только что сам переназначил заявку. */
  private handedOff = false;
  private forcedLeave = false;

  constructor() {
    const idChanges = toObservable(this.id).pipe(
      // Повтор загрузки относится к прежней заявке: при смене id он отменяется, файлы остаются в очереди.
      tap(() => {
        this.retrySubscription?.unsubscribe();
        this.retrying.set(false);
        // Действие тоже принадлежит прежней заявке.
        this.actionSubscription?.unsubscribe();
        this.running.set(false);
        this.conflict.set(false);
        this.handedOff = false;
      }),
      map((): LoadMode => 'full'),
    );
    const polls = visibleTicks(POLL_PERIOD_MS, this.document).pipe(
      filter(() => this.state().status === 'ok' && !this.busy() && !this.refreshing),
      map((): LoadMode => 'poll'),
    );
    merge(idChanges, this.reloads, polls)
      .pipe(
        tap((mode) => {
          if (mode !== 'poll') {
            this.refreshing = true;
          }
          if (mode === 'full') {
            this.state.set({ status: 'loading' });
          }
        }),
        switchMap((mode) =>
          this.load(Number(this.id()), mode).pipe(
            map((data) => ({ data, mode })),
            catchError((error: HttpErrorResponse) => of({ problem: toApiProblem(error), mode })),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((result) => {
        this.refreshing = false;
        if ('problem' in result) {
          this.fail(result.problem, result.mode);
        } else if (result.data) {
          this.show(result.data);
        }
      });
  }

  hasUnsavedChanges(): boolean {
    return !this.forcedLeave && (this.composer()?.hasDraft() ?? false);
  }

  protected reload(): void {
    this.reloads.next('full');
  }

  protected silentReload(): void {
    this.reloads.next('silent');
  }

  protected onAction(action: TicketAction): void {
    const ticket = this.data()?.ticket;
    if (!ticket) {
      return;
    }
    const submit = (text: string | null) => runAction(this.api, ticket, action, text);
    if (!action.dialog) {
      this.running.set(true);
      this.actionSubscription = submit(null)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (updated) => {
            this.running.set(false);
            this.finishAction(action.success, updated);
          },
          error: (error: StepFailedError) => {
            this.running.set(false);
            this.handleOutcome(
              closingOutcome(error) ?? { kind: 'partial', problem: error.problem },
              action.success,
            );
          },
        });
      return;
    }
    const since = this.awaitingSince();
    const info =
      action.id === 'closeNoReply' && since
        ? `Ожидает ответа заявителя с ${formatDayTime(since)}. Заявка будет решена и закрыта.`
        : undefined;
    this.openDialog<ActionDialogData>(
      ActionDialog,
      { action, info, submit },
      action.success,
      action.dialog.text || info ? { ariaDescribedBy: 'hd-action-text' } : {},
    );
  }

  protected openAssign(): void {
    const ticket = this.data()?.ticket;
    const me = this.auth.currentUser();
    if (!ticket || !me) {
      return;
    }
    this.openDialog<AssignDialogData>(AssignDialog, { ticket, me }, 'Назначение сохранено', {}, () => {
      this.handedOff = me.role === 'EXECUTOR';
    });
  }

  protected openClassify(): void {
    const ticket = this.data()?.ticket;
    if (ticket) {
      this.openDialog<ClassificationDialogData>(ClassificationDialog, { ticket }, 'Классификация сохранена');
    }
  }

  protected onRated(ticket: TicketDto): void {
    // Тост об оценке показывает сама панель.
    this.finishAction(null, ticket);
  }

  protected retryUpload(): void {
    const files = this.pendingUpload()?.files;
    if (!files || this.retrying()) {
      return;
    }
    const ticketId = Number(this.id());
    this.retrying.set(true);
    this.retrySubscription = trackUpload(this.attachmentsApi.upload(ticketId, files))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        // complete срабатывает и при уничтожении компонента, поэтому успех обрабатывается в next.
        next: (state) => {
          if (state.kind === 'done') {
            this.retrying.set(false);
            this.dismissUpload();
            this.silentReload();
          }
        },
        error: (error: HttpErrorResponse) => {
          const problem = toApiProblem(error);
          this.retrying.set(false);
          // Отказ сервера (4xx) повтор не исправит.
          if (problem.status !== 0 && problem.status < 500) {
            this.dismissUpload();
          }
          void this.notify.error(`Файлы не загружены. ${problem.detail}`);
        },
      });
  }

  protected dismissUpload(): void {
    this.uploads.clear(Number(this.id()));
    this.pendingUpload.set(null);
  }

  private openDialog<D>(
    component: ComponentType<unknown>,
    data: D,
    successText: string,
    config: MatDialogConfig = {},
    onDone?: () => void,
  ): void {
    const ticketId = Number(this.id());
    this.dialogOpen.set(true);
    this.dialog
      .open<unknown, D, ActionOutcome>(component, { ...dialogSize(this.breakpoints), ...config, data })
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((outcome) => {
        this.dialogOpen.set(false);
        if (Number(this.id()) !== ticketId) {
          return;
        }
        this.handleOutcome(outcome, successText, onDone);
      });
  }

  private handleOutcome(outcome: ActionOutcome | undefined, successText: string, onDone?: () => void): void {
    if (outcome?.kind === 'done') {
      onDone?.();
      this.finishAction(successText, outcome.ticket);
    } else if (outcome?.kind === 'conflict') {
      this.conflict.set(true);
      this.refocus();
    } else if (outcome?.kind === 'partial') {
      void this.notify.error(outcome.problem.detail);
      this.silentReload();
      this.refocus();
    }
  }

  private finishAction(text: string | null, ticket: TicketDto): void {
    if (ticket.id !== Number(this.id())) {
      return;
    }
    // Кнопки обновляются сразу, остальное догружается тихо.
    this.state.update((state) =>
      state.status === 'ok' ? { status: 'ok', data: { ...state.data, ticket } } : state,
    );
    if (text) {
      void this.notify.success(text);
    }
    this.silentReload();
    this.refocus();
  }

  /** Возвращает фокус, потерянный после действия: нажатая кнопка исчезла или выключена. */
  private refocus(): void {
    afterNextRender(
      () => {
        const active = this.document.activeElement as HTMLElement | null;
        if (active && active !== this.document.body && active.isConnected && !active.matches(':disabled')) {
          return;
        }
        if (this.conflict()) {
          this.refreshButton()?.nativeElement.focus();
          return;
        }
        if (!this.actionBar()?.focusFirst()) {
          this.chips()?.nativeElement.focus();
        }
      },
      { injector: this.injector },
    );
  }

  private load(id: number, mode: LoadMode): Observable<TicketData | null> {
    if (mode !== 'poll') {
      return this.fetch(id, { silent: mode === 'silent' });
    }
    return forkJoin({ ticket: this.api.get(id, SILENT), comments: this.api.comments(id, SILENT) }).pipe(
      switchMap(({ ticket, comments }) => {
        const current = this.data();
        if (current && unchanged(current, ticket, comments)) {
          return of(null);
        }
        return forkJoin({
          history: this.api.history(id, SILENT),
          events: this.api.events(id, SILENT),
          attachments: this.attachmentsApi.list(id, SILENT),
        }).pipe(map((rest): TicketData => ({ ticket, comments, ...rest })));
      }),
    );
  }

  private fetch(id: number, opts: RequestOptions) {
    return forkJoin({
      ticket: this.api.get(id, opts),
      comments: this.api.comments(id, opts),
      history: this.api.history(id, opts),
      events: this.api.events(id, opts),
      attachments: this.attachmentsApi.list(id, opts),
    });
  }

  private show(data: TicketData): void {
    this.conflict.set(false);
    this.handedOff = false;
    this.state.set({ status: 'ok', data });
    this.pendingUpload.set(
      this.uploads.forTicket(data.ticket.id).find((upload) => upload.commentId === null) ?? null,
    );
    this.title.setTitle(`№ ${data.ticket.number} ${data.ticket.title} - Helpdesk`);
  }

  private fail(problem: ApiProblem, mode: LoadMode): void {
    // На смену пароля уже уводит перехватчик ошибок.
    if (problem.code === 'PASSWORD_CHANGE_REQUIRED') {
      return;
    }
    if (mode === 'full') {
      if (problem.status === 403) {
        void this.router.navigate(['/forbidden'], { replaceUrl: true });
      } else if (problem.status === 404) {
        this.state.set({ status: 'notFound' });
      } else {
        this.state.set({ status: 'error', problem });
      }
    } else if (problem.status === 403 || problem.status === 404) {
      this.leave();
    } else if (mode === 'silent') {
      void this.notify.error('Не удалось обновить заявку');
    }
  }

  /** Доступ к открытой карточке пропал: уходим в список без вопроса о черновике. */
  private leave(): void {
    this.forcedLeave = true;
    void this.router.navigate(['/tickets']);
    void this.notify.info(this.handedOff ? 'Заявка передана, доступ к ней закрыт' : 'Доступ к заявке закрыт');
  }
}
