import { splitPatch } from './patch';
import { formatRange, insertLines, setRange } from './sheet';
import { applyPatch, createRandom, createSheet } from './test-utils';
import type { SpreadsheetPatch } from './types';

describe('splitPatch', () => {
  const sheet = createSheet();
  const values = Array.from({ length: 200 }, (_, row) => Array.from({ length: 10 }, (_cell, col) => `Row ${row}, column ${col}`));

  it('cuts a patch into parts that give the same result', () => {
    const patch: SpreadsheetPatch = {
      ...setRange(sheet, 0, 0, values),
      ...formatRange(sheet, { top: 0, left: 0, bottom: 99, right: 9 }, { bold: true, number: 'date' }),
      ...insertLines(sheet, 'rows', 5, 20, createRandom(1)),
    };
    const parts = splitPatch(patch, 5_000);
    expect(parts.length).toBeGreaterThan(10);
    expect(Math.max(...parts.map(part => JSON.stringify(part).length))).toBeLessThan(5_200);
    expect(parts.reduce(applyPatch, sheet)).toEqual(applyPatch(sheet, patch));
  });

  it('leaves a small patch as it is', () => {
    const patch = { cells: { '1:1': 5, '1:2': null }, formats: { bold: { '1:1': true } } };
    expect(splitPatch(patch, 5_000)).toEqual([patch]);
    expect(splitPatch({}, 5_000)).toEqual([]);
  });
});
