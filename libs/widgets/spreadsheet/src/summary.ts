import { rangeName } from './address';
import { isFormula } from './formula';
import { cellKey, getLayout } from './layout';
import { getUsedRange } from './sheet';
import type { SpreadsheetData } from './types';
import { fromText } from './values';

const MAX_LENGTH = 300;
const MAX_NAME_LENGTH = 30;

/** Tells agents what is in the sheet before they read it. */
export function summarize(data: SpreadsheetData): string {
  const used = getUsedRange(data);
  if (!used) return 'An empty spreadsheet.';
  const layout = getLayout(data);
  const names: string[] = [];
  for (let col = 0; col <= used.right; col++) {
    const value = data.cells[cellKey(layout, 0, col)];
    if (typeof value === 'string' && !isFormula(value)) names.push(fromText(value).replace(/\s+/g, ' ').slice(0, MAX_NAME_LENGTH));
  }
  const formulas = Object.values(data.cells).filter(isFormula).length;
  const text = `A spreadsheet with content in ${rangeName(used)}${formulas > 0 ? ` and ${formulas} ${formulas === 1 ? 'formula' : 'formulas'}` : ''}.`;
  return (names.length > 0 ? `${text} First row: ${names.join(', ')}` : text).slice(0, MAX_LENGTH);
}
