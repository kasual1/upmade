import { summarize } from './summary';
import { createSheet } from './test-utils';

describe('summarize', () => {
  it('names the filled cells, the formulas and the first row', () => {
    expect(summarize(createSheet())).toBe('An empty spreadsheet.');
    expect(summarize(createSheet({ A1: 1, B3: '=A1' }))).toBe('A spreadsheet with content in A1:B3 and 1 formula.');
    expect(summarize(createSheet({ A1: 'Item', B1: "'=Price", C1: '=A1', C2: '=1' }))).toBe('A spreadsheet with content in A1:C2 and 2 formulas. First row: Item, =Price');
  });

  it('stays short', () => {
    const cells = Object.fromEntries([...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map(name => [`${name}1`, 'a long name for a column '.repeat(4)]));
    expect(summarize(createSheet(cells)).length).toBeLessThanOrEqual(300);
  });
});
