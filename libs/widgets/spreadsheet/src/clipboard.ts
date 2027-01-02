import { getCellText } from './cell-text';
import { findSeparator, readCsv } from './csv';
import { getFormat } from './formats';
import { getLayout } from './layout';
import type { SheetResults } from './results';
import type { SpreadsheetClip } from './sheet';
import type { SpreadsheetData, SpreadsheetFormat, SpreadsheetRange, SpreadsheetValue } from './types';
import { parseInput, separators, toText } from './values';

/** What goes onto the clipboard: for spreadsheets with formats and exact numbers, and as text for everything else. */
export interface ClipboardTable {
  readonly html: string;
  readonly text: string;
}

const CLIP_ATTRIBUTE = 'data-upmade-clip';

/** Writes cells as people see them. `id` marks the table, so that pasting it here can use the original cells. */
export function writeTable(data: SpreadsheetData, results: SheetResults, range: SpreadsheetRange, locale: string, id: string): ClipboardTable {
  const layout = getLayout(data);
  const lines: string[] = [];
  const rows: string[] = [];
  for (let row = range.top; row <= range.bottom; row++) {
    const fields: string[] = [];
    const cells: string[] = [];
    for (let col = range.left; col <= range.right; col++) {
      const result = results.at(row, col);
      const format = getFormat(data, layout, row, col);
      const text = getCellText(result, format.number, locale)?.text ?? '';
      fields.push(/[\t\n"]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text);
      const exact = typeof result === 'number' ? ` x:num="${result}" data-sheets-value='{"1":3,"3":${result}}'` : '';
      cells.push(`<td${exact}${writeStyle(format)}>${escapeHtml(text).replace(/\n/g, '<br>')}</td>`);
    }
    lines.push(fields.join('\t'));
    rows.push(`<tr>${cells.join('')}</tr>`);
  }
  return {
    text: lines.join('\n'),
    html: `<meta charset="utf-8"><table xmlns:x="urn:schemas-microsoft-com:office:excel" ${CLIP_ATTRIBUTE}="${id}">${rows.join('')}</table>`,
  };
}

function writeStyle({ bold, italic, underline, strike, color, fill, align, wrap, border = '' }: Partial<SpreadsheetFormat>): string {
  const line = underline || strike ? `text-decoration:${[underline && 'underline', strike && 'line-through'].filter(Boolean).join(' ')}` : '';
  const sides = { t: 'top', r: 'right', b: 'bottom', l: 'left' };
  const styles = [
    bold && 'font-weight:bold',
    italic && 'font-style:italic',
    line,
    color && `color:${color}`,
    fill && `background-color:${fill}`,
    align && `text-align:${align}`,
    wrap && 'white-space:normal',
    ...Object.entries(sides).map(([side, name]) => border.includes(side) && `border-${name}:1px solid #000000`),
  ].filter(Boolean);
  return styles.length > 0 ? ` style="${styles.join(';')}"` : '';
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** The mark of a table that was copied here. */
export function readClipId(html: string): string | undefined {
  return new RegExp(`${CLIP_ATTRIBUTE}="([^"]+)"`).exec(html)?.[1];
}

// ── Tables from elsewhere ──

/** Reads the first table of a page with its formats, as Excel, Google Sheets and websites copy it. */
export function readHtmlTable(html: string, locale: string): SpreadsheetClip | undefined {
  const page = new DOMParser().parseFromString(html, 'text/html');
  const table = page.querySelector('table');
  if (!table) return undefined;
  const classes = readClasses(page);
  const cells: (SpreadsheetValue | undefined)[][] = [];
  const formats: Partial<SpreadsheetFormat>[][] = [];
  const isTaken: boolean[][] = [];
  [...table.rows].forEach((tableRow, row) => {
    let col = 0;
    for (const cell of tableRow.cells) {
      while (isTaken[row]?.[col]) col++;
      // Merged cells become one cell and empty ones.
      for (let i = 0; i < Math.min(cell.rowSpan || 1, table.rows.length - row); i++) {
        for (let j = 0; j < cell.colSpan; j++) (isTaken[row + i] ??= [])[col + j] = true;
      }
      const format = readFormat(cell, classes);
      const { value, number } = readValue(cell, locale);
      (cells[row] ??= [])[col] = value;
      (formats[row] ??= [])[col] = number || format.number ? { ...format, number: number ?? format.number } : format;
      col += cell.colSpan;
    }
  });
  const width = Math.max(0, ...isTaken.map(({ length }) => length));
  if (width === 0) return undefined;
  const size = { length: width };
  return {
    rows: isTaken.map(() => ''),
    cols: Array.from(size, () => ''),
    cells: isTaken.map((_, row) => Array.from(size, (_col, col) => cells[row]?.[col])),
    formats: isTaken.map((_, row) => Array.from(size, (_col, col) => formats[row]?.[col] ?? {})),
  };
}

function readValue(cell: HTMLTableCellElement, locale: string): { value?: SpreadsheetValue; number?: string } {
  const text = readText(cell);
  const google = readGoogleValue(cell.getAttribute('data-sheets-value'));
  if (google !== undefined) return { value: typeof google === 'string' ? toText(google) : google };
  const excel = Number(cell.getAttribute('x:num') || NaN);
  if (!Number.isNaN(excel)) return { value: excel };
  if (text.startsWith('=') || text.startsWith("'")) return { value: toText(text) };
  return parseInput(text, locale) ?? {};
}

/** Google Sheets adds exact values: `{"1":3,"3":4.5}` is a number, 2 stands for a text and 4 for a boolean. */
function readGoogleValue(json: string | null): SpreadsheetValue | undefined {
  if (!json) return undefined;
  try {
    const value: { [key: string]: unknown } = JSON.parse(json);
    if (value['1'] === 3 && typeof value['3'] === 'number') return value['3'];
    if (value['1'] === 4) return value['4'] === 1;
    return value['1'] === 2 && typeof value['2'] === 'string' ? value['2'] : undefined;
  } catch {
    return undefined;
  }
}

function readText(node: Node): string {
  let text = '';
  for (const child of node.childNodes) {
    if (child.nodeName === 'BR') text += '\n';
    // Line breaks in the source are spaces, and Excel indents its source.
    else text += child.nodeType === Node.TEXT_NODE ? child.textContent!.replace(/[ \t\r\n]+/g, ' ') : readText(child);
  }
  return node.nodeName === 'TD' || node.nodeName === 'TH' ? text.replace(/\u00a0/g, ' ').trim() : text;
}

interface CellStyle {
  readonly style: CSSStyleDeclaration;
  /** Excel's own property, which browsers leave out. */
  readonly number?: string;
}

/** The classes that Excel describes in front of its table. */
function readClasses(page: Document): Map<string, CellStyle> {
  const classes = new Map<string, CellStyle>();
  for (const { textContent } of page.querySelectorAll('style')) {
    for (const [, name, body] of (textContent ?? '').matchAll(/\.([\w-]+)\s*\{([^}]*)\}/g)) {
      const { style } = document.createElement('td');
      style.cssText = body;
      const number = /mso-number-format:\s*(?:"((?:[^"\\]|\\.)*)"|([^;]+))/.exec(body);
      classes.set(name, { style, number: (number?.[1] ?? number?.[2])?.replace(/\\(.)/g, '$1') });
    }
  }
  return classes;
}

