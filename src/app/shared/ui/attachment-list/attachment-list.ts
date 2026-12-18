import type { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  DestroyRef,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { filter, finalize, switchMap } from 'rxjs';

import { toApiProblem } from '@core/api/api-problem';
import { AttachmentsApi } from '@core/api/attachments-api.service';
import type { AttachmentDto } from '@core/api/models';
import { formatBytes } from '@shared/format/bytes';
import { NotifyService } from '@shared/notify/notify.service';
import { ConfirmService } from '@shared/ui/confirm-dialog/confirm.service';
import { saveBlob } from '@shared/util/download';

const PREVIEW_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];

@Component({
  selector: 'hd-attachment-list',
  imports: [MatButtonModule, MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ul>
      @for (attachment of attachments(); track attachment.id) {
        <li>
          <div class="row">
            <mat-icon
              [svgIcon]="attachment.contentType.startsWith('image/') ? 'image' : 'description'"
              aria-hidden="true"
            />
            <button matButton type="button" class="name" (click)="download(attachment)">
              {{ attachment.fileName }}
            </button>
            <span class="size">{{ formatBytes(attachment.sizeBytes) }}</span>
            <button
              matIconButton
              type="button"
              [attr.aria-label]="'Скачать ' + attachment.fileName"
              (click)="download(attachment)"
            >
              <mat-icon svgIcon="download" aria-hidden="true" />
            </button>
            @if (attachment.canDelete) {
              <button
                matIconButton
                type="button"
                [attr.aria-label]="'Удалить ' + attachment.fileName"
                [disabled]="deleting().has(attachment.id)"
                (click)="remove(attachment)"
              >
                <mat-icon svgIcon="delete" aria-hidden="true" />
              </button>
            }
          </div>
          @if (thumbnails().get(attachment.id); as url) {
            <img
              [src]="url"
              [alt]="'Предпросмотр: ' + attachment.fileName"
              (error)="hideThumbnail(attachment.id)"
            />
          }
        </li>
      }
    </ul>
  `,
  styleUrl: './attachment-list.scss',
})
export class AttachmentList {
  readonly attachments = input.required<AttachmentDto[]>();
  /** Список изменился, его нужно перечитать: файл удален или удаление отклонено (404, 422). */
  readonly deleted = output<number>();

  private readonly api = inject(AttachmentsApi);
  private readonly notify = inject(NotifyService);
  private readonly confirmService = inject(ConfirmService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly document = inject(DOCUMENT);

  protected readonly formatBytes = formatBytes;
  protected readonly deleting = signal<ReadonlySet<number>>(new Set());
  protected readonly thumbnails = signal<ReadonlyMap<number, string>>(new Map());
  private readonly requested = new Set<number>();
  private readonly objectUrls = new Set<string>();

  constructor() {
    effect(() => {
      const attachments = this.attachments();
      untracked(() => this.loadThumbnails(attachments));
    });
    this.destroyRef.onDestroy(() => this.objectUrls.forEach((url) => URL.revokeObjectURL(url)));
  }

  protected download(attachment: AttachmentDto): void {
    this.api
      .content(attachment.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (blob) => saveBlob(blob, attachment.fileName, this.document),
        error: () => this.notify.error('Не удалось скачать файл'),
      });
  }

  protected remove({ id, fileName }: AttachmentDto): void {
    this.confirmService
      .confirm({
        title: 'Удалить файл?',
        text: `Файл «${fileName}» будет удален.`,
        confirmLabel: 'Удалить',
        tone: 'danger',
      })
      .pipe(
        filter(Boolean),
        switchMap(() => {
          this.setDeleting(id, true);
          return this.api.delete(id, { silent: true }).pipe(finalize(() => this.setDeleting(id, false)));
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          void this.notify.success('Файл удален');
          this.deleted.emit(id);
        },
        error: (error: HttpErrorResponse) => {
          const problem = toApiProblem(error);
          void this.notify.error(problem.detail);
          if (problem.status === 404 || problem.status === 422) {
            this.deleted.emit(id);
          }
        },
      });
  }

  private setDeleting(id: number, on: boolean): void {
    this.deleting.update((set) => {
      const next = new Set(set);
      if (on) {
        next.add(id);
      } else {
        next.delete(id);
      }
      return next;
    });
  }

  protected hideThumbnail(id: number): void {
    this.thumbnails.update((map) => new Map([...map].filter(([key]) => key !== id)));
  }

  private loadThumbnails(attachments: readonly AttachmentDto[]): void {
    for (const { id, contentType } of attachments) {
      if (!PREVIEW_TYPES.includes(contentType) || this.requested.has(id)) {
        continue;
      }
      this.requested.add(id);
      this.api
        .content(id, true)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (blob) => {
            const url = URL.createObjectURL(blob);
            this.objectUrls.add(url);
            this.thumbnails.update((map) => new Map(map).set(id, url));
          },
          // Без миниатюры файл по-прежнему можно скачать.
          error: () => undefined,
        });
    }
  }
}
