import type { SpreadsheetResult } from './types';

export interface CsvOptions {
  /** Default: a comma. Spreadsheets in languages with a decimal comma expect a semicolon. */
  separator?: string;
  /** Default: a point. */
  decimal?: string;
  /** Starts the text with a byte order mark, without which Excel garbles umlauts. */
  bom?: boolean;
}

const BOM = '\ufeff';
/** A comma or semicolon can also be part of a text, a tab hardly ever. */
const SEPARATORS = ['\t', ',', ';', '|'];
/** Programs run a text like this as a formula. Numbers with a sign and phone numbers are harmless. */
const LOOKS_LIKE_FORMULA = /^(?:[=@\t\r]|[+-](?![\d\s().,/-]*$))/;

/** Writes a table as CSV, as described in RFC 4180. */
export function writeCsv(rows: readonly (readonly (string | SpreadsheetResult)[])[], { separator = ',', decimal = '.', bom = false }: CsvOptions = {}): string {
  const lines = rows.map(row => row.map(value => writeField(value, separator, decimal)).join(separator));
  return (bom ? BOM : '') + lines.map(line => `${line}\r\n`).join('');
}

function writeField(value: SpreadsheetResult, separator: string, decimal: string): string {
  if (value === null) return '';
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  const text =
    typeof value === 'number'
      ? String(value).replace('.', decimal)
      : typeof value === 'object'
        ? value.error
        : LOOKS_LIKE_FORMULA.test(value)
          ? `'${value}`
          : value;
  return text.includes(separator) || /["\r\n]|^\s|\s$/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Reads CSV or the tab-separated text that spreadsheets copy. Finds out the separator unless it is given. */
export function readCsv(text: string, separator?: string): string[][] {
  const source = text.startsWith(BOM) ? text.slice(BOM.length) : text;
  const by = separator ?? findSeparator(source);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let isQuoted = false;
  let wasQuoted = false;
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (isQuoted) {
      if (char !== '"') field += char;
      else if (source[i + 1] === '"') field += source[i++];
      else isQuoted = false;
    } else if (char === '"' && field === '' && !wasQuoted) {
      isQuoted = true;
      wasQuoted = true;
    } else if (char === by) {
      row.push(field);
      field = '';
      wasQuoted = false;
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[i + 1] === '\n') i++;
      rows.push([...row, field]);
      row = [];
      field = '';
      wasQuoted = false;
    } else {
      field += char;
    }
  }
  if (field !== '' || wasQuoted || row.length > 0) rows.push([...row, field]);
  return rows;
}

/** The separator that splits most of the first lines into the same number of columns. A comma if there is none. */
export function findSeparator(text: string): string {
  let best = { separator: ',', lines: 0, columns: 1 };
  for (const separator of SEPARATORS) {
    const counts = new Map<number, number>();
    for (const { length } of readCsv(text.slice(0, 10_000), separator).slice(0, 20)) {
      if (length > 1) counts.set(length, (counts.get(length) ?? 0) + 1);
    }
    for (const [columns, lines] of counts) {
      if (lines > best.lines || (lines === best.lines && columns > best.columns)) best = { separator, lines, columns };
    }
  }
  return best.separator;
}
