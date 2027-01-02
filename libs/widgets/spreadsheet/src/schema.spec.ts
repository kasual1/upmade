import { Validator, type Schema } from '@cfworker/json-schema';
import { INITIAL_DATA, SPREADSHEET_SCHEMA } from './schema';
import { deleteLines, formatRange, insertLines, moveLines, resizeLines, setBorders } from './sheet';
import { applyPatch, createRandom, createSheet } from './test-utils';

const validator = new Validator(SPREADSHEET_SCHEMA as Schema, '2020-12', false);
const isValid = (data: object) => validator.validate(data).valid;

describe('SPREADSHEET_SCHEMA', () => {
  it('accepts new data and everything that the sheet writes', () => {
    expect(isValid(INITIAL_DATA)).toBe(true);
    const random = createRandom(1);
    const all = { top: 0, left: 0, bottom: 3, right: 3 };
    let data = createSheet({ A1: 'Text', A2: 5.5, A3: true, A4: '=SUM(A1:B2)+$C$1', B1: '5 CHF', B2: '12.5%', B3: '2024-01-15 10:00', B4: '10:00' });
    data = applyPatch(data, insertLines(data, 'rows', 2, 3, random));
    data = applyPatch(data, insertLines(data, 'cols', 0, 1, random));
    data = applyPatch(data, moveLines(data, 'rows', 0, 1, 7, random));
    data = applyPatch(data, deleteLines(data, 'rows', 4, 1));
    data = applyPatch(data, resizeLines(data, 'cols', 2, 1, 5_000));
    data = applyPatch(data, formatRange(data, { ...all, bottom: 10_001 }, { number: 'number:2', color: '#ff0000', align: 'center', wrap: true }));
    data = applyPatch(data, formatRange(data, all, { number: null, color: null, align: null, wrap: null }));
    data = applyPatch(data, setBorders(data, all, 'outline'));
    data = applyPatch(data, { frozen: { row: true } });
    expect(validator.validate(data).errors).toEqual([]);
  });

  it.each([
    [{ rows: { 'A 1': 1 } }],
    [{ rows: { x1: [1, 1] } }],
    [{ rows: { x1: 'first' } }],
    [{ deletedRows: { x1: false } }],
    [{ cells: { A1: 5 } }],
    [{ cells: { '1:1': { text: 'x' } } }],
    [{ cells: { '1:1': 'x'.repeat(10_001) } }],
    [{ formats: { bold: { '1:1': 'yes' } } }],
    [{ formats: { color: { '1:1': 'red' } } }],
    [{ formats: { number: { '1:1': '0.00' } } }],
    [{ formats: { size: { '1:1': 12 } } }],
    [{ widths: { 1: -5 } }],
    [{ frozen: { row: 3 } }],
    [{ sheets: {} }],
    [{ cells: null }],
  ])('refuses %j', patch => {
    expect(isValid(applyPatch(INITIAL_DATA, patch))).toBe(false);
  });
});
