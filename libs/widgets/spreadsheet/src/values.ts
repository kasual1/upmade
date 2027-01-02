import type { SpreadsheetValue } from './types';

/** What a number format can be, apart from its digits or currency. */
export type NumberFormatKind = 'number' | 'currency' | 'percent' | 'date' | 'datetime' | 'time';

export interface NumberFormat {
  readonly kind: NumberFormatKind;
  readonly currency?: string;
  /** Digits after the decimal separator. */
  readonly digits?: number;
}

/** Something a person typed, ready to be stored. Formulas are still in A1 form. */
export interface ParsedInput {
  readonly value: SpreadsheetValue;
  /** The number format that the input implies, e.g. `percent:0` for `5%`. */
  readonly number?: string;
}

const MS_PER_DAY = 86_400_000;
/** 30 December 1899, where spreadsheets start counting days. */
const DAY_ZERO = Date.UTC(1899, 11, 30);
const SYMBOLS: { readonly [symbol: string]: string } = { '€': 'EUR', '$': 'USD', '£': 'GBP', '¥': 'JPY', '₹': 'INR', '₩': 'KRW', 'zł': 'PLN', 'CHF': 'CHF' };
/** More digits than a number can hold exactly, such as a card number. */
const MAX_DIGITS = 15;
const MAX_GENERAL_DIGITS = 10;

const NUMBER_FORMAT = /^(?:(number|percent)(?::(\d))?|currency:([A-Z]{3})(?::(\d))?|(date|datetime|time))$/;

/** Reads a stored number format. `undefined` if it isn't one. */
export function parseNumberFormat(text: string): NumberFormat | undefined {
  const match = NUMBER_FORMAT.exec(text);
  if (!match) return undefined;
  const [, kind, digits, currency, currencyDigits, dateKind] = match;
  if (currency) return { kind: 'currency', currency, digits: currencyDigits === undefined ? undefined : Number(currencyDigits) };
  return { kind: (kind ?? dateKind) as NumberFormatKind, digits: digits === undefined ? undefined : Number(digits) };
}

/** Reads what a person typed, in the notation of their language. `undefined` stands for an empty cell. */
export function parseInput(text: string, locale = 'en'): ParsedInput | undefined {
  if (text === '') return undefined;
  if (text.startsWith("'")) return { value: toText(text.slice(1)) };
  if (text.startsWith('=') && text.trim().length > 1) return { value: text.trimEnd() };
  const trimmed = text.trim();
  if (/^(true|false)$/i.test(trimmed)) return { value: trimmed.toLowerCase() === 'true' };
  return parseNumber(trimmed, locale) ?? parseDate(trimmed, locale) ?? { value: toText(text) };
}

/** The stored form of a text, which must not be taken for a formula. */
export function toText(text: string): string {
  return text.startsWith('=') || text.startsWith("'") ? `'${text}` : text;
}

/** The text in a cell without the sign that marks it as text. */
export function fromText(value: string): string {
  return value.startsWith("'") ? value.slice(1) : value;
}

/** How a value looks in a cell. */
export function formatValue(value: string | number | boolean, number: string | undefined, locale = 'en'): string {
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  if (typeof value === 'string') return value;
  const format = number ? parseNumberFormat(number) : undefined;
  switch (format?.kind) {
    case 'number':
      return numberFormatter(locale, { minimumFractionDigits: format.digits ?? 2, maximumFractionDigits: format.digits ?? 2 }).format(value);
    case 'percent':
      return numberFormatter(locale, { style: 'percent', minimumFractionDigits: format.digits ?? 0, maximumFractionDigits: format.digits ?? 0 }).format(value);
    case 'currency': {
      const digits = format.digits === undefined ? {} : { minimumFractionDigits: format.digits, maximumFractionDigits: format.digits };
      return numberFormatter(locale, { style: 'currency', currency: format.currency, ...digits }).format(value);
    }
    case 'date':
    case 'datetime':
    case 'time':
      return formatDate(value, format.kind, locale) ?? formatGeneral(value, locale);
    default:
      return formatGeneral(value, locale);
  }
}

/** What an editor shows for a value. Typing it again gives the same value. Formulas must already be in A1 form. */
export function toInputText(value: SpreadsheetValue, number: string | undefined, locale = 'en'): string {
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  if (typeof value === 'string') {
    if (value.startsWith('=') || value.startsWith("'")) return value;
    const parsed = parseInput(value, locale);
    return parsed && parsed.value === value ? value : `'${value}`;
  }
  const format = number ? parseNumberFormat(number) : undefined;
  if (format?.kind === 'percent') {
    return `${plainNumber(Number((value * 100).toPrecision(MAX_DIGITS)), locale)}%`;
  }
  if (format?.kind === 'date' || format?.kind === 'datetime' || format?.kind === 'time') {
    const text = isoDate(value, format.kind);
    if (text !== undefined && parseInput(text, locale)?.value === value) return text;
  }
  return plainNumber(value, locale);
}

