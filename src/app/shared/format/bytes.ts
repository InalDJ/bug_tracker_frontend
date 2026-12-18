const KIB = 1024;
const MIB = 1024 * 1024;
const megabytes = new Intl.NumberFormat('ru', { maximumFractionDigits: 1 });

export function formatBytes(n: number): string {
  if (n < KIB) {
    return `${n} Б`;
  }
  if (n < MIB) {
    return `${Math.round(n / KIB)} КБ`;
  }
  return `${megabytes.format(n / MIB)} МБ`;
}
