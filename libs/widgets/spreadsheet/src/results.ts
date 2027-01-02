import { SheetCalculator } from './engine/calculator';
import type { FormulaEngine } from './engine/formula-engine';
import { isFormula } from './formula';
import { cellKey, getLayout, type SheetLayout } from './layout';
import { INITIAL_DATA } from './schema';
import { getUsedRange } from './sheet';
import type { SpreadsheetData, SpreadsheetRange, SpreadsheetResult } from './types';
import { fromText } from './values';

/** The engine is asked for blocks, because reading single cells takes much longer. */
const BLOCK_ROWS = 64;
const BLOCK_COLS = 16;

export function hasFormulas(data: SpreadsheetData): boolean {
  return Object.values(data.cells).some(isFormula);
}

/**
 * What the cells of the page's sheet come to. The formula engine is large, so it is loaded only when the sheet has a
 * formula. Until then, formulas have no result and everything else does.
 */
export class SheetResults {
  private readonly createEngine: () => Promise<FormulaEngine>;
  private loading?: Promise<void>;
  private calculator?: SheetCalculator;
  private failure?: Error;
  private data: SpreadsheetData = INITIAL_DATA;
  private layout: SheetLayout = getLayout(INITIAL_DATA);
  private blocks = new Map<number, SpreadsheetResult[][]>();
  private used?: { readonly range: SpreadsheetRange | undefined };

  constructor(createEngine: () => Promise<FormulaEngine>) {
    this.createEngine = createEngine;
  }

  public get isLoaded(): boolean {
    return this.calculator !== undefined;
  }

  /** Why the engine could not be loaded the last time. */
  public get error(): Error | undefined {
    return this.failure;
  }

  public forgetError(): void {
    this.failure = undefined;
  }

  /** Loads the formula engine. Tries again after a failure. */
  public load(): Promise<void> {
    this.loading ??= this.createEngine().then(
      engine => {
        this.calculator = new SheetCalculator(engine);
        this.used = undefined;
        this.failure = undefined;
        this.show(this.data);
      },
      (error: unknown) => {
        this.loading = undefined;
        this.failure = error instanceof Error ? error : new Error(String(error));
        throw this.failure;
      },
    );
    return this.loading;
  }

  /** Loads the engine if the data has formulas and computes them. What follows without `await` sees these results. */
  public async compute(data: SpreadsheetData): Promise<this> {
    if (hasFormulas(data)) await this.load();
    return this.show(data);
  }

  /** Changes the sheet that the results are for. */
  public show(data: SpreadsheetData): this {
    const layout = getLayout(data);
    const isSame = data.cells === this.data.cells && layout.rows === this.layout.rows && layout.cols === this.layout.cols;
    this.data = data;
    this.layout = layout;
    if (!isSame) {
      this.blocks.clear();
      this.used = undefined;
    }
    this.calculator?.sync(data);
    return this;
  }

  /** What a cell comes to, before number formats. `undefined` while its formula can't be computed yet. */
  public at(row: number, col: number): SpreadsheetResult | undefined {
    const value = this.data.cells[cellKey(this.layout, row, col)];
    if (value !== undefined && !isFormula(value)) return typeof value === 'string' ? fromText(value) : value;
    // An empty cell may be filled by a formula beside it.
    if (!this.calculator) return value === undefined ? null : undefined;
    return this.readBlock(row, col)[row % BLOCK_ROWS][col % BLOCK_COLS];
  }

  /** From A1 to the last cell with content or with a result of a formula beside it. */
  public get usedRange(): SpreadsheetRange | undefined {
    this.used ??= { range: this.findUsedRange() };
    return this.used.range;
  }

  private findUsedRange(): SpreadsheetRange | undefined {
    const filled = getUsedRange(this.data);
    const { calculator } = this;
    if (!filled || !calculator) return filled;
    let { bottom, right } = filled;
    const isEmpty = (range: SpreadsheetRange) => calculator.values(range).every(line => line.every(result => result === null));
    for (let isGrowing = true; isGrowing; ) {
      const [height, width] = [bottom, right];
      while (bottom + 1 < this.layout.rows.length && !isEmpty({ top: bottom + 1, left: 0, bottom: bottom + 1, right })) bottom++;
      while (right + 1 < this.layout.cols.length && !isEmpty({ top: 0, left: right + 1, bottom, right: right + 1 })) right++;
      isGrowing = bottom > height || right > width;
    }
    return { ...filled, bottom, right };
  }

  /** The results of a range, row by row. */
  public range({ top, left, bottom, right }: SpreadsheetRange): (SpreadsheetResult | undefined)[][] {
    return Array.from({ length: bottom - top + 1 }, (_, i) => Array.from({ length: right - left + 1 }, (_col, j) => this.at(top + i, left + j)));
  }

  private readBlock(row: number, col: number): SpreadsheetResult[][] {
    const top = row - (row % BLOCK_ROWS);
    const left = col - (col % BLOCK_COLS);
    const key = top * BLOCK_ROWS + left;
    let block = this.blocks.get(key);
    if (!block) {
      block = this.calculator!.values({ top, left, bottom: top + BLOCK_ROWS - 1, right: left + BLOCK_COLS - 1 });
      this.blocks.set(key, block);
    }
    return block;
  }
}
