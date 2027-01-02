import type { SpreadsheetRange, SpreadsheetResult, SpreadsheetValue } from '../types';

export interface FormulaEngineChange {
  readonly row: number;
  readonly col: number;
  /** As in {@link SpreadsheetValue}, but with formulas in A1 form. `null` empties the cell. */
  readonly input: SpreadsheetValue | null;
}

/**
 * Computes a sheet. Knows nothing about ids, formats or the shared data, so that another library can take its place.
 * Positions count from 0.
 */
export interface FormulaEngine {
  /** Changes inputs and computes everything that depends on them, once. */
  update(changes: readonly FormulaEngineChange[]): void;
  /** What the cells of a range come to, row by row. Includes cells that a formula fills beside its own. An empty text is `null`. */
  read(range: SpreadsheetRange): SpreadsheetResult[][];
  /** Frees the memory. The engine can't be used afterwards. */
  dispose(): void;
}
