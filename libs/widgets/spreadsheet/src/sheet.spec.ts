import { MAX_CELLS, MAX_ROWS } from './limits';
import { getFormat } from './formats';
import { getLayout, layoutToken } from './layout';
import {
  clearRange,
  copyRange,
  deleteLines,
  fillRange,
  formatRange,
  getInputText,
  getUsedRange,
  insertLines,
  moveLines,
  moveRange,
  pasteClip,
  resizeLines,
  setBorders,
  setCells,
  setRange,
  sortRange,
} from './sheet';
import { parseRange } from './address';
import { applyPatch, createRandom, createSheet, show } from './test-utils';
import type { SpreadsheetData, SpreadsheetFormat, SpreadsheetPatch } from './types';

const range = (text: string) => parseRange(text, 10_000, 256);
const random = createRandom(1);
const change = (data: SpreadsheetData, ...steps: ((data: SpreadsheetData) => SpreadsheetPatch)[]) =>
  steps.reduce((current, step) => applyPatch(current, step(current)), data);
const formatAt = (data: SpreadsheetData, cell: string) => getFormat(data, getLayout(data), range(cell).top, range(cell).left);
const numberFormats = (data: SpreadsheetData, ...cells: string[]) => cells.map(cell => formatAt(data, cell).number);

describe('setCells', () => {
  it('stores values by row and column id, and formulas with ids', () => {
    const patch = setCells(createSheet(), { A2: 'Rent', B2: 950, C2: true, B3: '=B2*2' });
    expect(patch).toEqual({ cells: { '2:1': 'Rent', '2:2': 950, '2:3': true, '3:2': '={2:2}*2' } });
  });

  it('empties cells with null and with an empty text', () => {
    const sheet = createSheet({ A1: 1, A2: 2 });
    expect(setCells(sheet, { A1: null, A2: '', A3: null })).toEqual({ cells: { '1:1': null, '2:1': null } });
  });

  it('leaves out what is already so', () => {
    const sheet = createSheet({ A1: 1, A2: '=A1' });
    expect(setCells(sheet, { A1: 1, A2: '=A1' })).toEqual({});
  });

  it('reads texts as if someone had typed them', () => {
    const sheet = createSheet({ A1: '5%', A2: '950 €', A3: '2024-01-15', A4: "'5%", A5: '01234' });
    expect(show(sheet)).toEqual({ A1: 0.05, A2: 950, A3: 45306, A4: '5%', A5: '01234' });
    expect(numberFormats(sheet, 'A1', 'A2', 'A3', 'A4')).toEqual(['percent:0', 'currency:EUR', 'date', undefined]);
  });

  it('keeps a fitting number format and replaces another one', () => {
    const sheet = change(createSheet(), data => formatRange(data, range('A1:A3'), { number: 'percent:2' }));
    const typed = applyPatch(sheet, setCells(sheet, { A1: '7%', A2: '7', A3: '$7' }));
    expect(numberFormats(typed, 'A1', 'A2', 'A3')).toEqual(['percent:2', 'percent:2', 'currency:USD']);
  });

  it('gives a formula the format of what it computes with', () => {
    const sheet = createSheet({
      A1: '5 €', A2: '7 €', A3: 3, A4: '2024-01-15', A5: '2024-02-15', A6: '$5',
      B1: '=SUM(A1:A2)', B2: '=A1+A2*2', B3: '=A1/A2', B4: '=A5-A4', B5: '=A4+30', B6: '=TODAY()', B7: '=NOW()', B8: '=COUNT(A1:A2)', B9: '=A1+A6', B10: '=A3*2', B11: '=B1',
    });
    expect(numberFormats(sheet, 'B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'B7', 'B8', 'B9', 'B10', 'B11')).toEqual([
      'currency:EUR', 'currency:EUR', undefined, undefined, 'date', 'date', 'datetime', undefined, undefined, undefined, 'currency:EUR',
    ]);
  });

  it('refuses what it can not store', () => {
    const sheet = createSheet();
    expect(() => setCells(sheet, { 'A1:B2': 1 })).toThrow('"A1:B2" is a range. Name single cells');
    expect(() => setCells(sheet, { Total: 1 })).toThrow('"Total" is not a range');
    expect(() => setCells(sheet, { A10001: 1 })).toThrow('A10001 is outside the sheet, which ends at IV10000.');
    expect(() => setCells(sheet, { A1: NaN })).toThrow("A1 can't be set to NaN.");
    expect(() => setCells(sheet, { A1: 'x'.repeat(10_001) })).toThrow('A cell can hold at most 10000 characters');
  });
});

