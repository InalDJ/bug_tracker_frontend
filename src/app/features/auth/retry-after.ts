/** Seconds from a `Retry-After` header (delta-seconds or HTTP-date); null when it cannot be read. */
export function retryAfterSeconds(value: string | null, nowMs: number): number | null {
  const text = value?.trim();
  if (!text) {
    return null;
  }
  if (/^-?\d+$/.test(text)) {
    return Math.max(0, Number(text));
  }
  const date = Date.parse(text);
  return Number.isNaN(date) ? null : Math.max(0, Math.ceil((date - nowMs) / 1000));
}
