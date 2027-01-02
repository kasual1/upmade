import { createEngine } from '../test-utils';
import type { SpreadsheetValue } from '../types';
import type { IronCalcEngine } from './ironcalc-engine';

const cell = (row: number, col: number) => ({ top: row, left: col, bottom: row, right: col });

describe('IronCalcEngine', () => {
  let engine: IronCalcEngine;
  const set = (row: number, col: number, input: SpreadsheetValue | null) => engine.update([{ row, col, input }]);
  const result = (input: SpreadsheetValue) => {
    set(9, 9, input);
    return engine.read(cell(9, 9))[0][0];
  };

  beforeEach(async () => {
    engine = await createEngine();
  });

  afterEach(() => engine.dispose());

  it('computes what depends on a change', () => {
    engine.update([{ row: 0, col: 0, input: 2 }, { row: 1, col: 0, input: 3 }, { row: 2, col: 0, input: '=SUM(A1:A2)*10' }]);
    expect(engine.read({ top: 0, left: 0, bottom: 3, right: 1 })).toEqual([[2, null], [3, null], [50, null], [null, null]]);
    set(0, 0, 4);
    expect(engine.read(cell(2, 0))).toEqual([[70]]);
    set(0, 0, null);
    expect(engine.read(cell(2, 0))).toEqual([[30]]);
  });

  it.each<[SpreadsheetValue, unknown]>([
    ['=1/3', 0.333333333333333],
    ['=10^300*3', 3e300],
    ['=-1/10^200', -1e-200],
    ['=0.1+0.2', 0.3],
    ['=1=1', true],
    ['="a"&1', 'a1'],
    ['=IF(FALSE,1,"")', null],
    ['=1/0', { error: '#DIV/0!' }],
    ['=NOPE(1)', { error: '#NAME?' }],
    ['=SUM(#REF!)', { error: '#REF!' }],
    ['=SUM(', { error: '#ERROR!' }],
    ['=J10', { error: '#CIRC!' }],
    ['=INDEX({"a","b","c"},2)', 'b'],
    ['=LET(x,2,x*3)', 6],
    ['=TEXT(1234.5,"#,##0.00")', '1,234.50'],
    ['=DATE(2024,1,15)', 45306],
    ['=DATE(2024,1,15)+0.5', 45306.5],
    [1e21, 1e21],
    [5e-7, 5e-7],
    [true, true],
    ['5', '5'],
    ['TRUE', 'TRUE'],
    ['2024-01-15', '2024-01-15'],
    [' x ', ' x '],
    ["'=A1", '=A1'],
    ["''", "'"],
  ])('takes %j and answers %j', (input, expected) => {
    expect(result(input)).toEqual(expected);
  });

  it('forgets the format of an earlier formula', () => {
    expect(typeof result('=TODAY()')).toBe('number');
    expect(result('=2+3')).toBe(5);
    expect(result('text')).toBe('text');
    expect(result(7)).toBe(7);
  });

  it('fills cells beside a formula that returns several values', () => {
    set(0, 0, '=SEQUENCE(3)*DATE(2024,1,1)/45292');
    expect(engine.read({ top: 0, left: 0, bottom: 3, right: 0 })).toEqual([[1], [2], [3], [null]]);
    set(1, 0, 'x');
    expect(engine.read({ top: 0, left: 0, bottom: 2, right: 0 })).toEqual([[{ error: '#SPILL!' }], ['x'], [null]]);
  });

  it('reads whole columns and rows', () => {
    engine.update([{ row: 0, col: 0, input: 1 }, { row: 9_000, col: 0, input: 2 }, { row: 0, col: 2, input: '=SUM(A:A)' }, { row: 1, col: 2, input: '=SUM(1:1)-C1' }]);
    expect(engine.read({ top: 0, left: 2, bottom: 1, right: 2 })).toEqual([[3], [1]]);
  });

  it('follows the time zone and falls back to UTC', async () => {
    const zones = ['Pacific/Kiritimati', 'Pacific/Pago_Pago', 'UTC', 'Nowhere/Else'];
    const days = await Promise.all(
      zones.map(async zone => {
        const other = await createEngine(zone);
        other.update([{ row: 0, col: 0, input: '=TODAY()' }]);
        return other.read(cell(0, 0))[0][0] as number;
      }),
    );
    expect(days[0]).toBeGreaterThan(days[1]);
    expect(days[3]).toBe(days[2]);
  });
});
