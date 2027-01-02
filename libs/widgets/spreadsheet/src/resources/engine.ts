import { IronCalcEngine } from '../engine/ironcalc-engine';
import type { FormulaEngine } from '../engine/formula-engine';

/** `wasm` is the resource `engine.wasm`. It has about 2.4 MB, so the widget loads both with the first formula. */
export function createEngine(wasm: Uint8Array<ArrayBuffer>): Promise<FormulaEngine> {
  return IronCalcEngine.create(wasm, Intl.DateTimeFormat().resolvedOptions().timeZone);
}
