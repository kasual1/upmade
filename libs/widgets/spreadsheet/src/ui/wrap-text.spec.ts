import { setFontFamily } from '../text-width';
import { wrapText } from './wrap-text';

// Without a canvas, each character is 7.15 px wide.
const width = (characters: number) => characters * 7.15 + 1;

describe('wrapText', () => {
  it('breaks lines after spaces and hyphens', () => {
    expect(wrapText('one two three', width(7), {})).toEqual(['one two', 'three']);
    expect(wrapText('well-known', width(6), {})).toEqual(['well-', 'known']);
    expect(wrapText('one   two', width(5), {})).toEqual(['one', 'two']);
  });

  it('breaks words that are wider than the cell', () => {
    expect(wrapText('incomprehensible', width(6), {})).toEqual(['incomp', 'rehens', 'ible']);
    expect(wrapText('ab', 1, {})).toEqual(['a', 'b']);
  });

  it('keeps the line breaks of the text', () => {
    expect(wrapText('a\n\nb', Infinity, {})).toEqual(['a', '', 'b']);
  });

  it('measures again with another font', () => {
    const lines = wrapText('same text', width(5), {});
    expect(wrapText('same text', width(5), {})).toBe(lines);
    setFontFamily('serif');
    expect(wrapText('same text', width(5), {})).not.toBe(lines);
  });
});
