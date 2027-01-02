import { connectWidget, type TestWidget } from './test-widget';
import { show } from './test-utils';
import type { SpreadsheetInput } from './types';

let current: TestWidget | undefined;

async function open(cells: { [name: string]: SpreadsheetInput } = {}, options: Parameters<typeof connectWidget>[0] = {}) {
  current = await connectWidget({ cells, ...options });
  current.widget.ready();
  return current.host;
}

afterEach(() => current?.host.dispose());

describe('get_range', () => {
  it('returns everything up to the last filled cell', async () => {
    const host = await open({ A1: 'Price', A2: 2.5, B2: '=A2*2', A3: '2026-03-01', B3: true });
    expect(await host.callAction('get_range', {})).toEqual({
      range: 'A1:B3',
      values: [['Price', null], [2.5, 5], ['2026-03-01', true]],
      formulas: { B2: '=A2*2' },
      layout: expect.any(String),
    });
  });

  it('includes what a formula fills beside it', async () => {
    const host = await open({ A1: '=SEQUENCE(2,2)' });
    expect(await host.callAction('get_range', {})).toMatchObject({ range: 'A1:B2', values: [[1, 2], [3, 4]] });
    expect(await host.callAction('get_range', { range: 'B:B' })).toMatchObject({ range: 'B1:B2', values: [[2], [4]] });
  });

  it('ends whole columns and rows at the last filled cell', async () => {
    const host = await open({ A1: 1, B3: 2 });
    expect(await host.callAction('get_range', { range: 'B:D' })).toMatchObject({ range: 'B1:D3' });
    expect(await host.callAction('get_range', { range: '2:3' })).toMatchObject({ range: 'A2:B3' });
  });

  it('names a smaller range if there are too many cells', async () => {
    const host = await open({ A1: 1 });
    await expect(host.callAction('get_range', { range: 'A1:T500' })).rejects.toThrow('at most 2000 can be read at once. Read it in parts, starting with A1:T100.');
  });

  it('names a smaller range if the texts are too long', async () => {
    const host = await open(Object.fromEntries(Array.from({ length: 100 }, (_, i) => [`A${i + 1}`, 'long text '.repeat(60)])));
    await expect(host.callAction('get_range', {})).rejects.toThrow('starting with A1:A25.');
    expect((await host.callAction('get_range', { range: 'A1:A25' })).values).toHaveLength(25);
  });

  it('explains a wrong range', async () => {
    const host = await open();
    await expect(host.callAction('get_range', { range: 'hello' })).rejects.toThrow('hello');
  });
});

describe('set_cells', () => {
  it('returns the results of the formulas', async () => {
    const host = await open({ A1: 3 });
    expect(await host.callAction('set_cells', { cells: { A2: 4, A3: '=SUM(A1:A2)', A4: '=A3*10', B1: '2026-05-01' } })).toEqual({ changed: 4, results: { A3: 7, A4: 70 } });
    expect(show(host.data)).toMatchObject({ A2: 4, A3: '=SUM(A1:A2)' });
  });

  it('reports errors by cell', async () => {
    const host = await open();
    const { results, errors } = await host.callAction('set_cells', { cells: { A1: '=1/0', A2: '=SUMME(1)', A3: '=1+', A4: '=A4', A5: '=1' } });
    expect(results).toEqual({ A1: '#DIV/0!', A2: '#NAME?', A3: '#ERROR!', A4: '#CIRC!', A5: 1 });
    expect(Object.keys(errors!)).toEqual(['A1', 'A2', 'A3', 'A4']);
    expect(errors!.A2).toContain('Function names are English');
  });

  it('writes the cells even if formulas cannot be computed', async () => {
    const host = await open({}, { loadEngine: () => Promise.reject(new Error('The engine is missing.')) });
    const answer = await host.callAction('set_cells', { cells: { A1: 1, A2: '=A1' } });
    expect(answer).toMatchObject({ changed: 2, results: { A2: null }, errors: { A2: expect.stringContaining('The engine is missing.') } });
    expect(show(host.data)).toEqual({ A1: 1, A2: '=A1' });
  });

  it('leaves out results that would make the answer too long', async () => {
    const host = await open();
    const cells = Object.fromEntries(Array.from({ length: 600 }, (_, i) => [`A${i + 1}`, `=${i}/0`]));
    const { results, errors, omitted } = await host.callAction('set_cells', { cells });
    expect(Object.keys(results)).toHaveLength(500);
    expect(Object.keys(errors!)).toHaveLength(50);
    expect(omitted).toBe(100);
  });
});

