import { fontOf, readFontCoverage, registerFont, type FontCoverage } from './fonts';
import { measureTexts, type MeasuredText } from './measure';
import type { DocumentData, DocumentFont, DocumentText } from './types';

/** Loads each font once a text needs it, and measures texts with them. */
export class FontLibrary {
  private readonly files = new Map<DocumentFont, Promise<Uint8Array<ArrayBuffer>>>();
  private readonly coverages = new Map<DocumentFont, FontCoverage>();
  private readonly measured = new WeakMap<DocumentText, MeasuredText>();

  constructor(private readonly loadFile: (font: DocumentFont) => Promise<Uint8Array>) {}

  /** The font's file. By then, the browser can draw the font. */
  load(font: DocumentFont): Promise<Uint8Array<ArrayBuffer>> {
    let file = this.files.get(font);
    if (!file) {
      file = this.register(font);
      this.files.set(font, file);
      file.catch(() => this.files.delete(font));
    }
    return file;
  }

  async loadFor(texts: readonly DocumentText[]): Promise<void> {
    await Promise.all([...new Set(texts.map(fontOf))].map(font => this.load(font)));
  }

  /** Needs the fonts of the texts, see `loadFor`. A text that was measured before isn't measured again. */
  measure(texts: readonly DocumentText[]): MeasuredText[] {
    const unknown = texts.filter(text => !this.measured.has(text));
    if (unknown.length) {
      const results = measureTexts(unknown, font => this.coverages.get(font)!);
      unknown.forEach((text, index) => this.measured.set(text, results[index]));
    }
    return texts.map(text => this.measured.get(text)!);
  }

  /** Loads the fonts of a document and measures all of its texts. */
  async measureAll(data: DocumentData): Promise<Map<DocumentText, MeasuredText>> {
    const texts = Object.values(data.pages)
      .flatMap(page => Object.values(page.elements))
      .filter((element): element is DocumentText => element.kind === 'text');
    await this.loadFor(texts);
    const results = this.measure(texts);
    return new Map(texts.map((text, index) => [text, results[index]]));
  }

  private async register(font: DocumentFont): Promise<Uint8Array<ArrayBuffer>> {
    const file = (await this.loadFile(font)) as Uint8Array<ArrayBuffer>;
    this.coverages.set(font, readFontCoverage(file));
    await registerFont(font, file);
    return file;
  }
}
