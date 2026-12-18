import { HttpEventType, type HttpEvent } from '@angular/common/http';
import { mergeMap, type Observable } from 'rxjs';

import type { AttachmentDto } from '@core/api/models';

export type UploadState =
  { kind: 'progress'; percent: number } | { kind: 'done'; attachments: AttachmentDto[] };

export function trackUpload(events$: Observable<HttpEvent<AttachmentDto[]>>): Observable<UploadState> {
  return events$.pipe(
    mergeMap((event): UploadState[] => {
      if (event.type === HttpEventType.UploadProgress) {
        const percent = event.total ? Math.round((event.loaded / event.total) * 100) : 0;
        return [{ kind: 'progress', percent }];
      }
      if (event.type === HttpEventType.Response) {
        return [{ kind: 'done', attachments: event.body ?? [] }];
      }
      return [];
    }),
  );
}
