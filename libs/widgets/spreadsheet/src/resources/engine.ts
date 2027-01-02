import { IronCalcEngine } from '../engine/ironcalc-engine';
import type { FormulaEngine } from '../engine/formula-engine';

/** The formula engine with its WebAssembly code. About 2.5 MB, so the widget loads it with the first formula. */
export function createEngine(): Promise<FormulaEngine> {
  return IronCalcEngine.create(undefined, Intl.DateTimeFormat().resolvedOptions().timeZone);
}