describe('setRange and clearRange', () => {
  it('writes a table and leaves out undefined', () => {
    const sheet = createSheet({ B2: 'old', C3: 'old' });
    const next = change(sheet, data => setRange(data, 1, 1, [['a', 1], [undefined, '=C2*2', null]]));
    expect(show(next)).toEqual({ B2: 'a', C2: 1, C3: '=C2*2' });
  });

  it('refuses a table that does not fit', () => {
    expect(() => setRange(createSheet(), 9_999, 0, [[1], [2]])).toThrow("2 rows and 1 columns don't fit at A10000. The sheet ends at IV10000.");
  });

  it('refuses more cells than a sheet can hold', () => {
    const rows = (count: number) => Array.from({ length: count }, () => new Array(250).fill(1));
    expect(() => setRange(createSheet(), 0, 0, rows(201))).toThrow('At most 50000 cells');
    const full = change(createSheet(), data => setRange(data, 0, 0, rows(200)));
    expect(Object.keys(full.cells)).toHaveLength(MAX_CELLS);
    expect(() => setCells(full, { A201: 1 })).toThrow('A sheet can hold at most 50000 filled cells, this would make 50001.');
    expect(() => setCells(full, { A200: 2 })).not.toThrow();
  });

  it('clears values but not formats', () => {
    const sheet = change(createSheet({ A1: '5%', A2: 2, B1: 3 }), data => clearRange(data, range('A:A')));
    expect(show(sheet)).toEqual({ B1: 3 });
    expect(numberFormats(sheet, 'A1')).toEqual(['percent:0']);
  });
});