describe('rows and columns', () => {
  it('moves formulas along and returns the new layout', async () => {
    const host = await open({ A1: 1, A2: '=A1' });
    const { layout } = await host.callAction('get_range', {});
    const inserted = await host.callAction('insert_rows', { before: 1, count: 2, layout });
    expect(inserted).toEqual({ inserted: '1:2', layout: expect.any(String) });
    expect(inserted.layout).not.toBe(layout);
    expect(show(host.data)).toEqual({ A3: 1, A4: '=A3' });
    expect(await host.callAction('insert_columns', { before: 'A', layout: inserted.layout })).toMatchObject({ inserted: 'A:A' });
    expect(show(host.data)).toEqual({ B3: 1, B4: '=B3' });
  });

  it('names the formulas that lose a cell', async () => {
    const host = await open({ A1: 1, A2: '=A1', B2: '=A2', C1: '=#REF!' });
    expect(await host.callAction('delete_rows', { from: 1 })).toMatchObject({ deleted: '1:1', brokenFormulas: ['A1'] });
    expect(await host.callAction('delete_columns', { from: 'C' })).toEqual({ deleted: 'C:C', layout: expect.any(String) });
  });

  it.each([
    ['set_cells', { cells: { A1: 1 } }],
    ['insert_rows', { before: 1 }],
    ['delete_columns', { from: 'A' }],
    ['format_cells', { range: 'A1', format: { bold: true } }],
    ['sort_range', { range: 'A1:A2', by: 'A' }],
  ] as const)('refuses %s with an old layout', async (name, input) => {
    const host = await open({ A1: 1, A2: 2 });
    const { layout } = await host.callAction('get_range', {});
    await host.callAction('insert_rows', { before: 1 });
    const before = host.data;
    await expect(host.callAction(name, { ...input, layout } as never)).rejects.toThrow('Call get_range again');
    expect(host.data).toBe(before);
  });

  it('sorts by computed values in one step', async () => {
    const host = await open({ A1: 'b', B1: '=1+1', A2: 'c', B2: '=3*1', A3: 'a', B3: 1 });
    expect(await host.callAction('sort_range', { range: 'A1:B3', by: 'B', descending: true }, { caller: 'app' })).toEqual({ rows: 3, layout: expect.any(String) });
    expect((await host.callAction('get_range', {})).values).toEqual([['c', 3], ['b', 2], ['a', 1]]);
    host.undo();
    expect((await host.callAction('get_range', {})).values).toEqual([['b', 2], ['c', 3], ['a', 1]]);
  });
});

describe('format_cells', () => {
  it('changes formats, borders and widths in one step', async () => {
    const host = await open({ A1: 'A longer text than the column has room for' });
    await host.callAction('format_cells', { range: 'A1:B1', format: { bold: true, border: 'bottom', width: 'auto' } }, { caller: 'app' });
    expect(host.data.formats).toMatchObject({ bold: { '1:1': true, '1:2': true }, border: { '1:1': 'b', '1:2': 'b' } });
    expect(host.data.widths['1']).toBeGreaterThan(200);
    host.undo();
    expect([host.data.formats.bold, host.data.formats.border, host.data.widths]).toEqual([{}, {}, {}]);
  });

  it('removes a format with null', async () => {
    const host = await open();
    await host.callAction('format_cells', { range: 'C:C', format: { bold: true } });
    await host.callAction('format_cells', { range: 'C2', format: { bold: null } });
    await host.callAction('set_cells', { cells: { C1: 1 } });
    expect(host.data.formats.bold).toEqual({ ':3': true, '2:3': false });
  });
});