function plainNumber(value: number, locale: string): string {
  return String(value).replace('.', separators(locale).decimal);
}

function formatGeneral(value: number, locale: string): string {
  const size = Math.abs(value);
  if (size !== 0 && (size >= 1e15 || size < 1e-9)) {
    return numberFormatter(locale, { notation: 'scientific', maximumFractionDigits: 5 }).format(value);
  }
  return numberFormatter(locale, { useGrouping: false, maximumSignificantDigits: Math.max(MAX_GENERAL_DIGITS, Math.ceil(Math.log10(size + 1))) }).format(value);
}

// ── Numbers ──

const formatters = new Map<string, Intl.NumberFormat>();

/** Creating a formatter takes longer than using it. */
export function numberFormatter(locale: string, options: Intl.NumberFormatOptions): Intl.NumberFormat {
  const key = locale + JSON.stringify(options);
  let formatter = formatters.get(key);
  if (!formatter) formatters.set(key, (formatter = new Intl.NumberFormat(locale, options)));
  return formatter;
}

const separatorCache = new Map<string, { decimal: string; group: string }>();

/** How a language writes numbers. */
export function separators(locale: string): { decimal: string; group: string } {
  let found = separatorCache.get(locale);
  if (!found) {
    const parts = new Intl.NumberFormat(locale, { useGrouping: true }).formatToParts(1_234_567.8);
    const part = (type: string) => parts.find(({ type: t }) => t === type)?.value ?? '';
    separatorCache.set(locale, (found = { decimal: part('decimal') || '.', group: part('group') || ',' }));
  }
  return found;
}

const CURRENCIES = Object.entries(SYMBOLS).flat().map(name => name.replace('$', '\\$')).join('|');
const NUMBER = new RegExp(`^([+-]?)\\s*(${CURRENCIES})?\\s*([+-]?)([\\d.,'’\\s]*\\d[.,]?(?:e[+-]?\\d+)?)\\s*(${CURRENCIES}|%)?$`, 'i');

function parseNumber(text: string, locale: string): ParsedInput | undefined {
  const match = NUMBER.exec(text);
  if (!match) return undefined;
  const [, sign, before, innerSign, digits, after] = match;
  const plain = plainDigits(digits, locale);
  if (plain === undefined || (sign && innerSign) || (before && after)) return undefined;
  const mantissa = plain.split(/e/i)[0];
  const unit = (before ?? after)?.toUpperCase();
  // Postcodes, phone and card numbers are texts that consist of digits.
  if (!unit && (/^0\d/.test(mantissa) || mantissa.replace(/\D|^0+/g, '').length > MAX_DIGITS)) return undefined;
  const value = Number((sign || innerSign) + plain) + 0;
  if (!Number.isFinite(value)) return undefined;
  if (unit === '%') {
    const digitsAfterPoint = mantissa.split('.')[1]?.length ?? 0;
    return { value: Number((value / 100).toPrecision(MAX_DIGITS)), number: `percent:${Math.min(digitsAfterPoint, 9)}` };
  }
  return unit ? { value, number: `currency:${SYMBOLS[unit] ?? SYMBOLS[unit.toLowerCase()] ?? unit}` } : { value };
}

