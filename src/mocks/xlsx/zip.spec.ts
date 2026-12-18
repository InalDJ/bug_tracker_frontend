import { crc32, zipStore } from './zip';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

describe('zip', () => {
  it('computes CRC-32', () => {
    expect(crc32(encoder.encode('123456789'))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array(0))).toBe(0);
  });

  it('packs stored entries with a consistent central directory', () => {
    const entries = [
      { name: 'a.txt', data: encoder.encode('first') },
      { name: 'dir/б.txt', data: encoder.encode('второй') },
    ];

    const zip = zipStore(entries);
    const view = new DataView(zip.buffer);
    const end = zip.length - 22;

    expect(Array.from(zip.slice(0, 4))).toEqual([0x50, 0x4b, 0x03, 0x04]);
    expect(view.getUint32(end, true)).toBe(0x06054b50);
    expect(view.getUint16(end + 10, true)).toBe(2);
    const cdSize = view.getUint32(end + 12, true);
    let record = view.getUint32(end + 16, true);
    expect(record + cdSize).toBe(end);

    for (const entry of entries) {
      expect(view.getUint32(record, true)).toBe(0x02014b50);
      const nameLength = view.getUint16(record + 28, true);
      const local = view.getUint32(record + 42, true);
      expect(view.getUint32(local, true)).toBe(0x04034b50);
      const dataStart = local + 30 + view.getUint16(local + 26, true);
      expect(decoder.decode(zip.slice(local + 30, dataStart))).toBe(entry.name);
      expect(Array.from(zip.slice(dataStart, dataStart + entry.data.length))).toEqual(Array.from(entry.data));
      record += 46 + nameLength;
    }
  });
});
