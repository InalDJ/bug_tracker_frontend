import { BreakpointObserver } from '@angular/cdk/layout';
import { DatePipe } from '@angular/common';
import type { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import {
  MAT_PAGINATOR_DEFAULT_OPTIONS,
  MatPaginatorIntl,
  MatPaginatorModule,
  PageEvent,
} from '@angular/material/paginator';
import { MatSelectModule } from '@angular/material/select';
import {
  Observable,
  catchError,
  debounceTime,
  distinctUntilChanged,
  finalize,
  from,
  map,
  of,
  switchMap,
} from 'rxjs';

import { AdminApi } from '@core/api/admin-api.service';
import type { AdminUserQuery, UserCreatedResponse } from '@core/api/admin-models';
import { toApiProblem } from '@core/api/api-problem';
import type { UserDto, UserRole } from '@core/api/models';
import { AuthService } from '@core/auth/auth.service';
import { ROLE_LABEL } from '@shared/format/labels';
import { NotifyService } from '@shared/notify/notify.service';
import { ConfirmService } from '@shared/ui/confirm-dialog/confirm.service';
import { EmptyState } from '@shared/ui/empty-state/empty-state';
import { ErrorState } from '@shared/ui/error-state/error-state';
import { FORM_FIELD_DEFAULTS } from '@shared/ui/form-field-defaults';
import { RuPaginatorIntl } from '@shared/ui/paginator-intl';
import { Skeleton } from '@shared/ui/skeleton/skeleton';

import { adminResource } from '../common/admin-resource';
import { adminDialogConfig, focusAfterRender } from '../common/admin-ui';
import { TemporaryPasswordData, TemporaryPasswordDialog } from './temporary-password-dialog';
import { UserDialog, UserDialogData } from './user-dialog';

@Component({
  selector: 'hd-users-page',
  imports: [
    DatePipe,
    EmptyState,
    ErrorState,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatMenuModule,
    MatPaginatorModule,
    MatSelectModule,
    ReactiveFormsModule,
    Skeleton,
  ],
  providers: [
    FORM_FIELD_DEFAULTS,
    { provide: MatPaginatorIntl, useClass: RuPaginatorIntl },
    { provide: MAT_PAGINATOR_DEFAULT_OPTIONS, useValue: { formFieldAppearance: 'outline' } },
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './users.page.html',
  styleUrl: './users.page.scss',
})
export class UsersPage {
  private readonly api = inject(AdminApi);
  private readonly auth = inject(AuthService);
  private readonly dialog = inject(MatDialog);
  private readonly breakpoints = inject(BreakpointObserver);
  private readonly confirm = inject(ConfirmService);
  private readonly notify = inject(NotifyService);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');

  protected readonly search = new FormControl('', { nonNullable: true });
  protected readonly role = new FormControl<UserRole | ''>('', { nonNullable: true });
  protected readonly status = new FormControl<'' | 'true' | 'false'>('', { nonNullable: true });
  protected readonly roleLabel = ROLE_LABEL;
  protected readonly roles = Object.keys(ROLE_LABEL) as UserRole[];
  protected readonly pageSizes = [10, 20, 50];

  private readonly query = signal<AdminUserQuery>({ page: 0, size: 20 });
  protected readonly users = adminResource(() => this.api.users(this.query()));
  private readonly groups = adminResource(() => this.api.groups());
  protected readonly lookupsReady = computed(() => this.groups.state().status !== 'loading');
  protected readonly selfId = computed(() => this.auth.currentUser()?.id ?? 0);
  protected readonly filtered = computed(() => {
    const { q, role, active } = this.query();
    return !!q || !!role || active !== undefined;
  });

  private readonly pending = new Set<number>();
  private menuTrigger: HTMLElement | null = null;

  constructor() {
    this.search.valueChanges
      .pipe(
        debounceTime(300),
        map((value) => value.trim()),
        distinctUntilChanged(),
        takeUntilDestroyed(),
      )
      .subscribe((q) => this.applyFilter({ q: q || undefined }));
    this.role.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe((role) => this.applyFilter({ role: role || undefined }));
    this.status.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe((value) => this.applyFilter({ active: value ? value === 'true' : undefined }));
  }

  protected groupNames(user: UserDto): string {
    return user.groups.map((group) => group.name).join(', ') || '-';
  }

  protected onPage({ pageIndex, pageSize }: PageEvent): void {
    this.query.update((query) => ({ ...query, page: pageIndex, size: pageSize }));
    void this.users.refresh();
  }

  protected rememberTrigger(event: Event): void {
    this.menuTrigger = event.currentTarget as HTMLElement;
  }

  protected create(event: Event): void {
    if (!this.lookupsReady()) return;
    const button = event.currentTarget as HTMLElement;
    this.finish(
      button,
      this.openUserDialog<UserCreatedResponse>({ mode: 'create', ...this.lookups() }, button).pipe(
        switchMap((result): Observable<unknown> => {
          if (!result) {
            return of(null);
          }
          const refreshed = this.users.refresh();
          if (!result.temporaryPassword) {
            this.notify.success('Пользователь создан');
            return from(refreshed);
          }
          return this.showPassword(
            { username: result.user.username, password: result.temporaryPassword },
            button,
          ).pipe(switchMap(() => refreshed));
        }),
      ),
    );
  }

  protected edit(user: UserDto): void {
    if (!this.lookupsReady()) return;
    const trigger = this.menuTrigger;
    this.finish(
      trigger,
      this.openUserDialog<UserDto>({ mode: 'edit', user, ...this.lookups() }, trigger).pipe(
        switchMap((result): Observable<unknown> => {
          if (!result) {
            return of(null);
          }
          this.notify.success('Изменения сохранены');
          return from(this.users.refresh());
        }),
      ),
    );
  }

  protected resetPassword(user: UserDto): void {
    if (this.pending.has(user.id)) {
      return;
    }
    const trigger = this.menuTrigger;
    this.finish(
      trigger,
      this.confirm
        .confirm({
          title: 'Сбросить пароль?',
          text: `Текущий пароль пользователя «${user.username}» перестанет действовать, пользователь выйдет из системы.`,
          confirmLabel: 'Сбросить',
        })
        .pipe(
          switchMap((confirmed): Observable<unknown> => {
            if (!confirmed) {
              return of(null);
            }
            return this.track(user.id, this.api.resetPassword(user.id)).pipe(
              switchMap(({ temporaryPassword }) =>
                this.showPassword({ username: user.username, password: temporaryPassword }, trigger),
              ),
              switchMap(() => this.users.refresh()),
            );
          }),
        ),
    );
  }

  protected toggleActive(user: UserDto): void {
    if (this.pending.has(user.id)) {
      return;
    }
    const trigger = this.menuTrigger;
    const options = user.active
      ? {
          title: 'Деактивировать пользователя?',
          text: `«${user.fullName}» не сможет войти. Незакрытые заявки, где он исполнитель, останутся без исполнителя (группа сохранится).`,
          confirmLabel: 'Деактивировать',
          tone: 'danger' as const,
        }
      : {
          title: 'Активировать пользователя?',
          text: `«${user.fullName}» снова сможет входить в систему.`,
          confirmLabel: 'Активировать',
        };
    this.finish(
      trigger,
      this.confirm.confirm(options).pipe(
        switchMap((confirmed): Observable<unknown> => {
          if (!confirmed) {
            return of(null);
          }
          const { fullName, email, role, active, groups } = user;
          const request = { fullName, email, role, active: !active, groupIds: groups.map((g) => g.id) };
          return this.track(user.id, this.api.updateUser(user.id, request)).pipe(
            switchMap(() => {
              this.notify.success(active ? 'Пользователь деактивирован' : 'Пользователь активирован');
              return this.users.refresh();
            }),
          );
        }),
      ),
    );
  }

  private applyFilter(patch: AdminUserQuery): void {
    this.query.update((query) => ({ ...query, ...patch, page: 0 }));
    void this.users.refresh();
  }

  private lookups(): { groups: UserDialogData['groups']; selfId: number } {
    return { groups: this.groups.data() ?? [], selfId: this.selfId() };
  }

  private openUserDialog<R>(data: UserDialogData, trigger: HTMLElement | null): Observable<R | undefined> {
    return this.dialog
      .open<UserDialog, UserDialogData, R>(UserDialog, adminDialogConfig(this.breakpoints, data, trigger))
      .afterClosed();
  }

  /** Пароль живет только в данных диалога: страница его не сохраняет. */
  private showPassword(data: TemporaryPasswordData, trigger: HTMLElement | null): Observable<unknown> {
    return this.dialog
      .open(TemporaryPasswordDialog, {
        ...adminDialogConfig(this.breakpoints, data, trigger),
        disableClose: true,
      })
      .afterClosed();
  }

  private track<T>(id: number, request: Observable<T>): Observable<T> {
    this.pending.add(id);
    return request.pipe(finalize(() => this.pending.delete(id)));
  }

  /** `flow` выдает ровно одно значение, после чего фокус возвращается на триггер. */
  private finish(trigger: HTMLElement | null, flow: Observable<unknown>): void {
    flow
      .pipe(
        catchError((error: unknown) => {
          this.notify.error(toApiProblem(error as HttpErrorResponse).detail);
          return of(null);
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => focusAfterRender(this.injector, trigger, () => this.heading().nativeElement));
  }
}
