import writeExcelFile, { type CellObject } from 'write-excel-file/universal-single-thread';
import type { ExportCell, ExportSheet } from '../export';
import type { SpreadsheetFormat } from '../types';
import { parseNumberFormat } from '../values';

/** Excel's width of a digit, and the pixels around the text of a cell. */
const DIGIT_WIDTH = 7;
const PADDING = 5;
const POINTS_PER_PIXEL = 0.75;
/** At most this long in Excel. */
const MAX_FORMULA_LENGTH = 8_192;

/** Functions that came after the file format. Without the prefix, Excel shows #NAME?. */
const LATER_FUNCTIONS = new Set(
  `ACOT ACOTH AGGREGATE ARABIC ARRAYTOTEXT BASE BETA.DIST BETA.INV BINOM.DIST BINOM.DIST.RANGE BINOM.INV BITAND BITLSHIFT
BITOR BITRSHIFT BITXOR CEILING.MATH CEILING.PRECISE CHISQ.DIST CHISQ.DIST.RT CHISQ.INV CHISQ.INV.RT CHISQ.TEST COMBINA
CHOOSECOLS CHOOSEROWS CONCAT CONFIDENCE.NORM CONFIDENCE.T COT COTH COVARIANCE.P COVARIANCE.S CSC CSCH DAYS DECIMAL DROP
ENCODEURL ERF.PRECISE ERFC.PRECISE EXPAND EXPON.DIST F.DIST F.DIST.RT F.INV F.INV.RT F.TEST FLOOR.MATH FLOOR.PRECISE
FORECAST.LINEAR FORMULATEXT GAMMA GAMMA.DIST GAMMA.INV GAMMALN.PRECISE GAUSS HSTACK HYPGEOM.DIST IFNA IFS IMCOSH IMCOT IMCSC
IMCSCH IMSEC IMSECH IMSINH IMTAN ISFORMULA ISOWEEKNUM LOGNORM.DIST LOGNORM.INV MAXIFS MINIFS MODE.MULT MODE.SNGL MUNIT
NEGBINOM.DIST NORM.DIST NORM.INV NORM.S.DIST NORM.S.INV NUMBERVALUE PDURATION PERCENTILE.EXC PERCENTILE.INC
PERCENTRANK.EXC PERCENTRANK.INC PERMUTATIONA PHI POISSON.DIST QUARTILE.EXC QUARTILE.INC RANDARRAY RANK.AVG RANK.EQ
REGEXEXTRACT REGEXREPLACE REGEXTEST RRI SEC SECH SEQUENCE SHEET SHEETS SKEW.P SORTBY STDEV.P STDEV.S SWITCH T.DIST
T.DIST.2T T.DIST.RT T.INV T.INV.2T T.TEST TAKE TEXTAFTER TEXTBEFORE TEXTJOIN TEXTSPLIT TOCOL TOROW UNICHAR UNICODE UNIQUE
VALUETOTEXT VAR.P VAR.S VSTACK WEIBULL.DIST WRAPCOLS WRAPROWS XLOOKUP XMATCH XOR Z.TEST`.split(/\s+/),
);
/** In the file, the names inside these formulas and the references to spilled ranges look different. */
const NOT_PORTABLE = /"(?:[^"]|"")*"|\b(?:LET|LAMBDA|MAP|REDUCE|SCAN|BYROW|BYCOL|MAKEARRAY|ISOMITTED)(?=\()|[A-Z]\$?\d+#/gi;
const FUNCTION = /"(?:[^"]|"")*"|(?<![A-Z\d_.])[A-Z][A-Z\d.]*(?=\()/gi;

/** Writes an XLSX file with values, formulas with their results, formats and sizes. */
export function writeXlsx({ locale, rows, widths, heights, frozenRows, frozenCols }: ExportSheet): Promise<Blob> {
  const cells = rows.map((line, row) => {
    const height = heights[row];
    const written = line.map(cell => cell && toCell(cell, locale));
    if (height !== undefined) written[0] = { ...written[0], height: height * POINTS_PER_PIXEL };
    return written;
  });
  return writeExcelFile(
    cells,
    {
      columns: widths.map(width => ({ width: Math.max(0, Math.round(((width - PADDING) / DIGIT_WIDTH) * 100) / 100) })),
      stickyRowsCount: frozenRows || undefined,
      stickyColumnsCount: frozenCols || undefined,
    },
    { fontFamily: 'Calibri', fontSize: 11 },
  ).toBlob();
}

