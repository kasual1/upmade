import {
  CustomFontSubsetEmbedder,
  PDFHexString,
  PDFNumber,
  PDFOperatorNames as Ops,
  type PDFArray,
  type PDFContext,
  type PDFRef,
} from '@cantoo/pdf-lib';
import * as fontkit from '@cantoo/fontkit';
import { PT_PER_MM, type Rect } from '../layout';
import type { TextRun } from '../measure';
import { UNDERLINE } from '../text-style';
import type { DocumentFont, TextStyle } from '../types';
import type { Surface } from './surface';

/** The same choice as in `textBoxCss`. */
const FEATURES = { kern: true, liga: false, clig: false, calt: false };

interface EmbeddedFont {
  ref: PDFRef;
  embedder: CustomFontSubsetEmbedder;
}

/** The fonts of one PDF. Only the characters that were drawn go into the file. */
export class PdfFonts {
  private readonly fonts = new Map<DocumentFont, EmbeddedFont>();

  constructor(
    private readonly context: PDFContext,
    private readonly load: (font: DocumentFont) => Promise<Uint8Array>,
  ) {}

  async get(font: DocumentFont): Promise<EmbeddedFont> {
    let embedded = this.fonts.get(font);
    if (!embedded) {
      const embedder = await CustomFontSubsetEmbedder.for(fontkit, await this.load(font), undefined, FEATURES);
      embedded = { ref: this.context.nextRef(), embedder };
      this.fonts.set(font, embedded);
    }
    return embedded;
  }

  /** Writes the fonts. Call it once all text is drawn. */
  async finish(): Promise<void> {
    for (const { ref, embedder } of this.fonts.values()) {
      await embedder.embedIntoContext(this.context, ref);
    }
  }
}

/** Draws measured lines. The origin is the lower left corner of their box, which is `boxHeight` points high. */
export function drawRuns(
  surface: Surface,
  { ref, embedder }: EmbeddedFont,
  runs: readonly TextRun[],
  { fontSize, color, underline }: Required<Pick<TextStyle, 'fontSize' | 'color' | 'underline'>>,
  boxHeight: number,
): void {
  const lines: Rect[] = [];
  const thickness = UNDERLINE.thickness * fontSize;
  surface.push(Ops.BeginText);
  surface.setColor(Ops.NonStrokingColorRgb, color);
  surface.push(Ops.SetFontAndSize, surface.use('Font', ref), fontSize);
  for (const run of runs) {
    const x = run.x * PT_PER_MM;
    const y = boxHeight - run.y * PT_PER_MM;
    surface.push(Ops.SetTextMatrix, 1, 0, 0, 1, x, y);
    const width = drawGlyphs(surface, embedder, run.text, fontSize);
    lines.push({ x, y: y - UNDERLINE.distance * fontSize - thickness, width, height: thickness });
  }
  surface.push(Ops.EndText);
  if (underline) {
    for (const { x, y, width, height } of lines) {
      surface.push(Ops.AppendRectangle, x, y, width, height);
    }
    surface.push(Ops.FillNonZero);
  }
}

const SCRIPTS = [
  ['latn', /\p{Script=Latin}/u],
  ['grek', /\p{Script=Greek}/u],
  ['cyrl', /\p{Script=Cyrillic}/u],
] as const;

/** Browsers kern each script on its own. Spaces, digits and punctuation belong to the script before them. */
function splitByScript(text: string): { text: string; script: string }[] {
  const parts: { text: string; script: string | undefined }[] = [];
  for (const character of text) {
    const script = SCRIPTS.find(([, pattern]) => pattern.test(character))?.[0];
    const last = parts.at(-1);
    if (last && (!script || !last.script || script === last.script)) {
      last.text += character;
      last.script ??= script;
    } else {
      parts.push({ text: character, script });
    }
  }
  return parts.map(part => ({ text: part.text, script: part.script ?? 'latn' }));
}

/**
 * Writes the glyphs with the shifts that kerning and accents need. The library itself only writes the glyphs, which
 * makes lines up to 3 % wider than on screen. Returns the width.
 */
function drawGlyphs(surface: Surface, embedder: CustomFontSubsetEmbedder, text: string, fontSize: number): number {
  const font = embedder.font as unknown as fontkit.Font;
  const parts = splitByScript(text);
  const layouts = parts.map(part => font.layout(part.text, FEATURES, part.script));
  const glyphs = layouts.flatMap(layout => layout.glyphs);
  const positions = layouts.flatMap(layout => layout.positions!);
  const codes = parts.map(part => embedder.encodeText(part.text).asString()).join('');
  let shown: PDFArray = surface.context.obj([]);
  let pending = '';
  let shift = 0;
  let rise = 0;

  const endString = () => {
    if (pending) {
      shown.push(PDFHexString.of(pending));
      pending = '';
    }
  };
  const show = () => {
    endString();
    if (shown.size()) {
      surface.push(Ops.ShowTextAdjusted, shown);
      shown = surface.context.obj([]);
    }
  };

  glyphs.forEach((glyph, index) => {
    const { xAdvance, xOffset, yOffset } = positions[index];
    if (yOffset !== rise) {
      show();
      rise = yOffset;
      surface.push(Ops.SetTextRise, (rise / font.unitsPerEm) * fontSize);
    }
    const thousandths = Math.round(((shift + xOffset) * 1000) / font.unitsPerEm);
    if (thousandths) {
      endString();
      shown.push(PDFNumber.of(-thousandths));
    }
    pending += codes.slice(index * 4, index * 4 + 4);
    shift = xAdvance - xOffset - glyph.advanceWidth;
  });
  show();
  if (rise) {
    surface.push(Ops.SetTextRise, 0);
  }
  return (positions.reduce((width, { xAdvance }) => width + xAdvance, 0) / font.unitsPerEm) * fontSize;
}
