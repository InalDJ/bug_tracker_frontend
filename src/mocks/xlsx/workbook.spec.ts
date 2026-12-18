import { buildXlsx } from './workbook';

/** Читает центральный каталог; записи без сжатия, поэтому данные берутся как есть. */
function unzip(zip: Uint8Array<ArrayBuffer>): [string, string][] {
  const view = new DataView(zip.buffer);
  const decoder = new TextDecoder();
  const end = zip.length - 22;
  let record = view.getUint32(end + 16, true);
  return Array.from({ length: view.getUint16(end + 10, true) }, (): [string, string] => {
    const size = view.getUint32(record + 24, true);
    const nameLength = view.getUint16(record + 28, true);
    const local = view.getUint32(record + 42, true);
    const name = decoder.decode(zip.slice(record + 46, record + 46 + nameLength));
    const dataStart = local + 30 + view.getUint16(local + 26, true);
    record += 46 + nameLength;
    return [name, decoder.decode(zip.slice(dataStart, dataStart + size))];
  });
}

describe('buildXlsx', () => {
  const entries = unzip(
    buildXlsx([
      {
        name: 'Первый',
        header: ['Показатель', 'Значение'],
        rows: [
          ['<&', 12.5],
          ['Пусто', null],
        ],
      },
      { name: 'Второй', header: ['Дата'], rows: [] },
    ]),
  );
  const part = (name: string) => new Map(entries).get(name) ?? '';

  it('packs the parts in order', () => {
    expect(entries.map(([name]) => name)).toEqual([
      '[Content_Types].xml',
      '_rels/.rels',
      'xl/workbook.xml',
      'xl/_rels/workbook.xml.rels',
      'xl/styles.xml',
      'xl/worksheets/sheet1.xml',
      'xl/worksheets/sheet2.xml',
    ]);
  });

  it('writes header style, numbers, escaped text and skips null cells', () => {
    const sheet = part('xl/worksheets/sheet1.xml');

    expect(sheet).toContain('<c r="A1" t="inlineStr" s="1">');
    expect(sheet).toContain('<c r="B1" t="inlineStr" s="1">');
    expect(sheet).toContain('<c r="B2"><v>12.5</v></c>');
    expect(sheet).toContain('&lt;&amp;');
    expect(sheet).toContain('r="A3"');
    expect(sheet).not.toContain('r="B3"');
  });

  it('lists the sheet names in order', () => {
    const names = Array.from(part('xl/workbook.xml').matchAll(/<sheet name="([^"]+)"/g), (m) => m[1]);

    expect(names).toEqual(['Первый', 'Второй']);
  });
});
