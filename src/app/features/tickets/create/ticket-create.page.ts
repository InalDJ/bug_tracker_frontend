import { CdkTextareaAutosize } from '@angular/cdk/text-field';
import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatRadioModule } from '@angular/material/radio';
import { Router } from '@angular/router';
import { catchError, debounceTime, filter, of } from 'rxjs';

import { toApiProblem } from '@core/api/api-problem';
import { AttachmentsApi } from '@core/api/attachments-api.service';
import { CatalogApi } from '@core/api/catalog-api.service';
import type { CategoryDto, TicketDto, TicketPriority } from '@core/api/models';
import { TicketsApi } from '@core/api/tickets-api.service';
import { AuthService } from '@core/auth/auth.service';
import { readTicketDraft, removeTicketDraft, writeTicketDraft } from '@core/drafts/ticket-draft-storage';
import { formatDateTime } from '@shared/format/relative';
import { applyServerErrors } from '@shared/forms/server-errors';
import { notBlank, trimmedLength } from '@shared/forms/validators';
import type { HasUnsavedChanges } from '@shared/navigation/unsaved-changes.guard';
import { NotifyService } from '@shared/notify/notify.service';
import { CategorySelect } from '@shared/ui/category-select/category-select';
import { ConfirmService } from '@shared/ui/confirm-dialog/confirm.service';
import { FileDropzone } from '@shared/ui/file-dropzone/file-dropzone';
import { FORM_FIELD_DEFAULTS } from '@shared/ui/form-field-defaults';
import { InlineAlert } from '@shared/ui/inline-alert/inline-alert';
import { PageHeader } from '@shared/ui/page-header/page-header';

import { PendingUploadsService } from '../shared/pending-uploads.service';
import { trackUpload } from '../shared/upload';
import { PRIORITY_OPTIONS } from './priority-options';

type Step = 1 | 2;

function hasCategory(categories: readonly CategoryDto[], id: number): boolean {
  return categories.some((category) => category.id === id || hasCategory(category.children, id));
}

@Component({
  selector: 'hd-ticket-create-page',
  imports: [
    CategorySelect,
    CdkTextareaAutosize,
    FileDropzone,
    InlineAlert,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatProgressBarModule,
    MatRadioModule,
    PageHeader,
    ReactiveFormsModule,
  ],
  providers: [FORM_FIELD_DEFAULTS],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ticket-create.page.html',
  styleUrl: './ticket-create.page.scss',
})
export class TicketCreatePage implements HasUnsavedChanges {
  private readonly api = inject(TicketsApi);
  private readonly attachments = inject(AttachmentsApi);
  private readonly uploads = inject(PendingUploadsService);
  private readonly notify = inject(NotifyService);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly auth = inject(AuthService);
  private readonly confirm = inject(ConfirmService);
  /** Без пользователя черновики выключены. */
  private readonly ownerId = this.auth.currentUser()?.id ?? null;

  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');
  private readonly titleInput = viewChild.required<ElementRef<HTMLInputElement>>('titleInput');
  private readonly descriptionInput = viewChild.required<ElementRef<HTMLTextAreaElement>>('descriptionInput');

  protected readonly form = new FormGroup({
    title: new FormControl('', { nonNullable: true, validators: [trimmedLength(3, 255)] }),
    description: new FormControl('', {
      nonNullable: true,
      validators: [notBlank, Validators.maxLength(2000)],
    }),
    categoryId: new FormControl<number | null>(null),
    priority: new FormControl<TicketPriority | null>(null),
  });
  protected readonly priorities = PRIORITY_OPTIONS;
  protected readonly files = signal<File[]>([]);
  protected readonly step = signal<Step>(1);
  protected readonly pending = signal(false);
  protected readonly percent = signal<number | null>(null);
  protected readonly error = signal<string | null>(null);

  private readonly loadedCategories = toSignal(
    inject(CatalogApi)
      .categories()
      .pipe(catchError(() => of(null))),
  );
  protected readonly categories = computed(() => this.loadedCategories() ?? []);
  protected readonly categoriesHint = computed(() =>
    this.loadedCategories() === null ? 'Категории не загрузились' : undefined,
  );

  protected readonly draftRestoredAt = signal<string | null>(null);
  protected readonly formatDateTime = formatDateTime;

  private submitted = false;
  private destroyed = false;
  /** Заявка создана: черновик больше не пишется. */
  private draftClosed = false;

  constructor() {
    this.restoreDraft();
    this.form.valueChanges.pipe(debounceTime(400), takeUntilDestroyed()).subscribe(() => this.saveDraft());
    this.destroyRef.onDestroy(() => {
      // Последние нажатия, не дождавшиеся паузы.
      this.saveDraft();
      this.destroyed = true;
    });
  }

  hasUnsavedChanges(): boolean {
    if (this.submitted) {
      return false;
    }
    if (this.files().length > 0) {
      return true;
    }
    return this.form.dirty && !this.saveDraft();
  }

  unsavedChangesText(): string {
    return this.files().length > 0 && this.ownerId !== null
      ? 'Прикрепленные файлы не сохранятся.'
      : 'Введенные данные не сохранятся.';
  }