describe('insertLines', () => {
  const sheet = createSheet({ A1: 'n', A2: 1, A3: 2, B1: '=SUM(A2:A3)', B2: '=A3' });

  it('inserts rows and adjusts formulas', () => {
    expect(show(change(sheet, data => insertLines(data, 'rows', 2, 2, random)))).toEqual({ A1: 'n', B1: '=SUM(A2:A5)', A2: 1, B2: '=A5', A5: 2 });
  });

  it('inserts columns', () => {
    expect(show(change(sheet, data => insertLines(data, 'cols', 0, 1, random)))).toEqual({ B1: 'n', C1: '=SUM(B2:B3)', B2: 1, C2: '=B3', B3: 2 });
  });

  it('inserts at the start and at the end', () => {
    const more = change(sheet, data => insertLines(data, 'rows', 0, 1, random), data => insertLines(data, 'rows', 10_001, 3, random));
    expect(getLayout(more).rows.length).toBe(10_004);
    expect(getLayout(more).rows.indexOf('1')).toBe(1);
    expect(getLayout(more).rows.indexOf('10000')).toBe(10_000);
  });

  it('writes nothing but the new rows', () => {
    const patch = insertLines(sheet, 'rows', 2, 2, random);
    expect(Object.keys(patch)).toEqual(['rows']);
    expect(Object.values(patch.rows!).every(order => typeof order === 'number' && order > 2 && order < 3)).toBe(true);
    expect(Object.keys(patch.rows!).every(id => /^x[a-z0-9]{9}$/.test(id))).toBe(true);
  });

  it('takes over formats that both neighbours share', () => {
    const formatted = change(
      sheet,
      data => formatRange(data, range('A1:B1'), { bold: true }),
      data => formatRange(data, range('A2:A3'), { number: 'currency:EUR', fill: '#ffeeaa' }),
      data => formatRange(data, range('B2'), { italic: true }),
      data => insertLines(data, 'rows', 1, 1, random),
      data => insertLines(data, 'rows', 3, 1, random),
    );
    expect(formatAt(formatted, 'A2')).toEqual({});
    expect(formatAt(formatted, 'A4')).toEqual({ number: 'currency:EUR', fill: '#ffeeaa' });
    expect(formatAt(formatted, 'B4')).toEqual({});
  });

  it('finds room between rows forever', () => {
    let data = createSheet({ A1: 'first', A2: 'last' });
    for (let i = 0; i < 300; i++) {
      // Always next to the same row, where the room halves each time.
      data = applyPatch(data, insertLines(data, 'rows', 1, 1, random));
      data = applyPatch(data, setCells(data, { A2: i }));
    }
    const rows = Object.values(show(data));
    expect(rows).toEqual(['first', ...Array.from({ length: 300 }, (_, i) => 299 - i), 'last']);
  });

  it('finds room inside a block of inserted rows', () => {
    let data = createSheet({ A1: 0, A2: 1 });
    for (let depth = 0; depth < 12; depth++) {
      const before = getLayout(data).rows.ids;
      data = applyPatch(data, insertLines(data, 'rows', 1 + depth * 2, 4, random));
      const after = getLayout(data).rows.ids;
      expect(after.filter(id => before.includes(id))).toEqual([...before]);
      expect(after.slice(1 + depth * 2, 5 + depth * 2).some(id => before.includes(id))).toBe(false);
    }
  });

  it('refuses too many rows and wrong positions', () => {
    expect(() => insertLines(sheet, 'rows', 0, MAX_ROWS)).toThrow('A sheet can have at most 20000 rows. It has 10000');
    expect(() => insertLines(sheet, 'rows', 0, 0)).toThrow('A sheet can have at most');
    expect(() => insertLines(sheet, 'cols', 257, 1)).toThrow("Can't insert columns at 258, the sheet has 256.");
  });
});

describe('deleteLines', () => {
  it('removes everything in the rows and keeps their order for ranges', () => {
    const sheet = change(
      createSheet({ A1: 1, A2: '2 €', A3: 3, A4: '=SUM(A1:A3)', A5: '=A2' }),
      data => resizeLines(data, 'rows', 1, 1, 50),
      data => formatRange(data, range('2:2'), { bold: true }),
    );
    const patch = deleteLines(sheet, 'rows', 1, 1);
    expect(patch).toEqual({ deletedRows: { 2: true }, cells: { '2:1': null }, heights: { 2: null }, formats: { number: { '2:1': null }, bold: { '2:': null } } });
    expect(show(applyPatch(sheet, patch))).toEqual({ A1: 1, A2: 3, A3: '=SUM(A1:A2)', A4: '=#REF!' });
  });

  it('keeps at least one', () => {
    expect(() => deleteLines(createSheet(), 'cols', 0, 256)).toThrow('At least one of the columns has to stay.');
    expect(() => deleteLines(createSheet(), 'cols', 250, 10)).toThrow('There are no 10 columns from 251 on, the sheet has 256.');
  });
});

