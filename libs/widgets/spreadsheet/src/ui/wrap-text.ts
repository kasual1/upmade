import { getFontFamily, getTextWidth, type TextStyle } from '../text-width';

const MAX_CACHED = 5_000;
const cache = new Map<string, readonly string[]>();
let cachedFont = '';

/** Breaks a text into lines that fit into `width`. Computed here, because rows outside the view need their height too. */
export function wrapText(text: string, width: number, style: TextStyle): readonly string[] {
  if (cachedFont !== getFontFamily()) {
    cachedFont = getFontFamily();
    cache.clear();
  }
  const key = `${width}${style.bold ? 'b' : ''}${style.italic ? 'i' : ''}:${text}`;
  let lines = cache.get(key);
  if (!lines) {
    if (cache.size >= MAX_CACHED) cache.clear();
    lines = text.split('\n').flatMap(line => wrapLine(line, width, style));
    cache.set(key, lines);
  }
  return lines;
}

function wrapLine(text: string, width: number, style: TextStyle): string[] {
  if (getTextWidth(text, style) <= width) return [text];
  const lines: string[] = [];
  let line = '';
  // Lines break after spaces and hyphens.
  for (const word of text.match(/[^\s-]*(?:\s+|-+|$)/g) ?? []) {
    if (getTextWidth((line + word).trimEnd(), style) <= width) {
      line += word;
      continue;
    }
    if (line) lines.push(line.trimEnd());
    line = word;
    while (getTextWidth(line.trimEnd(), style) > width && line.length > 1) {
      const length = findFittingLength(line, width, style);
      lines.push(line.slice(0, length));
      line = line.slice(length);
    }
  }
  if (line.trimEnd() || lines.length === 0) lines.push(line.trimEnd());
  return lines;
}

/** How much of a word that is wider than the cell fits into one line. */
function findFittingLength(word: string, width: number, style: TextStyle): number {
  let low = 1;
  let high = word.length;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (getTextWidth(word.slice(0, middle), style) <= width) low = middle;
    else high = middle - 1;
  }
  return low;
}
