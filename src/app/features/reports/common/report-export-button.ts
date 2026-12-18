import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  DestroyRef,
  inject,
  input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { finalize } from 'rxjs';

import { toApiProblem } from '@core/api/api-problem';
import type { ReportQuery } from '@core/api/models';
import { ReportsApiService } from '@core/api/reports-api.service';
import { NotifyService } from '@shared/notify/notify.service';
import { fileNameFromDisposition, readBlobText, saveBlob } from '@shared/util/download';

@Component({
  selector: 'hd-report-export-button',
  imports: [MatButtonModule, MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button
      matButton="filled"
      type="button"
      disabledInteractive
      [disabled]="busy()"
      [attr.aria-busy]="busy() ? 'true' : null"
      (click)="download()"
    >
      <mat-icon svgIcon="download" aria-hidden="true" />
      {{ busy() ? 'Выгрузка…' : 'Выгрузить в Excel' }}
    </button>
  `,
})
export class ReportExportButton {
  readonly query = input.required<ReportQuery>();

  protected readonly busy = signal(false);

  private readonly api = inject(ReportsApiService);
  private readonly notify = inject(NotifyService);
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);

  protected download(): void {
    if (this.busy()) return;
    const query = this.query();
    const fallback = `report_${query.start.replaceAll('-', '')}_${query.end.replaceAll('-', '')}.xlsx`;
    this.busy.set(true);
    this.api
      .export(query, { silent: true })
      .pipe(
        finalize(() => this.busy.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (response) => {
          const name = fileNameFromDisposition(response.headers.get('Content-Disposition'), fallback);
          saveBlob(response.body!, name, this.document);
        },
        error: (error: HttpErrorResponse) => void this.reportError(error),
      });
  }

  /** При `responseType: 'blob'` тело ошибки сервера тоже приходит как Blob. */
  private async reportError(error: HttpErrorResponse): Promise<void> {
    const fallback = 'Не удалось выгрузить отчет';
    let source = error;
    if (error.error instanceof Blob) {
      try {
        const body: unknown = JSON.parse(await readBlobText(error.error));
        source = new HttpErrorResponse({
          error: body,
          status: error.status,
          statusText: error.statusText,
          headers: error.headers,
          url: error.url ?? undefined,
        });
      } catch {
        void this.notify.error(fallback);
        return;
      }
    }
    void this.notify.error(toApiProblem(source).detail || fallback);
  }
}