  protected discardDraft(): void {
    this.confirm
      .confirm({
        title: 'Удалить черновик?',
        text: 'Введенный текст будет удален.',
        confirmLabel: 'Удалить',
        tone: 'danger',
      })
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        if (this.ownerId !== null) {
          removeTicketDraft(this.ownerId);
        }
        this.form.reset();
        this.files.set([]);
        this.draftRestoredAt.set(null);
        this.step.set(1);
        this.afterRender(() => this.titleInput().nativeElement.focus());
      });
  }

  protected next(): void {
    if (this.stepOneInvalid()) {
      this.showStepOneErrors();
      return;
    }
    this.goTo(2);
  }

  protected goTo(step: Step): void {
    this.step.set(step);
    this.afterRender(() => this.heading().nativeElement.focus());
  }

  protected submit(): void {
    if (this.pending()) {
      return;
    }
    if (this.stepOneInvalid()) {
      this.showStepOneErrors();
      return;
    }
    this.saveDraft();
    this.pending.set(true);
    this.error.set(null);
    const { title, description, categoryId, priority } = this.form.getRawValue();
    // Без takeUntilDestroyed: сервер мог уже создать заявку, запрос не отменяется.
    this.api
      .create({
        title: title.trim(),
        description,
        ...(categoryId !== null && { categoryId }),
        ...(priority !== null && { priority }),
      })
      .subscribe({
        next: (ticket) => (this.destroyed ? this.createdAfterLeave(ticket) : this.uploadFiles(ticket)),
        error: (error: HttpErrorResponse) => {
          if (!this.destroyed) {
            this.showServerError(error);
          }
        },
      });
  }

  private restoreDraft(): void {
    if (this.ownerId === null) {
      return;
    }
    const draft = readTicketDraft(this.ownerId);
    if (!draft) {
      return;
    }
    const { savedAt, ...value } = draft;
    // С событиями: CategorySelect обновляет свой текст по valueChanges.
    this.form.patchValue(value);
    this.draftRestoredAt.set(savedAt);
    const { categoryId } = value;
    if (categoryId === null) {
      return;
    }
    const check = effect(() => {
      const categories = this.loadedCategories();
      if (!categories) {
        return;
      }
      check.destroy();
      untracked(() => {
        const control = this.form.controls.categoryId;
        if (control.value === categoryId && !hasCategory(categories, categoryId)) {
          control.setValue(null);
        }
      });
    });
  }

  /** true, если в хранилище лежит актуальное состояние формы. */
  private saveDraft(): boolean {
    const ownerId = this.ownerId;
    // Проверка пользователя защищает от записи после выхода или смены пользователя.
    if (
      ownerId === null ||
      this.draftClosed ||
      this.submitted ||
      this.pending() ||
      this.auth.currentUser()?.id !== ownerId
    ) {
      return false;
    }
    const value = this.form.getRawValue();
    if (
      !value.title.trim() &&
      !value.description.trim() &&
      value.categoryId === null &&
      value.priority === null
    ) {
      removeTicketDraft(ownerId);
      return true;
    }
    return writeTicketDraft(ownerId, { ...value, savedAt: new Date().toISOString() });
  }

  private closeDraft(): void {
    if (this.ownerId !== null) {
      removeTicketDraft(this.ownerId);
    }
    this.draftClosed = true;
  }

  private createdAfterLeave(ticket: TicketDto): void {
    this.closeDraft();
    const files = this.files();
    if (files.length > 0) {
      this.uploads.set(ticket.id, files);
    }
    void this.notify.success(`Заявка № ${ticket.number} создана`);
  }

  private stepOneInvalid(): boolean {
    const { title, description } = this.form.controls;
    return title.invalid || description.invalid;
  }

  private showStepOneErrors(): void {
    const { title, description } = this.form.controls;
    title.markAsTouched();
    description.markAsTouched();
    this.step.set(1);
    const target = title.invalid ? this.titleInput : this.descriptionInput;
    this.afterRender(() => target().nativeElement.focus());
  }

  private showServerError(error: HttpErrorResponse): void {
    const problem = toApiProblem(error);
    this.pending.set(false);
    this.error.set(applyServerErrors(this.form, problem));
    const fields = problem.errors?.map((item) => item.field) ?? [];
    if (fields.includes('title') || fields.includes('description')) {
      this.showStepOneErrors();
    } else if (fields.includes('categoryId')) {
      this.goTo(2);
    }
  }

  private uploadFiles(ticket: TicketDto): void {
    this.closeDraft();
    const files = this.files();
    if (files.length === 0) {
      this.finish(ticket);
      return;
    }
    this.percent.set(0);
    let done = false;
    this.destroyRef.onDestroy(() => {
      if (!done) {
        this.uploads.set(ticket.id, files);
      }
    });
    trackUpload(this.attachments.upload(ticket.id, files))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (state) => {
          if (state.kind === 'progress') {
            this.percent.set(state.percent);
          } else {
            done = true;
            this.finish(ticket);
          }
        },
        error: (error: HttpErrorResponse) => {
          done = true;
          const problem = toApiProblem(error);
          // Заявка уже создана: файлы можно догрузить из карточки, если повтор поможет.
          if (problem.status === 0 || problem.status >= 500) {
            this.uploads.set(ticket.id, files);
          }
          this.finish(ticket, problem.detail);
        },
      });
  }

  private finish(ticket: TicketDto, uploadError?: string): void {
    this.submitted = true;
    if (uploadError === undefined) {
      void this.notify.success(
        `Заявка № ${ticket.number} создана. Ожидаемая реакция до ${formatDateTime(ticket.sla.responseDueAt)}`,
      );
    } else {
      void this.notify.error(`Заявка № ${ticket.number} создана, но файлы не загружены. ${uploadError}`);
    }
    void this.router.navigate(['/tickets', ticket.id]);
  }

  private afterRender(action: () => void): void {
    afterNextRender(action, { injector: this.injector });
  }
}
