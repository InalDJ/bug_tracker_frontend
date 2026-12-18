import { CdkTextareaAutosize } from '@angular/cdk/text-field';
import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';

import { toApiProblem } from '@core/api/api-problem';
import { AttachmentsApi } from '@core/api/attachments-api.service';
import type { TicketDto } from '@core/api/models';
import { TicketsApi } from '@core/api/tickets-api.service';
import { applyServerErrors } from '@shared/forms/server-errors';
import { notBlank } from '@shared/forms/validators';
import { NotifyService } from '@shared/notify/notify.service';
import { FileDropzone } from '@shared/ui/file-dropzone/file-dropzone';
import { FORM_FIELD_DEFAULTS } from '@shared/ui/form-field-defaults';
import { InlineAlert } from '@shared/ui/inline-alert/inline-alert';

import { PendingUploadsService } from '../shared/pending-uploads.service';
import { trackUpload } from '../shared/upload';

interface FailedUpload {
  commentId: number;
  files: File[];
}

@Component({
  selector: 'hd-comment-composer',
  imports: [
    CdkTextareaAutosize,
    FileDropzone,
    InlineAlert,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatProgressBarModule,
    MatSlideToggleModule,
    ReactiveFormsModule,
  ],
  providers: [FORM_FIELD_DEFAULTS],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './comment-composer.html',
  styleUrl: './comment-composer.scss',
})
export class CommentComposer {
  readonly ticket = input.required<TicketDto>();
  readonly meIsRequester = input.required<boolean>();
  readonly posted = output();

  private readonly api = inject(TicketsApi);
  private readonly attachments = inject(AttachmentsApi);
  private readonly uploads = inject(PendingUploadsService);
  private readonly notify = inject(NotifyService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly textarea = viewChild.required<ElementRef<HTMLTextAreaElement>>('textarea');

  protected readonly form = new FormGroup({
    body: new FormControl('', { nonNullable: true, validators: [notBlank, Validators.maxLength(4000)] }),
    internal: new FormControl(false, { nonNullable: true }),
  });
  protected readonly files = signal<File[]>([]);
  protected readonly pending = signal(false);
  protected readonly percent = signal<number | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly failed = signal<FailedUpload | null>(null);
  private readonly internalValue = toSignal(this.form.controls.internal.valueChanges, {
    initialValue: false,
  });
  protected readonly internal = computed(
    () => this.ticket().permissions.canCommentInternal && this.internalValue(),
  );
  protected readonly awaiting = computed(
    () => this.ticket().status === 'AWAITING_REQUESTER' && this.meIsRequester(),
  );

  hasDraft(): boolean {
    return this.form.controls.body.value.trim() !== '' || this.files().length > 0;
  }

  protected submit(event?: Event): void {
    event?.preventDefault();
    if (this.pending()) {
      return;
    }
    const { body } = this.form.controls;
    if (body.invalid) {
      body.markAsTouched();
      this.textarea().nativeElement.focus();
      return;
    }
    this.pending.set(true);
    this.error.set(null);
    this.api
      .addComment(this.ticket().id, { body: body.value, internal: this.internal() })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (comment) => this.uploadFiles(comment.id),
        error: (error: HttpErrorResponse) => {
          this.pending.set(false);
          this.error.set(applyServerErrors(this.form, toApiProblem(error)));
        },
      });
  }

  protected retry(): void {
    const failed = this.failed();
    if (!failed || this.pending()) {
      return;
    }
    const ticketId = this.ticket().id;
    this.pending.set(true);
    trackUpload(this.attachments.upload(ticketId, failed.files, failed.commentId))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        // complete срабатывает и при уничтожении компонента, поэтому успех обрабатывается в next.
        next: (state) => {
          if (state.kind === 'done') {
            this.pending.set(false);
            this.uploads.clear(ticketId, failed.commentId);
            this.failed.set(null);
            this.posted.emit();
          }
        },
        error: (error: HttpErrorResponse) => {
          const problem = toApiProblem(error);
          this.pending.set(false);
          // Отказ сервера (4xx) повтор не исправит.
          if (problem.status !== 0 && problem.status < 500) {
            this.uploads.clear(ticketId, failed.commentId);
            this.failed.set(null);
          }
          void this.notify.error(`Файлы не загружены. ${problem.detail}`);
        },
      });
  }

  private uploadFiles(commentId: number): void {
    const files = this.files();
    if (files.length === 0) {
      this.finish();
      return;
    }
    const ticketId = this.ticket().id;
    this.percent.set(0);
    trackUpload(this.attachments.upload(ticketId, files, commentId))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (state) => {
          if (state.kind === 'progress') {
            this.percent.set(state.percent);
          } else {
            this.finish();
          }
        },
        error: (error: HttpErrorResponse) => {
          const problem = toApiProblem(error);
          // Комментарий уже сохранен: повторяется только загрузка файлов, и только если повтор поможет.
          if (problem.status === 0 || problem.status >= 500) {
            this.uploads.set(ticketId, files, commentId);
            this.failed.set({ commentId, files });
          }
          this.finish(problem.detail);
        },
      });
  }

  private finish(uploadError?: string): void {
    this.form.reset();
    this.files.set([]);
    this.percent.set(null);
    this.pending.set(false);
    this.textarea().nativeElement.focus();
    if (uploadError === undefined) {
      void this.notify.success('Комментарий добавлен');
    } else {
      void this.notify.error(`Комментарий добавлен, но файлы не загружены. ${uploadError}`);
    }
    this.posted.emit();
  }
}