describe('moveLines', () => {
  const sheet = createSheet({ A1: 'a', A2: 1, A3: 2, A4: 3, A5: '=SUM(A2:A4)', B5: '=A3' });
  const move = (from: number, count: number, to: number) => show(change(sheet, data => moveLines(data, 'rows', from, count, to, random)));

  it('moves rows with their cells, and references follow', () => {
    expect(move(2, 1, 0)).toEqual({ A1: 2, A2: 'a', A3: 1, A4: 3, A5: '=SUM(A3:A4)', B5: '=A1' });
  });

  it('keeps a range when rows move within it', () => {
    expect(move(3, 1, 1)).toEqual({ A1: 'a', A2: 3, A3: 1, A4: 2, A5: '=SUM(A2:A4)', B5: '=A4' });
    expect(move(1, 1, 4)).toEqual({ A1: 'a', A2: 2, A3: 3, A4: 1, A5: '=SUM(A2:A4)', B5: '=A2' });
  });

  it('shrinks a range when its end moves away, and grows it when a row moves in', () => {
    expect(move(3, 1, 5)).toEqual({ A1: 'a', A2: 1, A3: 2, A4: '=SUM(A2:A3)', B4: '=A3', A5: 3 });
    expect(move(0, 1, 2)).toEqual({ A1: 1, A2: 'a', A3: 2, A4: 3, A5: '=SUM(A1:A4)', B5: '=A3' });
  });

  it('moves a range as a whole', () => {
    expect(move(1, 3, 6)).toEqual({ A1: 'a', A2: '=SUM(A4:A6)', B2: '=A5', A4: 1, A5: 2, A6: 3 });
  });

  it('does nothing when the target is where the rows are', () => {
    expect(moveLines(sheet, 'rows', 2, 2, 3)).toEqual({});
    expect(moveLines(sheet, 'rows', 2, 2, 4)).toEqual({});
  });

  it('moves columns', () => {
    const columns = createSheet({ A1: 1, B1: 2, C1: '=SUM(A1:B1)', D1: '=SUM(A:B)' });
    expect(show(change(columns, data => moveLines(data, 'cols', 0, 1, 4, random)))).toEqual({ A1: 2, B1: '=SUM(A1:A1)', C1: '=SUM(A:A)', D1: 1 });
  });
});

