import { getLocalFunctions } from './local-functions';
import { separators } from './values';

/*
 * Formulas are stored in English notation. Where the decimal separator is a comma, people write them the way
 * spreadsheets do there:
 *
 *   =ROUND(A1*1.5,2)     =ROUND(A1*1,5;2)
 *   ={1,2;3,4}           ={1\2;3\4}
 */

const TEXT = `"(?:[^"]|"")*"?|'(?:[^']|'')*'`;
const START = String.raw`(?<![\p{L}\d_.$#])`;
const TYPED = new RegExp(String.raw`${TEXT}|${START}(?:\d+(?:[.,]\d+)?|(?<=[=(;+\-*/^&<>{\\\s])[.,]\d+)|${START}[\p{L}_][\p{L}\d_.]*(?=\()|[{};,\\]`, 'gu');
const STORED = new RegExp(String.raw`${TEXT}|${START}(?:\d+(?:\.\d+)?|\.\d+)|[{},]`, 'gu');

/** Turns a formula as it was typed into English notation. Takes English notation too, as far as it is clear. */
export function fromLocalFormula(text: string, locale: string): string {
  const hasComma = separators(locale).decimal === ',';
  const functions = getLocalFunctions(locale);
  let isArray = false;
  return text.replace(TYPED, match => {
    switch (match[0]) {
      case '{':
      case '}':
        isArray = match === '{';
        return match;
      case ';':
        return isArray ? ';' : ',';
      case '\\':
        return hasComma ? ',' : match;
      case '"':
      case "'":
        return match;
    }
    if (/\d$/.test(match)) return hasComma ? match.replace(',', '.') : match;
    return match === ',' ? match : (functions.get(match.toUpperCase()) ?? match.toUpperCase());
  });
}

/** Turns a formula in English notation into the one that people in a language expect. */
export function toLocalFormula(text: string, locale: string): string {
  if (separators(locale).decimal !== ',') return text;
  let isArray = false;
  return text.replace(STORED, match => {
    if (match === '{' || match === '}') isArray = match === '{';
    else if (match === ',') return isArray ? '\\' : ';';
    else if (/^[\d.]+$/.test(match)) return match.replace('.', ',');
    return match;
  });
}
