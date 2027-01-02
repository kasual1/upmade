import { Model } from '@ironcalc/wasm';
import { cellName, parseRange } from '../address';
import { deleteLines, insertLines, moveLines, setCells, setRange, sortRange } from '../sheet';
import { applyPatch, createEngine, createRandom, createSheet, show } from '../test-utils';
import type { SpreadsheetData, SpreadsheetPatch } from '../types';
import { SheetCalculator } from './calculator';
import type { FormulaEngine, FormulaEngineChange } from './formula-engine';

const ALL = { top: 0, left: 0, bottom: 29, right: 9 };

describe('SheetCalculator', () => {
  /** Records what the engine is given. */
  class FakeEngine implements FormulaEngine {
    public readonly updates: (readonly FormulaEngineChange[])[] = [];
    public readonly dispose = jest.fn();

    public update(changes: readonly FormulaEngineChange[]): void {
      this.updates.push(changes);
    }

    public read = () => [[null]];
  }

  it('passes on only what changed', () => {
    const engine = new FakeEngine();
    const calculator = new SheetCalculator(engine);
    let data = createSheet({ A1: 1, A2: 2, B1: '=A2' });
    calculator.sync(data);
    expect(engine.updates).toEqual([[{ row: 0, col: 0, input: 1 }, { row: 1, col: 0, input: 2 }, { row: 0, col: 1, input: '=A2' }].map(change => expect.objectContaining(change))]);

    calculator.sync(data);
    calculator.sync({ ...data, widths: { 1: 50 } });
    expect(engine.updates).toHaveLength(1);

    data = applyPatch(data, setCells(data, { A1: 5, A2: null }));
    calculator.sync(data);
    expect(engine.updates[1]).toEqual([{ row: 0, col: 0, input: 5 }, { row: 1, col: 0, input: null }]);

    data = applyPatch(data, insertLines(data, 'rows', 1, 1, createRandom(1)));
    calculator.sync(data);
    expect(engine.updates[2]).toEqual([{ row: 0, col: 1, input: '=A3' }]);

    calculator.dispose();
    expect(engine.dispose).toHaveBeenCalled();
  });

  it('ignores cells in deleted rows', () => {
    const engine = new FakeEngine();
    const calculator = new SheetCalculator(engine);
    calculator.sync({ ...createSheet(), deletedRows: { 2: true }, cells: { '2:1': 5, '3:1': 6 } });
    expect(engine.updates).toEqual([[{ row: 1, col: 0, input: 6 }]]);
  });

  it('answers with exact values, results and filled cells', async () => {
    const calculator = new SheetCalculator(await createEngine());
    calculator.sync(createSheet({ A1: 0.1234567890123456789, A2: "'=x", A3: '=A1*2', B1: '=SEQUENCE(2)' }));
    expect(calculator.values({ top: 0, left: 0, bottom: 3, right: 1 })).toEqual([[0.1234567890123456789, 1], ['=x', 2], [0.246913578024691, null], [null, null]]);
    expect(calculator.value(1, 0)).toBe('=x');
    calculator.dispose();
  });

  it('gives the same results step by step as all at once', async () => {
    const random = createRandom(5);
    const pick = (count: number) => Math.floor(random() * count);
    const calculator = new SheetCalculator(await createEngine());
    let data = createSheet();
    for (let step = 0; step < 150; step++) {
      const row = pick(12);
      const steps: (() => SpreadsheetPatch)[] = [
        () => setCells(data, { [cellName(row, pick(5))]: [pick(100), `=SUM(A1:B${row + 1})`, `=${cellName(pick(12), pick(5))}+1`, 'text', null, '=SEQUENCE(2)'][pick(6)] }),
        () => setRange(data, row, pick(3), [[pick(9), pick(9)], [pick(9), `=A${row + 1}*2`]]),
        () => insertLines(data, 'rows', row, 1 + pick(2), random),
        () => insertLines(data, 'cols', pick(4), 1, random),
        () => deleteLines(data, 'rows', row, 1),
        () => moveLines(data, 'rows', row, 1, pick(12), random),
        () => sortRange(data, { top: 0, left: 0, bottom: 11, right: 255 }, 0, step % 2 === 0, (r, c) => calculator.value(r, c), { random }),
      ];
      data = applyPatch(data, steps[pick(steps.length)]());
      calculator.sync(data);
    }
    const fresh = new SheetCalculator(await createEngine());
    fresh.sync(data);
    expect(calculator.values(ALL)).toEqual(fresh.values(ALL));
    expect(JSON.stringify(calculator.values(ALL)).length).toBeGreaterThan(1_000);
  });
});

/** The library can insert, delete and copy by itself. Our formulas have to end up the same. */
describe('compared with a complete spreadsheet', () => {
  const create = async (cells: { [name: string]: string | number }) => {
    (await createEngine()).dispose();
    const model = new Model('sheet', 'en', 'UTC', 'en');
    for (const [name, input] of Object.entries(cells)) {
      const { top, left } = parseRange(name, 100, 100);
      model.setUserInput(0, top + 1, left + 1, String(input));
    }
    const contents = () => {
      const found: { [name: string]: string } = {};
      for (let row = 0; row < 30; row++) {
        for (let col = 0; col < 12; col++) {
          const content = model.getCellContent(0, row + 1, col + 1);
          if (content) found[cellName(row, col)] = content;
        }
      }
      return found;
    };
    return { model, contents };
  };
  const shown = (data: SpreadsheetData) => Object.fromEntries(Object.entries(show(data)).map(([name, value]) => [name, String(value)]));

  const randomCells = (random: () => number) => {
    const pick = (count: number) => Math.floor(random() * count);
    const dollar = () => (pick(3) === 0 ? '$' : '');
    const reference = (row = 1 + pick(12), col = pick(5)) => `${dollar()}${'ABCDE'[col]}${dollar()}${row}`;
    const cells: { [name: string]: string | number } = {};
    for (let i = 0; i < 25; i++) {
      const top = 1 + pick(8);
      const formulas = [
        `=${reference()}+${reference()}*2`,
        `=SUM(${reference(top, 1)}:${reference(top + pick(5), 1 + pick(3))})`,
        `=SUM(${dollar()}B:${dollar()}C)`,
        `=SUM(${dollar()}${top}:${dollar()}${top + pick(4)})`,
      ];
      cells[cellName(pick(14), pick(6))] = pick(3) === 0 ? pick(100) : formulas[pick(4)];
    }
    return cells;
  };

  it('inserts and deletes rows and columns', async () => {
    const random = createRandom(21);
    const pick = (count: number) => Math.floor(random() * count);
    for (let run = 0; run < 25; run++) {
      const cells = randomCells(random);
      const { model, contents } = await create(cells);
      let data = createSheet(cells);
      expect(shown(data)).toEqual(contents());
      for (let step = 0; step < 4; step++) {
        const at = pick(8);
        const count = 1 + pick(2);
        switch (pick(4)) {
          case 0:
            model.insertRows(0, at + 1, count);
            data = applyPatch(data, insertLines(data, 'rows', at, count, random));
            break;
          case 1:
            model.insertColumns(0, (at % 5) + 1, count);
            data = applyPatch(data, insertLines(data, 'cols', at % 5, count, random));
            break;
          case 2:
            model.deleteRows(0, at + 1, count);
            data = applyPatch(data, deleteLines(data, 'rows', at, count));
            break;
          default:
            model.deleteColumns(0, (at % 5) + 1, count);
            data = applyPatch(data, deleteLines(data, 'cols', at % 5, count));
        }
        expect(shown(data)).toEqual(contents());
      }
      model.free();
    }
  });
});
