import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import {
  decodePDFRawStream,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFRawStream,
  PDFString,
  PrintScaling,
  type PDFPage,
} from '@cantoo/pdf-lib';
import * as fontkit from '@cantoo/fontkit';
import { FONT_FILES } from '../fonts';
import { PT_PER_MM } from '../layout';
import type { TextRun } from '../measure';
import type { DocumentElement, DocumentFont, DocumentText } from '../types';
import { createPdf, type PdfSource } from './index';

const readFont = (font: DocumentFont) => new Uint8Array(readFileSync(join(__dirname, '..', '..', FONT_FILES[font])));
const A5 = { width: 148, height: 210 };
const box = { order: 1, x: 10, y: 20, width: 60, height: 30 };
const text = (values: Partial<DocumentText> = {}): DocumentText => ({ ...box, kind: 'text', text: '', ...values });

/** A page with these elements, and texts with these lines. */
async function create(
  elements: readonly DocumentElement[],
  lines: ReadonlyMap<DocumentText, readonly TextRun[]> = new Map(),
  options: Partial<PdfSource> = {},
) {
  const page = {
    order: 1,
    ...A5,
    elements: Object.fromEntries(elements.map((element, index) => [`e${index}`, element])),
  };
  const { file, missingImages } = await createPdf({
    title: 'Test',
    data: { pages: { p1: page } },
    lines,
    loadFont: async font => readFont(font),
    loadImage: async () => null,
    ...options,
  });
  const pdf = await PDFDocument.load(await file.arrayBuffer(), { updateMetadata: false });
  return { pdf, missingImages, type: file.type };
}

const readStream = (stream: unknown) =>
  Buffer.from(decodePDFRawStream(stream as PDFRawStream).decode()).toString('latin1');
const readCommands = (page: PDFPage) => readStream(page.node.Contents()).split('\n');

function resources(page: PDFPage, kind: string): PDFDict[] {
  const entries = page.node.Resources()!.lookupMaybe(PDFName.of(kind), PDFDict);
  return (entries?.keys() ?? []).map(key => {
    const value = entries!.lookup(key);
    return value instanceof PDFRawStream ? value.dict : (value as PDFDict);
  });
}

/** What a viewer copies: the glyphs of the first font, translated by the table in the file. */
function readText(page: PDFPage): string {
  const table = new Map<string, string>();
  const unicode = readStream(resources(page, 'Font')[0].lookup(PDFName.of('ToUnicode')));
  for (const [, glyph, characters] of unicode.matchAll(/<([\dA-F]{4})> <([\dA-F]+)>/gi)) {
    table.set(glyph.toUpperCase(), Buffer.from(characters, 'hex').swap16().toString('utf16le'));
  }
  const lines = readCommands(page).filter(command => command.endsWith('TJ'));
  const glyphs = lines.join('').matchAll(/<([\dA-F]+)>/gi);
  return [...glyphs].flatMap(([, hex]) => hex.match(/.{4}/g)!.map(glyph => table.get(glyph.toUpperCase()))).join('');
}

/** How far a line of the page moves the pen, as a multiple of the font size. */
function readAdvance(page: PDFPage, font: fontkit.Font, line: string): number {
  const glyphs = Array.from(line, character => font.glyphForCodePoint(character.codePointAt(0)!)!.advanceWidth);
  const command = readCommands(page).find(candidate => candidate.endsWith('TJ'))!;
  const shifts = Array.from(command.replace(/<[^>]*>/g, ' ').matchAll(/-?\d+/g), ([shift]) => Number(shift));
  const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
  return sum(glyphs) / font.unitsPerEm - sum(shifts) / 1000;
}

const PNG = (() => {
  const chunk = (type: string, data: Buffer) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    return Buffer.concat([length, Buffer.from(type), data, Buffer.alloc(4)]);
  };
  const header = Buffer.from([0, 0, 0, 2, 0, 0, 0, 1, 8, 2, 0, 0, 0]);
  const pixels = deflateSync(Buffer.from([0, 255, 0, 0, 0, 0, 255]));
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const chunks = [chunk('IHDR', header), chunk('IDAT', pixels), chunk('IEND', Buffer.alloc(0))];
  return new Blob([Buffer.concat([signature, ...chunks])], { type: 'image/png' });
})();

