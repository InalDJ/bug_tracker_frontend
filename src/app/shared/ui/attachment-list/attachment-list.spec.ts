import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import type { AttachmentDto } from '@core/api/models';
import { NotifyService } from '@shared/notify/notify.service';
import { ConfirmService } from '@shared/ui/confirm-dialog/confirm.service';

import { AttachmentList } from './attachment-list';

function attachment(id: number, fileName: string, contentType: string): AttachmentDto {
  return {
    id,
    ticketId: 1,
    commentId: null,
    fileName,
    contentType,
    sizeBytes: 2048,
    internal: false,
    uploadedBy: { id: 7, fullName: 'Анна Смирнова', role: 'REQUESTER' },
    createdAt: '2026-06-09T10:00:00Z',
    canDelete: false,
  };
}

describe('AttachmentList', () => {
  const notify = { error: vi.fn(), success: vi.fn() };
  const confirm = { confirm: vi.fn(() => of(true)) };
  const original = { create: URL.createObjectURL, revoke: URL.revokeObjectURL };
  const create = vi.fn(() => 'blob:test');
  const revoke = vi.fn();
  let http: HttpTestingController;

  beforeEach(() => {
    vi.clearAllMocks();
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke });
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: NotifyService, useValue: notify },
        { provide: ConfirmService, useValue: confirm },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    Object.assign(URL, { createObjectURL: original.create, revokeObjectURL: original.revoke });
  });

  // `whenStable` ждал бы незавершенные запросы, поэтому только `detectChanges`.
  function setup(item: AttachmentDto) {
    const fixture = TestBed.createComponent(AttachmentList);
    fixture.componentRef.setInput('attachments', [item]);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const downloadButton = () =>
      host.querySelector<HTMLButtonElement>(`button[aria-label="Скачать ${item.fileName}"]`)!;
    return { fixture, host, downloadButton };
  }

  it('downloads through a temporary anchor named after the file', async () => {
    const names: string[] = [];
    const attached: boolean[] = [];
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      names.push(this.download);
      attached.push(this.isConnected);
    });
    const { downloadButton } = setup(attachment(3, 'report.txt', 'text/plain'));

    downloadButton().click();
    http.expectOne('/api/attachments/3/content').flush(new Blob(['x']));

    expect(names).toEqual(['report.txt']);
    expect(attached).toEqual([true]);
    expect(revoke).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(revoke).toHaveBeenCalledWith('blob:test'), { timeout: 2000 });
    click.mockRestore();
  });

  it('reports a failed download', () => {
    const { downloadButton } = setup(attachment(3, 'report.txt', 'text/plain'));

    downloadButton().click();
    http.expectOne('/api/attachments/3/content').error(new ProgressEvent('error'));

    expect(notify.error).toHaveBeenCalledWith('Не удалось скачать файл');
  });

  it('shows an image thumbnail and revokes its URL on destroy', () => {
    const { fixture, host } = setup(attachment(4, 'screen.png', 'image/png'));

    http.expectOne('/api/attachments/4/content?inline=true').flush(new Blob(['x']));
    fixture.detectChanges();

    expect(host.querySelector('img')?.getAttribute('alt')).toBe('Предпросмотр: screen.png');
    expect(revoke).not.toHaveBeenCalled();

    fixture.destroy();

    expect(revoke).toHaveBeenCalledWith('blob:test');
  });

  const REMOVE = 'button[aria-label="Удалить report.txt"]';
  const removable = () => ({ ...attachment(3, 'report.txt', 'text/plain'), canDelete: true });

  it('offers no deletion without the right', () => {
    const { host } = setup(attachment(3, 'report.txt', 'text/plain'));

    expect(host.querySelector(REMOVE)).toBeNull();
  });

  it('deletes after a confirmation and reports the id', () => {
    const { fixture, host } = setup(removable());
    const deleted = vi.fn();
    fixture.componentInstance.deleted.subscribe(deleted);

    host.querySelector<HTMLButtonElement>(REMOVE)!.click();
    const request = http.expectOne('/api/attachments/3');
    request.flush(null, { status: 204, statusText: 'No Content' });

    expect(request.request.method).toBe('DELETE');
    expect(notify.success).toHaveBeenCalledWith('Файл удален');
    expect(deleted).toHaveBeenCalledWith(3);
  });

  it('reports a rejected deletion and asks to reload the list', () => {
    const { fixture, host } = setup(removable());
    const deleted = vi.fn();
    fixture.componentInstance.deleted.subscribe(deleted);

    host.querySelector<HTMLButtonElement>(REMOVE)!.click();
    http.expectOne('/api/attachments/3').flush(null, { status: 422, statusText: 'Unprocessable Entity' });

    expect(notify.error).toHaveBeenCalled();
    expect(deleted).toHaveBeenCalledWith(3);
  });

  it('keeps the file when the confirmation is declined', () => {
    confirm.confirm.mockReturnValueOnce(of(false));
    const { host } = setup(removable());

    host.querySelector<HTMLButtonElement>(REMOVE)!.click();

    http.expectNone('/api/attachments/3');
  });
});
