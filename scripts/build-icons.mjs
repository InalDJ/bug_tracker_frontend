import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const names = JSON.parse(readFileSync(new URL('scripts/icons.json', root), 'utf8'));
const symbols = names.map((name) => {
  const file = new URL(`node_modules/@material-symbols/svg-400/outlined/${name}.svg`, root);
  const svg = readFileSync(file, 'utf8');
  const m = svg.match(/<svg[^>]*\sviewBox="([^"]+)"[^>]*>([\s\S]*)<\/svg>/);
  if (!m) throw new Error(`unexpected svg: ${name}`);
  return `<symbol id="${name}" viewBox="${m[1]}">${m[2]}</symbol>`;
});
mkdirSync(new URL('public/icons/', root), { recursive: true });
writeFileSync(
  new URL('public/icons/sprite.svg', root),
  `<svg xmlns="http://www.w3.org/2000/svg">${symbols.join('')}</svg>\n`,
);
