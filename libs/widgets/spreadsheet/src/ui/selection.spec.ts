import { getLayout } from '../layout';
import { INITIAL_DATA } from '../schema';
import { deleteLines, insertLines, moveLines } from '../sheet';
import { applyPatch } from '../test-utils';
import type { SpreadsheetPatch } from '../types';
import { cycle, followLayout, getRange, jump, selectAll, selectCell, selectLines, selectRange, step, type Direction, type Selection } from './selection';

const layout = getLayout(INITIAL_DATA);
const [lastRow, lastCol] = [layout.rows.length - 1, layout.cols.length - 1];

describe('getRange', () => {
  it('orders the corners and reaches to the end for whole lines', () => {
    expect(getRange({ ...selectCell(4, 3), focus: { row: 1, col: 2 } }, layout)).toEqual({ top: 1, left: 2, bottom: 4, right: 3 });
    expect(getRange(selectLines('rows', 3, 2, 1), layout)).toEqual({ top: 2, left: 0, bottom: 3, right: lastCol });
    expect(getRange(selectLines('cols', 1, 1), layout)).toEqual({ top: 0, left: 1, bottom: lastRow, right: 1 });
    expect(getRange(selectAll({ row: 2, col: 2 }), layout)).toEqual({ top: 0, left: 0, bottom: lastRow, right: lastCol });
  });
});

describe('step', () => {
  it('stops at the edges', () => {
    expect(step({ row: 0, col: 0 }, 'up', layout)).toEqual({ row: 0, col: 0 });
    expect(step({ row: 1, col: 1 }, 'right', layout)).toEqual({ row: 1, col: 2 });
    expect(step({ row: 1, col: 1 }, 'down', layout, 1e6)).toEqual({ row: lastRow, col: 1 });
  });
});

describe('jump', () => {
  const filled = new Set([1, 2, 3, 6]);
  const from = (row: number, direction: Direction) => jump({ row, col: 0 }, direction, layout, cell => filled.has(cell.row)).row;

  it('goes to the ends of blocks and of the sheet', () => {
    expect(from(0, 'down')).toBe(1);
    expect(from(1, 'down')).toBe(3);
    expect(from(3, 'down')).toBe(6);
    expect(from(6, 'down')).toBe(lastRow);
    expect(from(5, 'up')).toBe(3);
    expect(from(3, 'up')).toBe(1);
    expect(from(1, 'up')).toBe(0);
    expect(from(0, 'up')).toBe(0);
  });
});

describe('cycle', () => {
  it('moves a single cell', () => {
    expect(cycle(selectCell(0, 0), 'down', layout)).toEqual(selectCell(1, 0));
  });

  it('returns with Enter to the column where the Tabs began', () => {
    const go = (selection: Selection, ...directions: Direction[]) => directions.reduce((current, direction) => cycle(current, direction, layout), selection).active;
    expect(go(selectCell(0, 1), 'right', 'right', 'down')).toEqual({ row: 1, col: 1 });
    expect(go(selectCell(0, 1), 'right', 'right', 'down', 'right', 'down')).toEqual({ row: 2, col: 1 });
    expect(go(selectCell(0, 1), 'right', 'left', 'left', 'down')).toEqual({ row: 1, col: 1 });
  });

  it('goes through a larger selection and starts again', () => {
    let selection = selectRange({ top: 1, left: 1, bottom: 2, right: 2 });
    const visit = (direction: Direction) => {
      selection = cycle(selection, direction, layout);
      return [selection.active.row, selection.active.col];
    };
    expect([visit('right'), visit('right'), visit('right'), visit('right')]).toEqual([[1, 2], [2, 1], [2, 2], [1, 1]]);
    expect([visit('down'), visit('down'), visit('up'), visit('left')]).toEqual([[2, 1], [1, 2], [2, 1], [1, 2]]);
    expect(getRange(selection, layout)).toEqual({ top: 1, left: 1, bottom: 2, right: 2 });
  });
});

describe('followLayout', () => {
  const follow = (selection: Selection, patch: SpreadsheetPatch) => {
    const to = getLayout(applyPatch(INITIAL_DATA, patch));
    return getRange(followLayout(selection, layout, to), to);
  };
  const range = { top: 2, left: 1, bottom: 3, right: 2 };

  it('stays on its cells when others insert and delete', () => {
    expect(follow(selectRange(range), insertLines(INITIAL_DATA, 'rows', 0, 2))).toEqual({ ...range, top: 4, bottom: 5 });
    expect(follow(selectRange(range), insertLines(INITIAL_DATA, 'rows', 3, 1))).toEqual({ ...range, bottom: 4 });
    expect(follow(selectRange(range), deleteLines(INITIAL_DATA, 'cols', 0, 1))).toEqual({ ...range, left: 0, right: 1 });
  });

  it('goes to the next cell when its own is deleted', () => {
    expect(follow(selectCell(2, 1), deleteLines(INITIAL_DATA, 'rows', 2, 1))).toEqual({ top: 2, left: 1, bottom: 2, right: 1 });
    expect(follow(selectCell(lastRow, 1), deleteLines(INITIAL_DATA, 'rows', lastRow, 1))).toMatchObject({ top: lastRow - 1 });
  });

  it('keeps only the active cell when the others go somewhere else', () => {
    expect(follow(selectRange(range), moveLines(INITIAL_DATA, 'rows', 3, 1, 0))).toEqual({ top: 3, left: 1, bottom: 3, right: 1 });
  });
});
