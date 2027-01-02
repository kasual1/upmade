export const FONT_SIZE = 13;

export interface TextStyle {
  bold?: boolean;
  italic?: boolean;
}

const MAX_CACHED = 20_000;
const widths = new Map<string, number>();
let fontFamily = 'sans-serif';
let context: CanvasRenderingContext2D | null | undefined;

/** Sets the font of the cells, as in CSS. */
export function setFontFamily(family: string): void {
  if (family === fontFamily) return;
  fontFamily = family;
  widths.clear();
}

export function getFontFamily(): string {
  return fontFamily;
}

/** The width of a text in a cell, in pixels. A canvas also measures in pages that were never visible. */
export function getTextWidth(text: string, { bold = false, italic = false }: TextStyle = {}): number {
  const font = `${italic ? 'italic ' : ''}${bold ? '600 ' : ''}${FONT_SIZE}px ${fontFamily}`;
  const key = font + text;
  let width = widths.get(key);
  if (width === undefined) {
    if (widths.size >= MAX_CACHED) widths.clear();
    width = measure(text, font);
    widths.set(key, width);
  }
  return width;
}

function measure(text: string, font: string): number {
  context ??= typeof OffscreenCanvas === 'undefined' ? null : (new OffscreenCanvas(1, 1).getContext('2d') as CanvasRenderingContext2D | null);
  // Without a canvas, as in unit tests, all characters count the same.
  if (!context) return text.length * FONT_SIZE * 0.55;
  context.font = font;
  return context.measureText(text).width;
}