describe('sortRange', () => {
  const values = (data: SpreadsheetData) => {
    const cells = show(data);
    return (row: number, col: number) => {
      const value = cells[String.fromCharCode(65 + col) + (row + 1)] ?? null;
      return typeof value === 'string' && value.startsWith('=') ? 0 : value;
    };
  };
  const sort = (data: SpreadsheetData, text: string, by: number, descending = false) => sortRange(data, range(text), by, descending, values(data), { random });

  it('moves whole rows, so that an edit at the same time stays with its row', () => {
    const sheet = createSheet({ A1: 'n', B1: 'x', A2: 'c', B2: 3, A3: 'a', B3: 1, A4: 'b', B4: 2, B5: '=SUM(B2:B4)', C2: '=B2*2', C3: '=B3*2', C4: '=B4*2', D1: '=B2' });
    const patch = sort(sheet, 'A2:C4', 1);
    expect(patch.rows).toEqual({ 2: 4, 3: 2, 4: 3 });
    expect(Object.keys(patch.cells!).sort()).toEqual(['1:4', '5:2']);
    expect(show(applyPatch(sheet, patch))).toEqual({
      A1: 'n', B1: 'x', D1: '=B2',
      A2: 'a', B2: 1, C2: '=B2*2',
      A3: 'b', B3: 2, C3: '=B3*2',
      A4: 'c', B4: 3, C4: '=B4*2',
      B5: '=SUM(B2:B4)',
    });
  });

  it('leaves cells beside the range where they are', () => {
    const sheet = createSheet({ A1: 3, B1: '=A1*2', A2: 1, B2: '=A2*2', A3: '2 €', B3: '=A3*$A$5', D1: 'x', D2: 'y', A4: '=SUM(A1:A3)' });
    const sorted = applyPatch(sheet, sort(sheet, 'A1:B3', 0));
    expect(show(sorted)).toEqual({ A1: 1, B1: '=A1*2', A2: 2, B2: '=A2*$A$5', A3: 3, B3: '=A3*2', D1: 'x', D2: 'y', A4: '=SUM(A1:A3)' });
    expect(numberFormats(sorted, 'A2', 'A3')).toEqual(['currency:EUR', undefined]);
    expect(sorted.rows).toBe(sheet.rows);
  });

  it('gives the same formulas either way', () => {
    const cells = { A1: 4, B1: '=A1/SUM(A$1:A$4)', C1: '=A1', A2: 3, B2: '=A2/SUM(A$1:A$4)', C2: '=C1+A2', A3: 1, B3: '=A3/SUM(A1:A4)', C3: '=C2+A3', A4: 2, B4: '=A4/$A$9', C4: '=C3+A4' };
    const alone = createSheet(cells);
    const beside = createSheet({ ...cells, F1: 'x' });
    const a = show(change(alone, data => sort(data, 'A1:C4', 0)));
    const b = show(change(beside, data => sort(data, 'A1:C4', 0)));
    delete b.F1;
    expect(a).toEqual(b);
  });

  it('puts numbers before texts, booleans and errors, and empty cells last in both directions', () => {
    const sheet = createSheet({ A1: 'b', A2: true, A3: 10, A5: 'Item 10', A6: 'Item 9', A7: 2, B4: 'empty' });
    expect(show(change(sheet, data => sort(data, 'A1:B7', 0)))).toEqual({ A1: 2, A2: 10, A3: 'b', A4: 'Item 9', A5: 'Item 10', A6: true, B7: 'empty' });
    expect(show(change(sheet, data => sort(data, 'A1:B7', 0, true)))).toEqual({ A1: true, A2: 'Item 10', A3: 'Item 9', A4: 'b', A5: 10, A6: 2, B7: 'empty' });
  });

  it('keeps the order of equal rows and writes nothing if all is sorted', () => {
    const sheet = createSheet({ A1: 1, B1: 'x', A2: 1, B2: 'y', A3: 0, B3: 'z' });
    expect(show(change(sheet, data => sort(data, 'A1:B3', 0)))).toEqual({ A1: 0, B1: 'z', A2: 1, B2: 'x', A3: 1, B3: 'y' });
    expect(sort(createSheet({ A1: 1, A2: 2 }), 'A:A', 0)).toEqual({});
  });

  it('sorts rows that share an order', () => {
    const tied = applyPatch(createSheet(), { rows: { xa: 2.5, xb: 2.5, xc: 2.5 }, cells: { 'xa:1': 3, 'xb:1': 2, 'xc:1': 1 } });
    expect(show(tied)).toEqual({ A3: 3, A4: 2, A5: 1 });
    expect(show(change(tied, data => sort(data, 'A3:A5', 0)))).toEqual({ A3: 1, A4: 2, A5: 3 });
  });

  it('refuses a column outside the range', () => {
    expect(() => sort(createSheet({ A1: 1 }), 'A1:B2', 2)).toThrow('The column to sort by has to be part of A1:B2.');
  });
});

