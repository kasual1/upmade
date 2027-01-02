import { decodeFormula, isFormula } from '../formula';
import { cellPosition, getLayout, type SheetLayout } from '../layout';
import type { SpreadsheetData, SpreadsheetRange, SpreadsheetResult, SpreadsheetValue } from '../types';
import { fromText } from '../values';
import type { FormulaEngine, FormulaEngineChange } from './formula-engine';

/** More than a sheet has columns, so that row and column fit into one number. */
const STRIDE = 4_096;

/** Keeps a formula engine in step with the shared data and answers what the cells show. */
export class SheetCalculator {
  private readonly engine: FormulaEngine;
  private layout?: SheetLayout;
  private cells: SpreadsheetData['cells'] = {};
  /** What the engine has been given, by position. */
  private inputs = new Map<number, SpreadsheetValue>();

  constructor(engine: FormulaEngine) {
    this.engine = engine;
  }

  /** Brings the engine up to date. Passes on only the cells that changed or stand somewhere else now. */
  public sync(data: SpreadsheetData): void {
    const layout = getLayout(data);
    const isSameLayout = layout.rows === this.layout?.rows && layout.cols === this.layout.cols;
    if (isSameLayout && data.cells === this.cells) return;
    this.engine.update(isSameLayout ? this.takeChanges(data.cells, layout) : this.takeAll(data.cells, layout));
    this.layout = layout;
    this.cells = data.cells;
  }

  /** What a cell comes to, before number formats. `null` for an empty one. */
  public value(row: number, col: number): SpreadsheetResult {
    return this.values({ top: row, left: col, bottom: row, right: col })[0][0];
  }

  /** The values of a range, row by row. */
  public values(range: SpreadsheetRange): SpreadsheetResult[][] {
    const rows = this.engine.read(range);
    rows.forEach((line, i) =>
      line.forEach((_, j) => {
        // What isn't computed is exact without the engine.
        const input = this.inputs.get((range.top + i) * STRIDE + range.left + j);
        if (input !== undefined && !isFormula(input)) line[j] = typeof input === 'string' ? fromText(input) : input;
      }),
    );
    return rows;
  }

  public dispose(): void {
    this.engine.dispose();
  }

  private takeChanges(cells: SpreadsheetData['cells'], layout: SheetLayout): FormulaEngineChange[] {
    const changes: FormulaEngineChange[] = [];
    const take = (key: string, value: SpreadsheetValue | undefined) => {
      const position = cellPosition(layout, key);
      if (position) this.take(changes, position.row, position.col, toInput(value, layout));
    };
    for (const key of Object.keys(cells)) if (cells[key] !== this.cells[key]) take(key, cells[key]);
    for (const key of Object.keys(this.cells)) if (cells[key] === undefined) take(key, undefined);
    return changes;
  }

  private takeAll(cells: SpreadsheetData['cells'], layout: SheetLayout): FormulaEngineChange[] {
    const changes: FormulaEngineChange[] = [];
    const filled = new Set<number>();
    for (const key of Object.keys(cells)) {
      const position = cellPosition(layout, key);
      if (!position) continue;
      filled.add(position.row * STRIDE + position.col);
      this.take(changes, position.row, position.col, toInput(cells[key], layout));
    }
    for (const index of [...this.inputs.keys()]) {
      if (!filled.has(index)) this.take(changes, Math.floor(index / STRIDE), index % STRIDE, undefined);
    }
    return changes;
  }

  private take(changes: FormulaEngineChange[], row: number, col: number, input: SpreadsheetValue | undefined): void {
    const index = row * STRIDE + col;
    if (this.inputs.get(index) === input) return;
    if (input === undefined) this.inputs.delete(index);
    else this.inputs.set(index, input);
    changes.push({ row, col, input: input ?? null });
  }
}

function toInput(value: SpreadsheetValue | undefined, layout: SheetLayout): SpreadsheetValue | undefined {
  return isFormula(value) ? decodeFormula(value, layout) : value;
}