describe('createPdf', () => {
  it('sets title, language and printing at actual size', async () => {
    const { pdf, type } = await create([], new Map(), { title: 'Prüfung – Тест', language: 'de' });
    expect(type).toBe('application/pdf');
    expect(pdf.getTitle()).toBe('Prüfung – Тест');
    expect((pdf.catalog.get(PDFName.of('Lang')) as PDFString).asString()).toBe('de');
    expect(pdf.catalog.getViewerPreferences()!.getPrintScaling()).toBe(PrintScaling.None);
  });

  it('creates pages in order, with their size and background', async () => {
    const { pdf } = await create([], new Map(), {
      data: {
        pages: {
          a: { order: 2, width: 297, height: 210, background: '#ff0000', elements: {} },
          b: { order: 1, width: 210, height: 297, elements: {} },
        },
      },
    });
    const sizes = pdf.getPages().map(page => page.getSize());
    expect(sizes[0].width).toBeCloseTo(595.28, 1);
    expect(sizes[0].height).toBeCloseTo(841.89, 1);
    expect(sizes[1].width).toBeCloseTo(841.89, 1);
    expect(readCommands(pdf.getPage(0)).join('')).toBe('');
    expect(readCommands(pdf.getPage(1))).toContain('1 0 0 rg');
  });

  describe('text', () => {
    it('can be copied out of the file again', async () => {
      const element = text({ text: 'Żółć Ünal, Ωμέγα Їжак' });
      const { pdf } = await create([element], new Map([[element, [{ text: element.text, x: 0, y: 5 }]]]));
      expect(readText(pdf.getPage(0))).toBe('Żółć Ünal, Ωμέγα Їжак');
    });

    it('puts each line on its measured baseline', async () => {
      const element = text({ fontSize: 14, color: '#0000ff' });
      const runs = [
        { text: 'One', x: 2, y: 5 },
        { text: 'Two', x: 3, y: 11 },
      ];
      const { pdf } = await create([element], new Map([[element, runs]]));
      const commands = readCommands(pdf.getPage(0));
      const numbers = (command: string) => command.split(' ').map(Number);
      const [moveIntoBox] = commands.filter(command => command.endsWith(' cm')).map(numbers);
      expect(moveIntoBox[4]).toBeCloseTo(10 * PT_PER_MM, 3);
      expect(moveIntoBox[5]).toBeCloseTo((210 - 20 - 30) * PT_PER_MM, 3);
      const lines = commands.filter(command => command.endsWith(' Tm')).map(numbers);
      expect(lines.map(line => line[4] / PT_PER_MM)).toEqual([expect.closeTo(2, 3), expect.closeTo(3, 3)]);
      expect(lines.map(line => 30 - line[5] / PT_PER_MM)).toEqual([expect.closeTo(5, 3), expect.closeTo(11, 3)]);
      expect(commands).toContain('0 0 1 rg');
      expect(commands.find(command => command.endsWith(' Tf'))).toMatch(/ 14 Tf$/);
    });

    it('moves letters closer together where the font says so', async () => {
      const element = text();
      const line = 'AVATAR To';
      const { pdf } = await create([element], new Map([[element, [{ text: line, x: 0, y: 5 }]]]));
      const font = fontkit.create(readFont('sans-regular')) as fontkit.Font;
      const kerned = font.layout(line, { kern: true }, 'latn');
      const expected = kerned.positions!.reduce((sum, position) => sum + position.xAdvance, 0) / font.unitsPerEm;
      const plain = kerned.glyphs.reduce((sum, glyph) => sum + glyph.advanceWidth, 0) / font.unitsPerEm;
      expect(plain - expected).toBeGreaterThan(0.1);
      expect(Math.abs(readAdvance(pdf.getPage(0), font, line) - expected)).toBeLessThan(0.01);
    });

    it('underlines what is written in each line', async () => {
      const element = text({ text: 'Anna\tBerg\nBen', fontSize: 10, underline: true });
      const runs = [
        { text: 'Anna', x: 5, y: 5 },
        { text: 'Berg', x: 30, y: 5 },
        { text: 'Ben', x: 5, y: 10 },
      ];
      const { pdf } = await create([element], new Map([[element, runs]]));
      const lines = readCommands(pdf.getPage(0))
        .filter(command => command.endsWith(' re'))
        .map(command => command.split(' ').slice(0, 4).map(Number));
      const font = fontkit.create(readFont('sans-regular')) as fontkit.Font;
      const measure = (line: string) => (font.layout(line).advanceWidth / font.unitsPerEm) * 10;
      const expected = runs.map(run => [run.x * PT_PER_MM, (30 - run.y) * PT_PER_MM - 1.6, measure(run.text), 0.6]);
      expect(lines).toEqual(expected.map(values => values.map(value => expect.closeTo(value, 1))));
    });

    it('draws no ligatures', async () => {
      const element = text({ fontFamily: 'serif' });
      const { pdf } = await create([element], new Map([[element, [{ text: 'office fi', x: 0, y: 5 }]]]));
      const glyphs = readCommands(pdf.getPage(0))
        .find(command => command.endsWith('TJ'))!
        .replace(/[^<\da-f>]/gi, '');
      expect([...glyphs.matchAll(/<([^>]*)>/g)].map(([, hex]) => hex).join('')).toHaveLength(9 * 4);
    });

    it('contains only the used characters of a font', async () => {
      const element = text();
      const { pdf } = await create([element], new Map([[element, [{ text: 'abc', x: 0, y: 5 }]]]));
      const size = (await pdf.save()).length;
      expect(size).toBeLessThan(10_000);
      expect(readFont('sans-regular').length).toBeGreaterThan(100_000);
    });

    it('has no font if there is nothing to write', async () => {
      const element = text({ fill: '#ffffff' });
      const { pdf } = await create([element]);
      expect(resources(pdf.getPage(0), 'Font')).toEqual([]);
    });
  });

  it('draws boxes with an outline inside and lines in both directions', async () => {
    const { pdf } = await create([
      { ...box, kind: 'rect', fill: '#00ff00', stroke: '#ff0000', strokeWidth: 2 },
      { ...box, order: 2, kind: 'line', height: -10 },
    ]);
    const commands = readCommands(pdf.getPage(0));
    const rects = commands.filter(command => command.endsWith(' re')).map(command => command.split(' ').map(Number));
    expect(rects[0][2] / PT_PER_MM).toBeCloseTo(60, 3);
    expect(rects[1][0] / PT_PER_MM).toBeCloseTo(1, 3);
    expect(rects[1][2] / PT_PER_MM).toBeCloseTo(58, 3);
    const [, x, y] = /^(\S+) (\S+) l$/.exec(commands.find(command => command.endsWith(' l'))!)!;
    expect([Number(x) / PT_PER_MM, Number(y)]).toEqual([expect.closeTo(60, 3), 0]);
    expect(commands.find(command => command.endsWith(' m'))).toMatch(/^0 -28\.34\d+ m$/);
  });

  it('turns an element clockwise around its centre', async () => {
    const { pdf } = await create([{ ...box, kind: 'rect', rotation: 90, fill: '#000000' }]);
    const matrix = readCommands(pdf.getPage(0)).find(command => command.endsWith(' cm'))!;
    const [a, b, c, d, e, f] = matrix.split(' ').map(Number);
    const onPage = (x: number, y: number) => {
      const [px, py] = [x * PT_PER_MM, y * PT_PER_MM];
      return [(a * px + c * py + e) / PT_PER_MM, 210 - (b * px + d * py + f) / PT_PER_MM];
    };
    expect(onPage(30, 15)).toEqual([expect.closeTo(40, 2), expect.closeTo(35, 2)]);
    // The upper left corner ends up at the upper right.
    expect(onPage(0, 30)).toEqual([expect.closeTo(55, 2), expect.closeTo(5, 2)]);
  });

  it('fades an element as a whole', async () => {
    const { pdf } = await create([{ ...box, kind: 'rect', fill: '#000000', stroke: '#ff0000', opacity: 0.25 }]);
    const page = pdf.getPage(0);
    const [state] = resources(page, 'ExtGState');
    expect(String(state.get(PDFName.of('ca')))).toBe('0.25');
    const [layer] = resources(page, 'XObject');
    expect(String((layer.lookup(PDFName.of('Group')) as PDFDict).get(PDFName.of('S')))).toBe('/Transparency');
  });

  it('leaves out invisible elements', async () => {
    const { pdf } = await create([{ ...box, kind: 'rect', fill: '#000000', opacity: 0 }]);
    expect(readCommands(pdf.getPage(0)).join('')).toBe('');
  });

  describe('images', () => {
    const image = (asset: string, values: object = {}): DocumentElement => ({
      ...box,
      kind: 'image',
      image: { $asset: asset },
      ...values,
    });

    it('keep their proportions', async () => {
      const { pdf } = await create([image('a')], new Map(), { loadImage: async () => PNG });
      const matrices = readCommands(pdf.getPage(0)).filter(command => command.endsWith(' cm'));
      const [width, , , height, x, y] = matrices[1].split(' ').map(part => Number(part) / PT_PER_MM);
      expect([width, height, x, y].map(value => Math.round(value * 100) / 100)).toEqual([60, 30, 0, 0]);
      const cover = await create([image('a', { height: 60, fit: 'cover' })], new Map(), { loadImage: async () => PNG });
      const covering = readCommands(cover.pdf.getPage(0)).filter(command => command.endsWith(' cm'))[1];
      expect(
        covering
          .split(' ')
          .slice(0, 5)
          .map(part => Math.round(Number(part) / PT_PER_MM)),
      ).toEqual([120, 0, 0, 60, -30]);
    });

    it('are stored once, however often they are used', async () => {
      const loadImage = jest.fn(async () => PNG);
      const { pdf } = await create([image('a'), image('a', { order: 2, x: 80 })], new Map(), { loadImage });
      expect(loadImage).toHaveBeenCalledTimes(1);
      expect(resources(pdf.getPage(0), 'XObject')).toHaveLength(1);
    });

    it('are reported if they are missing', async () => {
      const { pdf, missingImages } = await create([image('gone')]);
      expect(missingImages).toEqual(['gone']);
      expect(pdf.getPageCount()).toBe(1);
    });
  });

  it('stops when it is cancelled', async () => {
    await expect(create([], new Map(), { signal: AbortSignal.abort() })).rejects.toMatchObject({ name: 'AbortError' });
  });
});