function toCell({ value, formula, format }: ExportCell, locale: string): CellObject {
  const isError = typeof value === 'object' && value !== null;
  const result = isError ? undefined : (value ?? undefined);
  const portable = formula === undefined ? undefined : toFileFormula(formula);
  return {
    ...toStyle(format),
    ...(typeof value === 'number' && format.number ? { format: toFileFormat(format.number, locale) } : {}),
    ...(typeof value === 'string' && value.includes('\n') ? { wrap: true } : {}),
    // Excel computes what has no result when it opens the file.
    ...(portable === undefined
      ? { value: isError ? value.error : result, type: typeOf(isError ? value.error : result) }
      : { formula: portable, value: result, type: typeOf(result) }),
  } as CellObject;
}

function typeOf(value: unknown): StringConstructor | NumberConstructor | BooleanConstructor {
  return typeof value === 'number' ? Number : typeof value === 'boolean' ? Boolean : String;
}

function toStyle({ bold, italic, underline, strike, color, fill, align, wrap, border = '' }: Partial<SpreadsheetFormat>): CellObject {
  const line = (side: string) => (border.includes(side) ? ('thin' as const) : undefined);
  const style = {
    fontWeight: bold ? 'bold' : undefined,
    fontStyle: italic ? 'italic' : undefined,
    textDecoration: underline || strike ? { underline: underline || undefined, strikethrough: strike || undefined } : undefined,
    textColor: color || undefined,
    backgroundColor: fill || undefined,
    align: align || undefined,
    wrap: wrap || undefined,
    topBorderStyle: line('t'),
    rightBorderStyle: line('r'),
    bottomBorderStyle: line('b'),
    leftBorderStyle: line('l'),
  };
  return Object.fromEntries(Object.entries(style).filter(([, value]) => value !== undefined)) as CellObject;
}

/** The formula as the file stores it, or `undefined` if Excel would read it differently. */
function toFileFormula(formula: string): string | undefined {
  const isPortable = [...formula.matchAll(NOT_PORTABLE)].every(([match]) => match.startsWith('"'));
  const written = formula.replace(FUNCTION, name => {
    const upper = name.toUpperCase();
    if (upper === 'FILTER' || upper === 'SORT') return `_xlfn._xlws.${upper}`;
    return LATER_FUNCTIONS.has(upper) ? `_xlfn.${upper}` : name;
  });
  return isPortable && written.length <= MAX_FORMULA_LENGTH ? written : undefined;
}

/** Turns e.g. `currency:EUR` into `#,##0.00 [$€]`. Excel shows the separators of its own language. */
export function toFileFormat(number: string, locale: string): string {
  const format = parseNumberFormat(number);
  switch (format?.kind) {
    case 'number':
      return `#,##0${fraction(format.digits ?? 2)}`;
    case 'percent':
      return `0${fraction(format.digits ?? 0)}%`;
    case 'currency': {
      const options = { style: 'currency', currency: format.currency } as const;
      const digits = format.digits ?? new Intl.NumberFormat(locale, options).resolvedOptions().maximumFractionDigits ?? 2;
      const parts = new Intl.NumberFormat(locale, options).formatToParts(1);
      return parts
        .map(({ type, value }) => (type === 'integer' ? `#,##0${fraction(digits)}` : type === 'currency' ? `[$${value}]` : type === 'literal' ? ' ' : ''))
        .join('');
    }
    case 'date':
      return datePattern(locale);
    case 'datetime':
      return `${datePattern(locale)} ${timePattern(locale)}`;
    case 'time':
      return timePattern(locale);
    default:
      return 'General';
  }
}

function fraction(digits: number): string {
  return digits > 0 ? `.${'0'.repeat(digits)}` : '';
}

function datePattern(locale: string): string {
  const parts = new Intl.DateTimeFormat(locale, { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'UTC' }).formatToParts(0);
  const patterns: { [type: string]: string } = { year: 'yyyy', month: 'mm', day: 'dd' };
  return parts.map(({ type, value }) => patterns[type] ?? value).join('');
}

function timePattern(locale: string): string {
  return new Intl.DateTimeFormat(locale, { hour: '2-digit' }).resolvedOptions().hour12 ? 'hh:mm AM/PM' : 'hh:mm';
}
