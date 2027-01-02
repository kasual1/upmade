import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FONT_FILES, fontOf, readFontCoverage, toFontText } from './fonts';
import type { DocumentFont } from './types';

const readFont = (font: DocumentFont) => readFileSync(join(__dirname, '..', FONT_FILES[font]));

it('picks the file for a style', () => {
  expect(fontOf({})).toBe('sans-regular');
  expect(fontOf({ fontFamily: 'serif', bold: true })).toBe('serif-bold');
  expect(fontOf({ fontFamily: 'mono', bold: true, italic: true })).toBe('mono-bold-italic');
});

describe.each(Object.keys(FONT_FILES) as DocumentFont[])('the font %s', font => {
  const supports = readFontCoverage(readFont(font));
  const findMissing = (text: string) => Array.from(text).filter(character => !supports(character.codePointAt(0)!));

  it.each([
    ['Western Europe', 'ÄÖÜäöüß ÀÂÇÉÈÊËÎÏÔŒÙÛŸ àâçéèêëîïôœùûÿ ÁÍÓÚÑ áíóúñ ÅØÆ åøæ ÐÞ ðþ'],
    ['Central Europe', 'ĄĆĘŁŃÓŚŹŻ ąćęłńóśźż ČĎĚŇŘŠŤŮŽ čďěňřšťůž ĽĹŔ ľĺŕ ŐŰ őű'],
    ['Turkish, Romanian and Baltic', 'İıĞğŞş ȘșȚțĂă ĀĒĢĪĶĻŅŪ āēģīķļņū ĖŲ ėų'],
    ['Greek', 'ΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩ αβγδεζηθικλμνξοπρσςτυφχψω ΆΈΉΊΌΎΏ άέήίόύώ ϊϋΐΰ'],
    ['Cyrillic', 'АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ абвгдеёжзийклмнопрстуфхцчшщъыьэюя ІЇЄҐ іїєґ ЂЉЊЋЏ ђљњћџ'],
    ['punctuation and signs', '.,;:!?…–—-„“”‚‘’«»‹›()[]{}/\\|@#&*§%‰°©®™ €£¥$¢ +−×÷=<> ½¼¾ ¹²³ № •·'],
  ])('covers %s', (_, text) => {
    expect(findMissing(text)).toEqual([]);
  });

  it('lacks emoji, so that they are reported', () => {
    expect(findMissing('😀⚡漢')).toHaveLength(3);
  });
});

describe('toFontText', () => {
  const supports = (codePoint: number) => 'aäx\u0301 '.includes(String.fromCodePoint(codePoint));

  it('joins accents with their letter if the font has it', () => {
    expect(toFontText('a\u0308', supports)).toBe('ä');
    expect(toFontText('x\u0301', supports)).toBe('x\u0301');
    expect(toFontText('á', supports)).toBe('a\u0301');
  });

  it('drops invisible characters', () => {
    expect(toFontText('a\u00ada\u200ba', supports)).toBe('aaa');
  });

  it('returns null if a character is missing', () => {
    expect(toFontText('ab', supports)).toBeNull();
  });
});