describe('formatRange', () => {
  it('stores each property on its own and removes it with null', () => {
    const sheet = change(createSheet(), data => formatRange(data, range('A1:B1'), { bold: true, number: 'number:2' }));
    expect(sheet.formats.bold).toEqual({ '1:1': true, '1:2': true });
    expect(formatRange(sheet, range('A1'), { bold: null, number: 'number:2' })).toEqual({ formats: { bold: { '1:1': null } } });
  });

  it('stores whole columns and rows as one entry, which new rows take over', () => {
    const sheet = change(createSheet(), data => formatRange(data, range('B:B'), { number: 'date' }), data => insertLines(data, 'rows', 5, 1, random));
    expect(sheet.formats.number).toEqual({ ':2': 'date' });
    expect(numberFormats(sheet, 'B6', 'B9000', 'A6')).toEqual(['date', 'date', undefined]);
  });

  it('lets the last change win where rows and columns cross', () => {
    const fill = (text: string, value: string | null) => (data: SpreadsheetData) => formatRange(data, range(text), { fill: value });
    const fills = (data: SpreadsheetData) => ['A1', 'B1', 'A2', 'B2'].map(cell => formatAt(data, cell).fill);
    const columnFirst = change(createSheet(), fill('A:A', '#aaaaaa'), fill('1:1', '#bbbbbb'));
    expect(fills(columnFirst)).toEqual(['#bbbbbb', '#bbbbbb', '#aaaaaa', undefined]);
    const rowFirst = change(createSheet(), fill('1:1', '#bbbbbb'), fill('A:A', '#aaaaaa'));
    expect(fills(rowFirst)).toEqual(['#aaaaaa', '#bbbbbb', '#aaaaaa', undefined]);
    expect(fills(change(columnFirst, fill('1:1', null)))).toEqual([undefined, undefined, '#aaaaaa', undefined]);
    expect(fills(change(rowFirst, fill('A:A', null)))).toEqual([undefined, '#bbbbbb', undefined, undefined]);
    expect(fills(change(columnFirst, fill('A2', null)))).toEqual(['#bbbbbb', '#bbbbbb', undefined, undefined]);
    const cleared = change(columnFirst, fill('B2', '#cccccc'), fill('A:IV', null));
    expect(cleared.formats.fill).toEqual({});
  });

  it('agrees with a sheet that stores every cell', () => {
    const next = createRandom(7);
    const pick = (count: number) => Math.floor(next() * count);
    const ranges = ['A:A', 'B:C', '1:1', '2:3', 'A1', 'B2:C3', 'A2:B2', 'D4'];
    for (let run = 0; run < 60; run++) {
      let data = createSheet();
      const expected = Array.from({ length: 5 }, () => new Array<string | undefined>(5).fill(undefined));
      for (let step = 0; step < 8; step++) {
        const text = ranges[pick(ranges.length)];
        const value = [null, '#111111', '#222222'][pick(3)];
        data = applyPatch(data, formatRange(data, range(text), { color: value }));
        const { top, left, bottom, right } = range(text);
        expected.forEach((line, row) => line.forEach((_, col) => {
          if (row >= top && row <= bottom && col >= left && col <= right) line[col] = value ?? undefined;
        }));
      }
      const actual = expected.map((line, row) => line.map((_, col) => getFormat(data, getLayout(data), row, col).color));
      expect(actual).toEqual(expected);
    }
  });
});

describe('setBorders', () => {
  const borders = (data: SpreadsheetData) => Object.fromEntries(Object.entries(data.formats.border).filter(([, value]) => value));

  it('draws lines around every cell or around the range', () => {
    expect(borders(change(createSheet(), data => setBorders(data, range('B2:B3'), 'all')))).toEqual({ '2:2': 'trbl', '3:2': 'trbl' });
    const outline = change(createSheet(), data => formatRange(data, range('B2'), { border: 'b' }), data => setBorders(data, range('B2:C3'), 'outline'));
    expect(borders(outline)).toEqual({ '2:2': 'tbl', '2:3': 'tr', '3:2': 'bl', '3:3': 'rb' });
  });

  it('draws one line above or below the range', () => {
    expect(borders(change(createSheet(), data => setBorders(data, range('A1:B2'), 'bottom')))).toEqual({ '2:1': 'b', '2:2': 'b' });
    expect(borders(change(createSheet(), data => setBorders(data, range('A2:B3'), 'top')))).toEqual({ '2:1': 't', '2:2': 't' });
  });

  it('removes lines that belong to a neighbour too', () => {
    const sheet = change(createSheet(), data => setBorders(data, range('A1:C3'), 'all'), data => setBorders(data, range('B2'), 'none'));
    expect(borders(sheet)).toEqual({
      '1:1': 'trbl', '1:2': 'trl', '1:3': 'trbl',
      '2:1': 'tbl', '2:3': 'trb',
      '3:1': 'trbl', '3:2': 'rbl', '3:3': 'trbl',
    });
  });
});

describe('resizeLines', () => {
  it('stores sizes in pixels within limits and removes them with null', () => {
    const sheet = change(createSheet(), data => resizeLines(data, 'cols', 1, 2, 120.4), data => resizeLines(data, 'rows', 0, 1, 1));
    expect(sheet.widths).toEqual({ 2: 120, 3: 120 });
    expect(sheet.heights).toEqual({ 1: 8 });
    expect(resizeLines(sheet, 'cols', 1, 1, null)).toEqual({ widths: { 2: null } });
  });
});

