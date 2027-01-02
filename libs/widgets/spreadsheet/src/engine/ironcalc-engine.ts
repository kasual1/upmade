import init, { Model, type InitInput } from '@ironcalc/wasm';
import type { SpreadsheetRange, SpreadsheetResult, SpreadsheetValue } from '../types';
import { fromText } from '../values';
import type { FormulaEngine, FormulaEngineChange } from './formula-engine';

const SHEET = 0;
const LOCALE = 'en';
/** Results are only available as formatted text. This format shows all digits that count. */
const FULL_PRECISION = '0.00000000000000E+0';
const FULL_PRECISION_TEXT = /^-?\d\.\d{14}E[+-]\d+$/;
/** Whole columns take one style each. With a limited height, the library would style every cell. */
const ALL_CELLS = { sheet: SHEET, row: 1, column: 1, width: 1_024, height: 1_048_576 };

enum CellType {
  Number = 1,
  Text = 2,
  Boolean = 4,
  Error = 16,
}

/** Formulas computed by IronCalc, a WebAssembly library. Function names are English and arguments separated by commas. */
export class IronCalcEngine implements FormulaEngine {
  private readonly model: Model;

  private constructor(timeZone: string) {
    this.model = createModel(timeZone);
    this.model.updateRangeStyle(ALL_CELLS, 'num_fmt', FULL_PRECISION);
    this.model.flushSendQueue();
  }

  /**
   * `wasm` is the library's `wasm_bg.wasm`, loaded once per page. In a bundle it can be left out, because the library
   * names its own file. `timeZone` decides when TODAY() changes.
   */
  public static async create(wasm?: InitInput | Promise<InitInput>, timeZone = 'UTC'): Promise<IronCalcEngine> {
    await init({ module_or_path: wasm });
    return new IronCalcEngine(timeZone);
  }

  public update(changes: readonly FormulaEngineChange[]): void {
    if (changes.length === 0) return;
    this.model.pauseEvaluation();
    try {
      for (const { row, col, input } of changes) {
        if (input === null) this.model.rangeClearContents(SHEET, row + 1, col + 1, row + 1, col + 1);
        else this.model.setUserInput(SHEET, row + 1, col + 1, toUserInput(input));
      }
    } finally {
      this.model.resumeEvaluation();
      this.model.evaluate();
      // Changes for other copies of the workbook, which the library would keep forever.
      this.model.flushSendQueue();
    }
  }

  public read({ top, left, bottom, right }: SpreadsheetRange): SpreadsheetResult[][] {
    const width = right - left + 1;
    const height = bottom - top + 1;
    const rows = Array.from({ length: height }, () => new Array<SpreadsheetResult>(width).fill(null));
    for (const { row, column, text, cell_type } of this.model.getCellsBlock(SHEET, top + 1, left + 1, width, height).texts) {
      rows[row - 1 - top][column - 1 - left] = this.toResult(row, column, text, cell_type);
    }
    return rows;
  }

  public dispose(): void {
    this.model.free();
  }

  private toResult(row: number, column: number, text: string, type: CellType): SpreadsheetResult {
    switch (type) {
      case CellType.Number:
        return Number(FULL_PRECISION_TEXT.test(text) ? text : this.readNumber(row, column));
      case CellType.Boolean:
        return text === 'TRUE';
      case CellType.Error:
        return { error: text };
      default:
        return text;
    }
  }

  /** Some formulas give their cell a format of their own, such as a date for TODAY(). */
  private readNumber(row: number, column: number): string {
    this.model.updateRangeStyle({ sheet: SHEET, row, column, width: 1, height: 1 }, 'num_fmt', FULL_PRECISION);
    this.model.flushSendQueue();
    return this.model.getFormattedCellValue(SHEET, row, column);
  }
}

function createModel(timeZone: string): Model {
  try {
    return new Model('sheet', LOCALE, timeZone, LOCALE);
  } catch {
    return new Model('sheet', LOCALE, 'UTC', LOCALE);
  }
}

function toUserInput(input: SpreadsheetValue): string {
  if (typeof input === 'string') return input.startsWith('=') ? input : `'${fromText(input)}`;
  return typeof input === 'boolean' ? (input ? 'TRUE' : 'FALSE') : String(input);
}
