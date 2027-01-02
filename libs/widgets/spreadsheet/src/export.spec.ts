import { inflateRawSync } from 'node:zlib';
import { exportCsv, prepareXlsx } from './export';
import { toFileFormat, writeXlsx } from './resources/xlsx';
import { SheetResults } from './results';
import { formatRange, setBorders } from './sheet';
import { applyPatch, createEngine, createSheet } from './test-utils';
import type { SpreadsheetData } from './types';

const results = new SheetResults(createEngine);

describe('exportCsv', () => {
  const sheet = applyPatch(
    createSheet({ A1: 'Name; "x"', B1: '=1/4', C1: '2026-03-01', A2: 'two\nlines', C2: '=1/0' }),
    { formats: { number: { '1:2': 'percent:0' } } },
  );
  const read = async (locale: string) => Buffer.from(await (await exportCsv(sheet, results, locale)).arrayBuffer()).toString('utf8');

  it('writes results in the notation of the language', async () => {
    expect(await read('en')).toBe('\ufeff"Name; ""x""",0.25,2026-03-01\r\n"two\nlines",,#DIV/0!\r\n');
    expect(await read('de-AT')).toBe('\ufeff"Name; ""x""";0,25;2026-03-01\r\n"two\nlines";;#DIV/0!\r\n');
  });

  it('includes what a formula fills', async () => {
    expect(await (await exportCsv(createSheet({ A1: '=SEQUENCE(2,2)' }), results, 'en')).text()).toContain('1,2\r\n3,4');
  });

  it('writes an empty sheet', async () => {
    expect((await exportCsv(createSheet(), results, 'en')).size).toBeLessThan(6);
  });
});

/** The files of a ZIP archive. */
function unzip(archive: Buffer): { [name: string]: string } {
  const files: { [name: string]: string } = {};
  const count = archive.readUInt16LE(archive.length - 12);
  for (let i = 0, entry = archive.readUInt32LE(archive.length - 6); i < count; i++) {
    const [size, nameLength, extraLength, commentLength, start] = [archive.readUInt32LE(entry + 20), ...[28, 30, 32].map(at => archive.readUInt16LE(entry + at)), archive.readUInt32LE(entry + 42)];
    const name = archive.toString('utf8', entry + 46, entry + 46 + nameLength);
    const from = start + 30 + archive.readUInt16LE(start + 26) + archive.readUInt16LE(start + 28);
    const content = archive.subarray(from, from + size);
    files[name] = (archive.readUInt16LE(entry + 10) === 8 ? inflateRawSync(content) : content).toString('utf8');
    entry += 46 + nameLength + extraLength + commentLength;
  }
  return files;
}

describe('writeXlsx', () => {
  async function write(data: SpreadsheetData, locale = 'en') {
    const blob = await writeXlsx(await prepareXlsx(data, results, locale));
    const files = unzip(Buffer.from(await blob.arrayBuffer()));
    const sheet = files['xl/worksheets/sheet1.xml'];
    const texts = [...(files['xl/sharedStrings.xml'] ?? '').matchAll(/<si>.*?<t[^>]*>([^<]*)<\/t>.*?<\/si>/gs)].map(([, text]) => text);
    const cells = Object.fromEntries(
      [...sheet.matchAll(/<c r="([A-Z]+\d+)"([^>]*?)(?:\/>|>(.*?)<\/c>)/gs)].map(([, name, attributes, content = '']) => {
        const value = /<v>([^<]*)<\/v>/.exec(content)?.[1];
        return [name, { formula: /<f>([^<]*)<\/f>/.exec(content)?.[1], value: attributes.includes('t="s"') ? texts[Number(value)] : value }];
      }),
    );
    return { sheet, cells, styles: files['xl/styles.xml'] };
  }

  it('writes values and formulas with their results', async () => {
    const { cells } = await write(createSheet({ A1: 'Wood', B1: 2.5, C1: '=B1*2', D1: '=A1&"!"', E1: true, F1: '=B1>1', A2: "'0049" }));
    expect(cells).toMatchObject({
      A1: { value: 'Wood' },
      B1: { value: '2.5' },
      C1: { formula: 'B1*2', value: '5' },
      D1: { value: 'Wood!' },
      E1: { value: '1' },
      F1: { formula: 'B1&gt;1', value: '1' },
      A2: { value: '0049' },
    });
  });

  it('marks later functions, and writes the results of formulas that Excel would read differently', async () => {
    const { cells } = await write(createSheet({ A1: '=IFS(TRUE,1)', A2: '=XOR(TRUE,FALSE)&"IFS("', A3: '=LET(x,2,x*2)', C1: '=SEQUENCE(2)' }));
    expect(cells.A1).toEqual({ formula: '_xlfn.IFS(TRUE,1)', value: '1' });
    expect(cells.A2.formula).toContain('_xlfn.XOR(TRUE,FALSE)&amp;');
    expect(cells.A2.formula).not.toContain('_xlfn.IFS');
    expect(cells.A3).toEqual({ value: '4' });
    expect([cells.C1, cells.C2]).toEqual([{ value: '1' }, { value: '2' }]);
  });

  it('writes formats, sizes and frozen lines', async () => {
    let data = createSheet({ A1: 'Total', B1: 3, B2: '2026-03-01' });
    data = applyPatch(data, formatRange(data, { top: 0, left: 0, bottom: 0, right: 1 }, { bold: true, fill: '#fef08a', color: '#dc2626', number: 'currency:EUR' }));
    data = applyPatch(data, setBorders(data, { top: 0, left: 0, bottom: 0, right: 1 }, 'bottom'));
    data = applyPatch(data, { widths: { 1: 180 }, heights: { 1: 40 }, frozen: { row: true } });
    const { sheet, styles } = await write(data, 'de');
    expect(sheet).toMatch(/<col [^>]*width="25"/);
    expect(sheet).toMatch(/<row r="1"[^>]*ht="30"/);
    expect(sheet).toMatch(/<pane [^>]*ySplit="1"/);
    expect(styles).toContain('#,##0.00 [$€]');
    expect(styles).toContain('dd.mm.yyyy');
    for (const part of ['<b/>', 'FEF08A', 'DC2626', '<bottom style="thin"']) expect(styles.toUpperCase()).toContain(part.toUpperCase());
  });

  it('writes an empty sheet', async () => {
    expect((await write(createSheet())).cells).toEqual({});
  });
});

describe('toFileFormat', () => {
  it.each([
    ['number:1', 'en', '#,##0.0'],
    ['percent', 'de', '0%'],
    ['currency:USD', 'en', '[$$]#,##0.00'],
    ['currency:JPY', 'en', '[$¥]#,##0'],
    ['date', 'en', 'mm/dd/yyyy'],
    ['datetime', 'fr', 'dd/mm/yyyy hh:mm'],
    ['time', 'en', 'hh:mm AM/PM'],
  ])('turns %s into the pattern for %s', (number, locale, pattern) => {
    expect(toFileFormat(number, locale)).toBe(pattern);
  });
});
