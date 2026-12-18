export const MAX_FILES = 5;
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const ALLOWED_EXTENSIONS: readonly string[] = [
  'png',
  'jpg',
  'jpeg',
  'gif',
  'webp',
  'pdf',
  'txt',
  'log',
  'csv',
  'zip',
  '7z',
  'docx',
  'xlsx',
  'dwg',
];
export const ACCEPT_ATTR = ALLOWED_EXTENSIONS.map((extension) => `.${extension}`).join(',');

function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot < 0 ? '' : name.slice(dot + 1).toLowerCase();
}

export function validateFiles(
  current: readonly File[],
  incoming: readonly File[],
): { accepted: File[]; errors: string[] } {
  const accepted: File[] = [];
  const errors: string[] = [];
  let overflow = false;

  for (const file of incoming) {
    if ([...current, ...accepted].some((other) => other.name === file.name && other.size === file.size)) {
      continue;
    }
    if (file.size > MAX_FILE_BYTES) {
      errors.push(`${file.name}: Файл больше 10 МБ`);
    } else if (!ALLOWED_EXTENSIONS.includes(extensionOf(file.name))) {
      errors.push(`${file.name}: Тип файла не поддерживается`);
    } else if (current.length + accepted.length >= MAX_FILES) {
      overflow = true;
    } else {
      accepted.push(file);
    }
  }

  if (overflow) {
    errors.push(`Не более ${MAX_FILES} файлов`);
  }
  return { accepted, errors };
}
