const PLACEHOLDER = /\{\{\s*([^{}]*?)\s*\}\}/g;
export function placeholders(text: string): string[] {
  return [...new Set(Array.from(text.matchAll(PLACEHOLDER), (m) => m[1] ?? ''))];
}
export function unknownVariables(text: string, allowed: readonly string[]): string[] {
  return placeholders(text).filter((name) => !allowed.includes(name));
}
export function renderTemplate(text: string, values: Readonly<Record<string, string>>): string {
  return text.replace(PLACEHOLDER, (whole, name: string) => values[name] ?? whole);
}
