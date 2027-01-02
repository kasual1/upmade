import type { SpreadsheetResult } from './types';
import { formatValue, numberFormatter } from './values';

export type CellTextKind = 'text' | 'number' | 'boolean' | 'error' | 'pending';

/** What a cell shows. */
export interface CellText {
  readonly text: string;
  readonly kind: CellTextKind;
}

const MAX_FRACTION_DIGITS = 9;

/** The text for a result in the notation of a language. `undefined` for an empty cell. */
export function getCellText(result: SpreadsheetResult | undefined, number: string | undefined, locale: string): CellText | undefined {
  if (result === undefined) return { text: '…', kind: 'pending' };
  if (result === null || result === '') return undefined;
  if (typeof result === 'object') return { text: result.error, kind: 'error' };
  return { text: formatValue(result, number, locale), kind: typeof result === 'string' ? 'text' : typeof result === 'boolean' ? 'boolean' : 'number' };
}

/** A number that fits into `width`: with fewer digits after the separator if it has no format, otherwise as `###`. */
export function fitNumber(text: string, value: number, number: string | undefined, locale: string, width: number, measure: (text: string) => number): string {
  if (measure(text) <= width) return text;
  if (!number && !Number.isInteger(value) && Math.abs(value) >= 1e-4 && Math.abs(value) < 1e15) {
    for (let digits = MAX_FRACTION_DIGITS; digits >= 0; digits--) {
      const shorter = numberFormatter(locale, { useGrouping: false, maximumFractionDigits: digits }).format(value);
      if (measure(shorter) <= width) return shorter;
    }
  }
  return '#'.repeat(Math.max(1, Math.floor(width / measure('#'))));
}