function readFormat(cell: HTMLTableCellElement, classes: ReadonlyMap<string, CellStyle>): Partial<SpreadsheetFormat> {
  const styles: CellStyle[] = [{ style: cell.style }];
  for (const name of cell.classList) styles.push(...(classes.has(name) ? [classes.get(name)!] : []));
  const only = cell.childElementCount === 1 ? (cell.firstElementChild as HTMLElement) : undefined;
  if (only?.style) styles.push({ style: only.style });
  const get = (read: (style: CSSStyleDeclaration) => string) => styles.map(({ style }) => read(style)).find(Boolean) ?? '';
  const weight = get(style => style.fontWeight);
  const line = get(style => style.textDecorationLine || style.textDecoration);
  const align = get(style => style.textAlign) || cell.align;
  const color = readColor(get(style => style.color));
  const fill = readColor(get(style => style.backgroundColor)) ?? readColor(cell.getAttribute('bgcolor') ?? '');
  const sides = { t: 'Top', r: 'Right', b: 'Bottom', l: 'Left' } as const;
  const border = (Object.keys(sides) as (keyof typeof sides)[])
    .filter(side => /solid|dashed|dotted|double/.test(get(style => style[`border${sides[side]}Style`])))
    .join('');
  const number = readFileFormat(readGoogleFormat(cell.getAttribute('data-sheets-numberformat')) ?? styles.find(({ number }) => number)?.number ?? '');
  const format: { -readonly [P in keyof SpreadsheetFormat]?: SpreadsheetFormat[P] } = {};
  if (weight === 'bold' || Number(weight) >= 600 || only?.matches('b, strong') || (!weight && cell.matches('th'))) format.bold = true;
  if (get(style => style.fontStyle) === 'italic' || only?.matches('i, em')) format.italic = true;
  if (line.includes('underline')) format.underline = true;
  if (line.includes('line-through')) format.strike = true;
  // Black on white is how every table looks.
  if (color && color !== '#000000') format.color = color;
  if (fill && fill !== '#ffffff') format.fill = fill;
  if (align === 'left' || align === 'center' || align === 'right') format.align = align;
  if (border) format.border = border;
  if (number) format.number = number;
  return format;
}

