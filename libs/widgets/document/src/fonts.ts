import {
  TEXT_DEFAULTS,
  type DocumentData,
  type DocumentFont,
  type DocumentText,
  type FontFamily,
  type TextStyle,
} from './types';

/** The included fonts, relative to the package. They are loaded when a document first uses them. */
export const FONT_FILES: { readonly [font in DocumentFont]: string } = {
  'sans-regular': './fonts/Inter-Regular.ttf',
  'sans-bold': './fonts/Inter-Bold.ttf',
  'sans-italic': './fonts/Inter-Italic.ttf',
  'sans-bold-italic': './fonts/Inter-BoldItalic.ttf',
  'serif-regular': './fonts/NotoSerif-Regular.ttf',
  'serif-bold': './fonts/NotoSerif-Bold.ttf',
  'serif-italic': './fonts/NotoSerif-Italic.ttf',
  'serif-bold-italic': './fonts/NotoSerif-BoldItalic.ttf',
  'mono-regular': './fonts/JetBrainsMono-Regular.ttf',
  'mono-bold': './fonts/JetBrainsMono-Bold.ttf',
  'mono-italic': './fonts/JetBrainsMono-Italic.ttf',
  'mono-bold-italic': './fonts/JetBrainsMono-BoldItalic.ttf',
};

/** The CSS name of a font family. Differs from the real names, so that an installed version is never used instead. */
export const CSS_FONT_FAMILIES: { readonly [family in FontFamily]: string } = {
  sans: 'Upmade Document Sans',
  serif: 'Upmade Document Serif',
  mono: 'Upmade Document Mono',
};

/** The font file that a text needs. */
export function fontOf(style: TextStyle): DocumentFont {
  const variant = style.bold ? (style.italic ? 'bold-italic' : 'bold') : style.italic ? 'italic' : 'regular';
  return `${style.fontFamily ?? TEXT_DEFAULTS.fontFamily}-${variant}`;
}

/** All fonts that a document uses. */
export function usedFonts(data: DocumentData): DocumentFont[] {
  const texts = Object.values(data.pages)
    .flatMap(page => Object.values(page.elements))
    .filter((element): element is DocumentText => element.kind === 'text');
  return [...new Set(texts.map(fontOf))];
}

/** Makes a font available to the page. Measuring and drawing need it registered first. */
export async function registerFont(font: DocumentFont, file: Uint8Array<ArrayBuffer>): Promise<void> {
  const [family, ...variant] = font.split('-') as [FontFamily, ...string[]];
  const face = new FontFace(CSS_FONT_FAMILIES[family], file, {
    weight: variant.includes('bold') ? '700' : '400',
    style: variant.includes('italic') ? 'italic' : 'normal',
  });
  document.fonts.add(await face.load());
}

/** Whether a font has a character, by code point. */
export type FontCoverage = (codePoint: number) => boolean;

/** Reads the characters of a font from its `cmap` table (format 4, which all included fonts have). */
export function readFontCoverage(file: Uint8Array): FontCoverage {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const subtable = findCharacterMap(view);
  const segments = view.getUint16(subtable + 6) / 2;
  const ends = subtable + 14;
  const starts = ends + segments * 2 + 2;
  const deltas = starts + segments * 2;
  const offsets = deltas + segments * 2;
  const characters = new Set<number>();
  for (let segment = 0; segment < segments; segment++) {
    const start = view.getUint16(starts + segment * 2);
    const end = view.getUint16(ends + segment * 2);
    const delta = view.getUint16(deltas + segment * 2);
    const offsetPosition = offsets + segment * 2;
    const offset = view.getUint16(offsetPosition);
    for (let code = start; code <= end && code !== 0xffff; code++) {
      const glyph = offset ? view.getUint16(offsetPosition + offset + (code - start) * 2) : code;
      if (offset ? glyph !== 0 : ((glyph + delta) & 0xffff) !== 0) {
        characters.add(code);
      }
    }
  }
  return codePoint => characters.has(codePoint);
}

function findCharacterMap(view: DataView): number {
  const tables = view.getUint16(4);
  for (let table = 0; table < tables; table++) {
    const record = 12 + table * 16;
    if (view.getUint32(record) !== 0x636d6170 /* cmap */) {
      continue;
    }
    const cmap = view.getUint32(record + 8);
    for (let index = 0; index < view.getUint16(cmap + 2); index++) {
      const subtable = cmap + view.getUint32(cmap + 4 + index * 8 + 4);
      if (view.getUint16(subtable) === 4) {
        return subtable;
      }
    }
  }
  throw new Error('The font has no character map in format 4.');
}

/** Control characters, soft hyphens and the like, which browsers don't draw. */
const INVISIBLE = /[\p{Cc}\p{Cf}]/gu;

/**
 * The text as the font can draw it, or null if it lacks a character. Accents become part of their letter if the font
 * has that letter, and are drawn separately otherwise, as in browsers.
 */
export function toFontText(text: string, supports: FontCoverage): string | null {
  let result = '';
  for (const character of text.replace(INVISIBLE, '').normalize('NFC')) {
    const drawable = [character, character.normalize('NFD')].find(variant =>
      Array.from(variant).every(part => supports(part.codePointAt(0)!)),
    );
    if (drawable === undefined) {
      return null;
    }
    result += drawable;
  }
  return result;
}
