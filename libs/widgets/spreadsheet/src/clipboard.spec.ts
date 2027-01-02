/** @jest-environment jsdom */
import { readClipId, readCsvFile, readFileFormat, readHtmlTable, readTextTable, writeTable } from './clipboard';
import { SheetResults } from './results';
import { formatRange } from './sheet';
import { applyPatch, createEngine, createSheet } from './test-utils';

describe('writeTable', () => {
  it('writes what people see, with exact numbers for spreadsheets', async () => {
    let data = createSheet({ A1: '<b>', B1: '=1/3', A2: 'two\nlines' });
    data = applyPatch(data, formatRange(data, { top: 0, left: 1, bottom: 0, right: 1 }, { number: 'percent:0', bold: true }));
    const results = await new SheetResults(createEngine).compute(data);
    const { text, html } = writeTable(data, results, { top: 0, left: 0, bottom: 1, right: 1 }, 'de', 'mark');
    expect(text).toBe('<b>\t33\u00a0%\n"two\nlines"\t');
    expect(readClipId(html)).toBe('mark');
    expect(readClipId('<table></table>')).toBeUndefined();

    const clip = readHtmlTable(html, 'de')!;
    expect(clip.cells).toEqual([['<b>', expect.closeTo(1 / 3, 10)], ['two\nlines', undefined]]);
    expect(clip.formats[0][1]).toMatchObject({ bold: true });
  });
});

describe('readHtmlTable', () => {
  it('reads formats and number formats of Excel', () => {
    const html = `<html xmlns:x="urn:schemas-microsoft-com:office:excel"><head><style><!--
      td { color: black; }
      .xl65 { mso-number-format: "0\\.00%"; }
      .xl66 { font-weight: 700; background: #FFFF00; border-bottom: .5pt solid windowtext; }
      .xl67 { mso-number-format: "Short Date"; }
      --></style></head><body><table>
      <tr><td class=xl66>Head</td><td class=xl65 align=right>12.50%</td></tr>
      <tr><td>A
        long &amp; text</td><td class=xl67>3/14/2026</td></tr>
      <tr><td></td><td>=1+1</td></tr></table></body></html>`;
    const { cells, formats } = readHtmlTable(html, 'en')!;
    expect(cells).toEqual([
      ['Head', 0.125],
      ['A long & text', 46095],
      [undefined, "'=1+1"],
    ]);
    expect(formats[0]).toEqual([expect.objectContaining({ bold: true }), { number: 'percent:2', align: 'right' }]);
    expect(formats[1]).toEqual([{}, { number: 'date' }]);
  });

  it('prefers the exact values of Google Sheets', () => {
    const html = `<google-sheets-html-origin><table><tr>
      <td data-sheets-value='{"1":2,"2":"007"}' style="font-weight:bold;color:#ff0000;">007</td>
      <td data-sheets-value='{"1":3,"3":1234.567}' data-sheets-numberformat='{"1":4,"2":"#,##0.00 [$€]"}'>1.234,57 €</td>
      <td data-sheets-value='{"1":4,"4":1}'>WAHR</td>
      <td data-sheets-value='broken'>2</td></tr></table></google-sheets-html-origin>`;
    const { cells, formats } = readHtmlTable(html, 'en')!;
    expect(cells).toEqual([['007', 1234.567, true, 2]]);
    expect(formats[0].slice(0, 2)).toEqual([{ bold: true, color: '#ff0000' }, { number: 'currency:EUR:2' }]);
  });

  it('leaves the cells behind merged ones empty', () => {
    const { cells } = readHtmlTable('<table><tr><th colspan="2">a</th><td rowspan="2">b</td></tr><tr><td>c</td><td>d</td></tr></table>', 'en')!;
    expect(cells).toEqual([
      ['a', undefined, 'b'],
      ['c', 'd', undefined],
    ]);
  });

  it('is only for tables', () => {
    expect(readHtmlTable('<p>text</p>', 'en')).toBeUndefined();
    expect(readHtmlTable('<table></table>', 'en')).toBeUndefined();
  });
});

describe('readTextTable', () => {
  it('reads cells, CSV and lines', () => {
    expect(readTextTable('a\t"b\n""c"""\n1\t2\n', 'en').rows).toEqual([['a', 'b\n"c"'], ['1', '2']]);
    expect(readTextTable('a,b\n1,2', 'en').rows).toEqual([['a', 'b'], ['1', '2']]);
    expect(readTextTable('Dear all, thanks\nsee you', 'en').rows).toEqual([['Dear all, thanks'], ['see you']]);
  });
});

describe('readCsvFile', () => {
  const bytes = (text: string, encoding: BufferEncoding) => new Uint8Array(Buffer.from(text, encoding));

  it('finds out the separator and the notation of the numbers', () => {
    expect(readCsvFile(bytes('Name;Preis\r\nTee;1,5', 'utf8'), 'en')).toEqual({ rows: [['Name', 'Preis'], ['Tee', '1,5']], locale: 'de' });
    expect(readCsvFile(bytes('a,b\n"x",1.5', 'utf8'), 'fr')).toEqual({ rows: [['a', 'b'], ['x', '1.5']], locale: 'en' });
    expect(readCsvFile(bytes('a;1,5', 'utf8'), 'fr')?.locale).toBe('fr');
  });

  it('reads the encodings of Excel', () => {
    expect(readCsvFile(bytes('Käse;1', 'latin1'), 'de')?.rows).toEqual([['Käse', '1']]);
    expect(readCsvFile(bytes('\ufeffKäse\t1', 'utf16le'), 'de')?.rows).toEqual([['Käse', '1']]);
  });

  it('refuses other files', () => {
    expect(readCsvFile(new Uint8Array([0x50, 0x4b, 3, 4, 0, 0]), 'en')).toBeUndefined();
    expect(readCsvFile(new Uint8Array(), 'en')).toBeUndefined();
  });
});

describe('readFileFormat', () => {
  it.each([
    ['General', undefined],
    ['0', 'number:0'],
    ['#,##0.00_)', 'number:2'],
    ['0.0%', 'percent:1'],
    ['#,##0.00\\ "€"', 'currency:EUR:2'],
    ['[$$-409]#,##0;[Red]-[$$-409]#,##0', 'currency:USD:0'],
    ['dd/mm/yyyy', 'date'],
    ['yyyy-mm-dd hh:mm', 'datetime'],
    ['h:mm AM/PM', 'time'],
    ['@', undefined],
  ])('reads %s', (pattern, format) => {
    expect(readFileFormat(pattern)).toBe(format);
  });
});
