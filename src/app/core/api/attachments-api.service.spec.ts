import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { SILENT_ERRORS } from '../http/error.interceptor';
import { AttachmentsApi } from './attachments-api.service';

describe('AttachmentsApi', () => {
  let api: AttachmentsApi;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(AttachmentsApi);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('lists ticket attachments', () => {
    api.list(5).subscribe();
    const req = http.expectOne('/api/tickets/5/attachments');
    expect(req.request.method).toBe('GET');
    req.flush([]);
  });

  it('lists silently when asked', () => {
    api.list(5, { silent: true }).subscribe();
    const req = http.expectOne('/api/tickets/5/attachments');
    expect(req.request.context.get(SILENT_ERRORS)).toBe(true);
    req.flush([]);
  });

  it('deletes an attachment', () => {
    api.delete(3, { silent: true }).subscribe();
    const req = http.expectOne('/api/attachments/3');
    expect(req.request.method).toBe('DELETE');
    expect(req.request.context.get(SILENT_ERRORS)).toBe(true);
    req.flush(null, { status: 204, statusText: 'No Content' });
  });

  it('requests content as a blob without the inline param by default', () => {
    api.content(3).subscribe();
    const req = http.expectOne('/api/attachments/3/content');
    expect(req.request.responseType).toBe('blob');
    expect(req.request.params.has('inline')).toBe(false);
    req.flush(new Blob());
  });

  it('adds inline=true when asked', () => {
    api.content(3, true).subscribe();
    const req = http.expectOne((r) => r.url === '/api/attachments/3/content');
    expect(req.request.params.get('inline')).toBe('true');
    req.flush(new Blob());
  });

  it('uploads files with commentId as multipart and reports progress', () => {
    api.upload(5, [new File(['a'], 'a.txt'), new File(['b'], 'b.txt')], 9).subscribe();
    const req = http.expectOne('/api/tickets/5/attachments');
    expect(req.request.method).toBe('POST');
    expect(req.request.reportProgress).toBe(true);
    const form = req.request.body as FormData;
    expect(form.getAll('files').map((file) => (file as File).name)).toEqual(['a.txt', 'b.txt']);
    expect(form.get('commentId')).toBe('9');
    req.flush([]);
  });

  it('omits commentId when it is not given', () => {
    api.upload(5, [new File(['a'], 'a.txt')]).subscribe();
    const req = http.expectOne('/api/tickets/5/attachments');
    expect((req.request.body as FormData).has('commentId')).toBe(false);
    req.flush([]);
  });
});
