export function fileNameFromDisposition(header: string | null, fallback: string): string {
  if (!header) return fallback;
  const star = /filename\*\s*=\s*utf-8''([^;]+)/i.exec(header);
  if (star?.[1]) {
    try {
      return safe(decodeURIComponent(star[1].trim().replace(/^"|"$/g, ''))) || fallback;
    } catch {
      /* use plain */
    }
  }
  const plain = /filename\s*=\s*(?:"([^"]+)"|([^;]+))/i.exec(header);
  return safe((plain?.[1] ?? plain?.[2] ?? '').trim()) || fallback;
}

const safe = (name: string) => name.replace(/[\\/]/g, '_');

export function readBlobText(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error('Blob read failed', { cause: reader.error }));
    reader.readAsText(blob);
  });
}

export function saveBlob(blob: Blob, fileName: string, doc: Document): void {
  const url = URL.createObjectURL(blob);
  const a = doc.createElement('a');
  a.href = url;
  a.download = fileName;
  a.hidden = true;
  doc.body.appendChild(a);
  a.click();
  a.remove();
  // Firefox can cancel the download if the URL is revoked synchronously.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