function readGoogleFormat(json: string | null): string | undefined {
  try {
    const pattern: unknown = json ? JSON.parse(json)['2'] : undefined;
    return typeof pattern === 'string' ? pattern : undefined;
  } catch {
    return undefined;
  }
}

function readColor(color: string): string | undefined {
  const [, red, green, blue, alpha] = /^rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)$/.exec(color) ?? [];
  if (red !== undefined && alpha !== '0') return `#${[red, green, blue].map(value => Number(value).toString(16).padStart(2, '0')).join('')}`;
  return /^#[0-9a-f]{6}$/i.test(color) ? color.toLowerCase() : { black: '#000000', white: '#ffffff', red: '#ff0000' }[color];
}

const CURRENCY_SIGNS: { readonly [sign: string]: string } = { '€': 'EUR', '$': 'USD', '£': 'GBP', '¥': 'JPY', 'zł': 'PLN', 'CHF': 'CHF' };

/** Turns a number format of Excel or Google Sheets, such as `#,##0.00 €`, into one of ours. */
export function readFileFormat(pattern: string): string | undefined {
  const [first] = pattern.split(';');
  const digits = Math.min(/0[.](0+)/.exec(first)?.[1].length ?? 0, 9);
  if (/^(?:Short Date|Long Date|Medium Date)$/.test(first)) return 'date';
  const letters = first.replace(/"[^"]*"|\[[^\]]*\]|\\./g, '');
  if (/y/i.test(letters) && /m/i.test(letters)) return /h/i.test(letters) ? 'datetime' : 'date';
  if (/h+:m+/i.test(letters)) return 'time';
  if (/%\s*$/.test(first)) return `percent:${digits}`;
  const sign = Object.keys(CURRENCY_SIGNS).find(name => first.includes(name));
  if (sign) return `currency:${CURRENCY_SIGNS[sign]}:${digits}`;
  return /^(?:#,##)?0(?:\.0+)?_?\)?$/.test(first) ? `number:${digits}` : undefined;
}

// ── Texts and files ──

export interface TextTable {
  readonly rows: readonly (readonly string[])[];
  /** The notation of its numbers and dates. */
  readonly locale: string;
}

/** Reads pasted text: cells from a spreadsheet, CSV, or one cell per line. */
export function readTextTable(text: string, locale: string): TextTable {
  if (text.includes('\t')) return { rows: readCsv(text, '\t'), locale };
  const separator = findSeparator(text);
  const rows = readCsv(text, separator);
  const isCsv = rows.length > 1 && rows[0].length > 1 && rows.every(({ length }) => length === rows[0].length) && !text.includes(`${separator} `);
  return isCsv ? { rows, locale: findLocale(rows, separator, locale) } : { rows: text.replace(/\r?\n$/, '').split(/\r?\n/).map(line => [line]), locale };
}

/** Reads a CSV file in the encodings that Excel writes. `undefined` if it isn't a text. */
export function readCsvFile(bytes: Uint8Array, locale: string): TextTable | undefined {
  const text = decode(bytes);
  if (text.includes('\0')) return undefined;
  const separator = findSeparator(text);
  const rows = readCsv(text, separator);
  return rows.length > 0 ? { rows, locale: findLocale(rows, separator, locale) } : undefined;
}

function decode(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/** Finds out whether the numbers have a decimal comma, and keeps the person's language if it fits. */
function findLocale(rows: readonly (readonly string[])[], separator: string, locale: string): string {
  const fields = rows.slice(0, 200).flat();
  const commas = fields.filter(field => /^-?\d+(?:\.\d{3})*,\d+\s?[€%]?$/.test(field)).length;
  const points = fields.filter(field => /^-?\d+(?:,\d{3})*\.\d+\s?[€%]?$/.test(field)).length;
  const hasComma = commas === points ? separator === ';' : commas > points;
  if (commas + points === 0 || (separators(locale).decimal === ',') === hasComma) return locale;
  return hasComma ? 'de' : 'en';
}
