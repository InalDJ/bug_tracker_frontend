import { TestBed } from '@angular/core/testing';

import { PendingUploadsService } from './pending-uploads.service';

const file = (name: string) => new File(['x'], name);

describe('PendingUploadsService', () => {
  beforeEach(() => sessionStorage.removeItem('hd.pendingUploads'));

  it('keeps files per ticket and comment', () => {
    const service = TestBed.inject(PendingUploadsService);
    const first = file('a.txt');
    const second = file('b.txt');

    service.set(1, [first]);
    service.set(1, [second], 5);
    service.set(2, [first]);

    expect(service.forTicket(1)).toEqual([
      { commentId: null, files: [first], fileNames: ['a.txt'] },
      { commentId: 5, files: [second], fileNames: ['b.txt'] },
    ]);
  });

  it('clears only the given entry', () => {
    const service = TestBed.inject(PendingUploadsService);
    service.set(1, [file('a.txt')]);
    service.set(1, [file('b.txt')], 5);

    service.clear(1);

    expect(service.forTicket(1).map((entry) => entry.commentId)).toEqual([5]);
  });

  it('keeps only file names after a reload', () => {
    TestBed.inject(PendingUploadsService).set(1, [file('a.txt')]);

    const reloaded = new PendingUploadsService();

    expect(reloaded.forTicket(1)).toEqual([{ commentId: null, files: null, fileNames: ['a.txt'] }]);
  });
});
