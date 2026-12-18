export interface TextSegment {
  text: string;
  href?: string;
}

export function splitLinks(text: string): TextSegment[] {
  const segments: TextSegment[] = [];
  let end = 0;
  for (const match of text.matchAll(/https?:\/\/[^\s<>"']+/g)) {
    const url = match[0].replace(/[.,;:!?)\]]+$/, '');
    if (match.index > end) {
      segments.push({ text: text.slice(end, match.index) });
    }
    segments.push({ text: url, href: url });
    end = match.index + url.length;
  }
  if (end < text.length) {
    segments.push({ text: text.slice(end) });
  }
  return segments;
}
