import { HttpEventType, HttpResponse, type HttpEvent } from '@angular/common/http';
import { firstValueFrom, of, toArray } from 'rxjs';

import type { AttachmentDto } from '@core/api/models';

import { trackUpload } from './upload';

describe('trackUpload', () => {
  it('maps upload events to progress and done states', async () => {
    const events = of<HttpEvent<AttachmentDto[]>[]>(
      { type: HttpEventType.Sent },
      { type: HttpEventType.UploadProgress, loaded: 1, total: 3 },
      { type: HttpEventType.UploadProgress, loaded: 3, total: 3 },
      new HttpResponse<AttachmentDto[]>({ body: [] }),
    );

    const states = await firstValueFrom(trackUpload(events).pipe(toArray()));

    expect(states).toEqual([
      { kind: 'progress', percent: 33 },
      { kind: 'progress', percent: 100 },
      { kind: 'done', attachments: [] },
    ]);
  });
});
