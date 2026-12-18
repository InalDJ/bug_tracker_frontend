import { afterEach, describe, expect, it, vi } from 'vitest';

import { fileNameFromDisposition, readBlobText, saveBlob } from './download';

describe('fileNameFromDisposition', () => {
  it('prefers filename*', () => {
    expect(fileNameFromDisposition(`attachment; filename="a.xlsx"; filename*=UTF-8''b.xlsx`, 'f')).toBe(
      'b.xlsx',
    );
  });

  it('reads quoted and unquoted plain names', () => {
    expect(fileNameFromDisposition('attachment; filename="a b.xlsx"', 'f')).toBe('a b.xlsx');
    expect(fileNameFromDisposition('attachment; filename=a.xlsx; size=1', 'f')).toBe('a.xlsx');
  });

  it('decodes percent-encoded Cyrillic', () => {
    const header = `attachment; filename*=UTF-8''${encodeURIComponent('отчет.xlsx')}`;
    expect(fileNameFromDisposition(header, 'f')).toBe('отчет.xlsx');
  });

  it('replaces path separators', () => {
    expect(fileNameFromDisposition('attachment; filename="../a\\b.xlsx"', 'f')).toBe('.._a_b.xlsx');
  });

  it('falls back on missing or unusable headers', () => {
    expect(fileNameFromDisposition(null, 'f.xlsx')).toBe('f.xlsx');
    expect(fileNameFromDisposition('attachment', 'f.xlsx')).toBe('f.xlsx');
    expect(fileNameFromDisposition(`attachment; filename*=UTF-8''%E0%A4%A`, 'f.xlsx')).toBe('f.xlsx');
  });
});

describe('readBlobText', () => {
  it('resolves the text of the blob', async () => {
    await expect(readBlobText(new Blob(['отчет']))).resolves.toBe('отчет');
  });
});

describe('saveBlob', () => {
  const original = { create: URL.createObjectURL, revoke: URL.revokeObjectURL };

  afterEach(() => {
    Object.assign(URL, { createObjectURL: original.create, revokeObjectURL: original.revoke });
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('clicks a temporary link and revokes the URL later', () => {
    vi.useFakeTimers();
    const create = vi.fn(() => 'blob:report');
    const revoke = vi.fn();
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke });
    let clicked: { download: string; href: string; attached: boolean } | undefined;
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicked = {
        download: this.download,
        href: this.getAttribute('href') ?? '',
        attached: this.isConnected,
      };
    });
    const blob = new Blob(['x']);

    saveBlob(blob, 'report.xlsx', document);

    expect(create).toHaveBeenCalledWith(blob);
    expect(clicked).toEqual({ download: 'report.xlsx', href: 'blob:report', attached: true });
    expect(document.querySelector('a[download]')).toBeNull();
    vi.advanceTimersByTime(999);
    expect(revoke).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(revoke).toHaveBeenCalledWith('blob:report');
  });
});