describe('copyRange and pasteClip', () => {
  const sheet = createSheet({ A1: 1, B1: '=A1*$A$1', A2: '5 €', B2: '=A2+A1' });
  const paste = (from: string, to: string) => change(sheet, data => pasteClip(data, copyRange(data, range(from)), range(to)));

  it('moves relative references and copies formats', () => {
    const pasted = paste('A1:B2', 'D4');
    expect(show(pasted)).toMatchObject({ D4: 1, E4: '=D4*$A$1', D5: 5, E5: '=D5+D4' });
    expect(numberFormats(pasted, 'D5')).toEqual(['currency:EUR']);
  });

  it('repeats the copy in a target that is a multiple of it', () => {
    expect(show(paste('B1', 'C1:D2'))).toMatchObject({ C1: '=B1*$A$1', D1: '=C1*$A$1', C2: '=B2*$A$1', D2: '=C2*$A$1' });
    expect(Object.keys(show(paste('A1:A2', 'D1:D3')))).toEqual(['A1', 'B1', 'D1', 'A2', 'B2', 'D2']);
  });

  it('pastes empty cells too', () => {
    expect(show(paste('C1:C2', 'A1'))).toEqual({ B1: '=A1*$A$1', B2: '=A2+A1' });
  });

  it('copies whole columns as far as they are filled', () => {
    const clip = copyRange(sheet, range('A:B'));
    expect([clip.rows.length, clip.cols.length]).toEqual([2, 2]);
  });

  it('stays right when rows were inserted or deleted after copying', () => {
    const clip = copyRange(sheet, range('B2'));
    const inserted = change(sheet, data => insertLines(data, 'rows', 0, 1, random), data => pasteClip(data, clip, range('D3')));
    expect(show(inserted).D3).toBe('=C3+C2');
    const fixed = copyRange(createSheet({ A1: '=$C$9+C1' }), range('A1'));
    const gone = change(createSheet(), data => deleteLines(data, 'rows', 0, 1), data => pasteClip(data, fixed, range('A1')));
    expect(show(gone).A1).toBe('=$C$8+#REF!');
  });
});

describe('moveRange', () => {
  it('moves cells with their formats, and every reference follows', () => {
    const sheet = createSheet({ A1: '1 €', A2: 2, A3: '=SUM(A1:A2)', A4: '=SUM(A1:A3)', B1: '=A1+B2', B2: 9 });
    const moved = change(sheet, data => moveRange(data, range('A1:B1'), 4, 2), data => moveRange(data, range('A2'), 5, 2));
    expect(show(moved)).toEqual({ B2: 9, A3: '=SUM(A1:A2)', A4: '=SUM(A1:A3)', C5: 1, D5: '=C5+B2', C6: 2 });
    expect(numberFormats(moved, 'A1', 'C5')).toEqual([undefined, 'currency:EUR']);
  });

  it('takes ranges along that lie within the moved cells', () => {
    const sheet = createSheet({ A1: 1, A2: 2, B1: '=SUM(A1:A2)', B2: '=SUM(A:A)' });
    expect(show(change(sheet, data => moveRange(data, range('A1:A2'), 0, 3)))).toEqual({ B1: '=SUM(D1:D2)', D1: 1, B2: '=SUM(A:A)', D2: 2 });
    expect(show(change(sheet, data => moveRange(data, range('A:A'), 0, 3)))).toEqual({ B1: '=SUM(D1:D2)', D1: 1, B2: '=SUM(D:D)', D2: 2 });
  });

  it('works when source and target overlap', () => {
    const sheet = createSheet({ A1: 1, A2: '=A1', A3: 3 });
    expect(show(change(sheet, data => moveRange(data, range('A1:A2'), 1, 0)))).toEqual({ A2: 1, A3: '=A2' });
  });

  it('refuses to move a whole column down', () => {
    expect(() => moveRange(createSheet({ A1: 1 }), range('A:A'), 1, 1)).toThrow("don't fit at B2");
  });
});

