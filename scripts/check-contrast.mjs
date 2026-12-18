import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../src/styles/_tokens.scss', import.meta.url), 'utf8');
const readMap = (name) => {
  const m = src.match(new RegExp(`\\$${name}:\\s*\\(([\\s\\S]*?)\\);`));
  if (!m) throw new Error(`map $${name} not found`);
  return Object.fromEntries(
    [...m[1].matchAll(/'([a-z0-9-]+)':\s*(#[0-9a-fA-F]{6})/g)].map((x) => [x[1], x[2]]),
  );
};
const lin = (c) => {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
const lum = (h) => {
  const n = parseInt(h.slice(1), 16);
  return 0.2126 * lin(n >> 16) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
};
const ratio = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
const T = 4.5,
  U = 3;
const PAIRS = [
  ['color-text', 'color-surface', T],
  ['color-text', 'color-bg', T],
  ['color-text', 'color-surface-2', T],
  ['color-text-muted', 'color-surface', T],
  ['color-text-muted', 'color-bg', T],
  ['color-text-muted', 'color-surface-2', T],
  ['color-text-muted', 'color-warning-bg', T],
  ['color-text-muted', 'color-danger-bg', T],
  ['color-primary', 'color-surface', T],
  ['color-primary', 'color-bg', T],
  ['color-primary', 'color-primary-bg', T],
  ['color-primary', 'color-warning-bg', T],
  ['color-primary', 'color-danger-bg', T],
  ['color-on-primary', 'color-primary', T],
  ['color-on-danger', 'color-danger', T],
  ['color-danger', 'color-surface', T],
  ['color-success', 'color-success-bg', T],
  ['color-warning', 'color-warning-bg', T],
  ['color-danger', 'color-danger-bg', T],
  ['color-info', 'color-info-bg', T],
  ['color-internal', 'color-internal-bg', T],
  ['color-text', 'color-primary-bg', T],
  ['color-text', 'color-success-bg', T],
  ['color-text', 'color-warning-bg', T],
  ['color-text', 'color-danger-bg', T],
  ['color-text', 'color-internal-bg', T],
  ['color-text', 'color-info-bg', T],
  ['color-primary', 'color-info-bg', T],
  ['color-focus', 'color-bg', U],
  ['color-focus', 'color-surface', U],
  ['color-focus', 'color-warning-bg', U],
  ['color-focus', 'color-danger-bg', U],
  ['color-border-strong', 'color-surface', U],
  ['color-border-strong', 'color-bg', U],
  ['color-border-strong', 'color-surface-2', U],
  ['color-warning', 'color-surface', U],
  ['color-danger', 'color-surface', U],
];
let failed = 0;
const rows = [];
for (const [theme, map] of [
  ['light', readMap('light')],
  ['dark', readMap('dark')],
]) {
  for (const [fg, bg, min] of PAIRS) {
    if (!map[fg] || !map[bg]) {
      console.error(`missing ${theme}: ${fg}/${bg}`);
      failed++;
      continue;
    }
    const r = ratio(map[fg], map[bg]);
    const ok = r >= min;
    if (!ok) failed++;
    rows.push(
      `| ${theme} | --${fg} ${map[fg]} | --${bg} ${map[bg]} | ${r.toFixed(2)} | ${min} | ${ok ? 'ok' : 'FAIL'} |`,
    );
  }
}
console.log('| Тема | Цвет | Фон | Контраст | Порог | Итог |\n|---|---|---|---|---|---|\n' + rows.join('\n'));
process.exit(failed ? 1 : 0);