/** Turns digits with the separators of a language into a form that `Number()` reads. */
function plainDigits(digits: string, locale: string): string | undefined {
  if (/^(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(digits) && separators(locale).decimal === '.') return digits;
  const { decimal, group } = separators(locale);
  const [mantissa, ...exponent] = digits.split(/(?=e)/i);
  const [whole, fraction, ...rest] = mantissa.split(decimal);
  if (rest.length || (fraction !== undefined && !/^\d*$/.test(fraction))) return undefined;
  const spaced = whole.replace(/[\s\u00a0\u202f]/g, ' ');
  const separator = /^\s$/.test(group) ? ' ' : group;
  const groups = spaced.split(separator);
  const isGrouped = groups.length > 1 && /^\d{1,3}$/.test(groups[0]) && groups.slice(1).every(part => /^\d{3}$/.test(part));
  if (isGrouped || /^\d*$/.test(spaced)) {
    const plain = groups.join('') + (fraction ? `.${fraction}` : '');
    return plain === '' ? undefined : plain + exponent.join('');
  }
  // A point always works where it can't be a group separator, as in "1.5" with a decimal comma.
  return /^\d+\.\d+(?:e[+-]?\d+)?$/i.test(digits) ? digits : undefined;
}

// ── Dates ──

function parseDate(text: string, locale: string): ParsedInput | undefined {
  const time = /^(?:(.+?)[T\s]+)?(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(text);
  const dateText = time ? time[1] : text;
  const day = dateText === undefined ? 0 : parseDay(dateText, locale);
  if (day === undefined) return undefined;
  if (!time) return { value: day, number: 'date' };
  const [hours, minutes, seconds] = [Number(time[2]), Number(time[3]), Number(time[4] ?? 0)];
  if (hours > 23 || minutes > 59 || seconds > 59) return undefined;
  const fraction = (hours * 3600 + minutes * 60 + seconds) / 86_400;
  return { value: day + fraction, number: dateText === undefined ? 'time' : 'datetime' };
}

function parseDay(text: string, locale: string): number | undefined {
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
  if (iso) return toDay(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const local = /^(\d{1,4})([./-])\s?(\d{1,2})\2\s?(\d{1,4})$/.exec(text);
  if (!local) return undefined;
  const { order, separator } = dateNotation(locale);
  // "1.2.34" is a version number where dates aren't written with points.
  if (local[2] === '.' && separator !== '.') return undefined;
  const numbers = [Number(local[1]), Number(local[3]), Number(local[4])];
  const yearText = [local[1], local[3], local[4]][order.indexOf('year')];
  if (yearText.length !== 2 && yearText.length !== 4) return undefined;
  const year = numbers[order.indexOf('year')];
  const century = yearText.length === 4 ? 0 : year < 50 ? 2000 : 1900;
  return toDay(century + year, numbers[order.indexOf('month')], numbers[order.indexOf('day')]);
}

const dateNotations = new Map<string, { order: string[]; separator: string }>();

/** How a language writes dates, e.g. `['day', 'month', 'year']` with points. */
function dateNotation(locale: string): { order: string[]; separator: string } {
  let notation = dateNotations.get(locale);
  if (!notation) {
    const parts = new Intl.DateTimeFormat(locale, { timeZone: 'UTC' }).formatToParts(0);
    const order = parts.map(({ type }) => type as string).filter(type => type === 'day' || type === 'month' || type === 'year');
    const separator = parts.find(({ type }) => type === 'literal')?.value.trim() ?? '';
    dateNotations.set(locale, (notation = { order, separator }));
  }
  return notation;
}

/** The number of a day, or `undefined` if there is no such day. Spreadsheets count wrongly before March 1900. */
function toDay(year: number, month: number, day: number): number | undefined {
  const time = Date.UTC(year, month - 1, day);
  const date = new Date(time);
  if (year < 1900 || year > 9999 || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return undefined;
  const number = Math.round((time - DAY_ZERO) / MS_PER_DAY);
  return number > 60 ? number : undefined;
}

function toDate(value: number): Date | undefined {
  // Rounded to seconds: a third of a day isn't exact.
  const date = new Date(DAY_ZERO + Math.round(value * 86_400) * 1000);
  return value < 0 || !(date.getTime() < Date.UTC(10_000, 0)) ? undefined : date;
}

const DATE_OPTIONS: { readonly [K in 'date' | 'datetime' | 'time']: Intl.DateTimeFormatOptions } = {
  date: { year: 'numeric', month: '2-digit', day: '2-digit' },
  datetime: { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' },
  time: { hour: '2-digit', minute: '2-digit' },
};
const dateFormatters = new Map<string, Intl.DateTimeFormat>();

function formatDate(value: number, kind: 'date' | 'datetime' | 'time', locale: string): string | undefined {
  const date = toDate(value);
  if (!date) return undefined;
  const key = `${locale}:${kind}`;
  let formatter = dateFormatters.get(key);
  if (!formatter) dateFormatters.set(key, (formatter = new Intl.DateTimeFormat(locale, { ...DATE_OPTIONS[kind], timeZone: 'UTC' })));
  return formatter.format(date);
}

/** `2026-03-01`, `2026-03-01 14:30` or `14:30`, with seconds if there are any. */
export function isoDate(value: number, kind: 'date' | 'datetime' | 'time'): string | undefined {
  const iso = toDate(value)?.toISOString();
  if (!iso) return undefined;
  const day = iso.slice(0, 10);
  const time = iso.slice(17, 19) === '00' ? iso.slice(11, 16) : iso.slice(11, 19);
  return kind === 'date' ? day : kind === 'time' ? time : `${day} ${time}`;
}