describe('fillRange', () => {
  const fill = (cells: Parameters<typeof createSheet>[0], source: string, target: string) => change(createSheet(cells), data => fillRange(data, range(source), range(target)));

  it('goes on with evenly spaced numbers, dates and numbered texts', () => {
    expect(show(fill({ A1: 0.1, A2: 0.2 }, 'A1:A2', 'A3:A4'))).toMatchObject({ A3: 0.3, A4: 0.4 });
    expect(show(fill({ A1: '2024-01-31' }, 'A1', 'A2:A3'))).toMatchObject({ A2: 45323, A3: 45324 });
    expect(show(fill({ A1: 'Item 9' }, 'A1', 'B1:C1'))).toMatchObject({ B1: 'Item 10', C1: 'Item 11' });
    expect(show(fill({ A1: 'No 08', A2: 'No 10' }, 'A1:A2', 'A3'))).toMatchObject({ A3: 'No 12' });
  });

  it('goes backwards', () => {
    expect(show(fill({ C3: 5, C4: 6 }, 'C3:C4', 'C1:C2'))).toMatchObject({ C1: 3, C2: 4 });
    expect(show(fill({ C1: '=C2', D1: 'b' }, 'C1:D1', 'A1:B1'))).toMatchObject({ A1: '=A2', B1: 'b' });
  });

  it('repeats everything else', () => {
    expect(show(fill({ A1: 5 }, 'A1', 'A2:A3'))).toMatchObject({ A2: 5, A3: 5 });
    expect(show(fill({ A1: 1, A2: 2, A3: 4 }, 'A1:A3', 'A4:A5'))).toMatchObject({ A4: 1, A5: 2 });
    expect(show(fill({ A1: 'x', A2: '=B2*$B$1' }, 'A1:A2', 'A3:A5'))).toMatchObject({ A3: 'x', A4: '=B4*$B$1', A5: 'x' });
  });

  it('copies formats', () => {
    expect(numberFormats(fill({ A1: '5 €' }, 'A1', 'A2:A3'), 'A3')).toEqual(['currency:EUR']);
  });
});

it('finds the used range', () => {
  expect(getUsedRange(createSheet())).toBeUndefined();
  expect(getUsedRange(createSheet({ C2: 1, B5: 2 }))).toEqual({ top: 0, left: 0, bottom: 4, right: 2 });
});

it('shows what an editor needs', () => {
  const sheet = createSheet({ A1: '5%', A2: '=SUM(B1:B2)', A3: 1.5, A4: "'5" });
  expect([0, 1, 2, 3, 4].map(row => getInputText(sheet, row, 0, 'de'))).toEqual(['5%', '=SUM(B1:B2)', '1,5', "'5", '']);
});

describe('layoutToken', () => {
  const token = (data: SpreadsheetData) => layoutToken(getLayout(data));
  const sheet = createSheet({ A1: 1 });

  it('changes when rows or columns move, not when cells change', () => {
    const others = [
      change(sheet, data => insertLines(data, 'rows', 3, 1, random)),
      change(sheet, data => insertLines(data, 'cols', 3, 1, random)),
      change(sheet, data => deleteLines(data, 'rows', 3, 1)),
      change(sheet, data => moveLines(data, 'rows', 3, 1, 9, random)),
    ].map(token);
    expect(new Set([token(sheet), ...others]).size).toBe(5);
    expect(token(change(sheet, data => setCells(data, { B5: 1 }), data => resizeLines(data, 'rows', 0, 1, 99)))).toBe(token(sheet));
  });
});

it('offers every format property a place in new data', () => {
  const all: Required<SpreadsheetFormat> = { number: 'date', bold: true, italic: true, underline: true, strike: true, color: '#000000', fill: '#ffffff', align: 'left', wrap: true, border: 't' };
  const sheet = change(createSheet(), data => formatRange(data, range('A1'), all));
  expect(formatAt(sheet, 'A1')).toEqual(all);
});
