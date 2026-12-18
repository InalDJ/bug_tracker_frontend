import { ACCEPT_ATTR, ALLOWED_EXTENSIONS, MAX_FILE_BYTES, validateFiles } from './file-rules';

function file(name: string, size = 1): File {
  const result = new File(['x'], name);
  Object.defineProperty(result, 'size', { value: size });
  return result;
}

describe('file rules', () => {
  it('builds the accept attribute from the allowed extensions', () => {
    expect(ALLOWED_EXTENSIONS).toHaveLength(14);
    expect(ACCEPT_ATTR.startsWith('.png,.jpg,')).toBe(true);
  });

  it('accepts allowed files regardless of extension case and size at the limit', () => {
    const incoming = [file('a.PNG'), file('b.dwg', MAX_FILE_BYTES)];
    expect(validateFiles([], incoming)).toEqual({ accepted: incoming, errors: [] });
  });

  it('rejects large files and unsupported types', () => {
    const result = validateFiles([], [file('big.zip', MAX_FILE_BYTES + 1), file('run.exe'), file('noext')]);
    expect(result.accepted).toEqual([]);
    expect(result.errors).toEqual([
      'big.zip: Файл больше 10 МБ',
      'run.exe: Тип файла не поддерживается',
      'noext: Тип файла не поддерживается',
    ]);
  });

  it('skips duplicates by name and size', () => {
    const result = validateFiles([file('a.txt', 3)], [file('a.txt', 3), file('a.txt', 4), file('a.txt', 4)]);
    expect(result.accepted.map((f) => f.size)).toEqual([4]);
    expect(result.errors).toEqual([]);
  });

  it('rejects files above the count limit with a single message', () => {
    const current = ['1', '2', '3', '4'].map((n) => file(`${n}.txt`));
    const result = validateFiles(current, [file('5.txt'), file('6.txt'), file('7.txt')]);
    expect(result.accepted.map((f) => f.name)).toEqual(['5.txt']);
    expect(result.errors).toEqual(['Не более 5 файлов']);
  });
});
