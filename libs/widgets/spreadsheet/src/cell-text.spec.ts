import { fitNumber, getCellText } from './cell-text';

describe('getCellText', () => {
  it('shows results in the notation of the language', () => {
    expect(getCellText(1234.5, 'number:2', 'de')).toEqual({ text: '1.234,50', kind: 'number' });
    expect(getCellText('text', undefined, 'en')).toEqual({ text: 'text', kind: 'text' });
    expect(getCellText({ error: '#REF!' }, undefined, 'en')).toEqual({ text: '#REF!', kind: 'error' });
    expect(getCellText(true, undefined, 'en')).toMatchObject({ kind: 'boolean' });
  });

  it('tells empty cells from formulas without a result yet', () => {
    expect(getCellText(null, undefined, 'en')).toBeUndefined();
    expect(getCellText('', undefined, 'en')).toBeUndefined();
    expect(getCellText(undefined, undefined, 'en')).toEqual({ text: '…', kind: 'pending' });
  });
});

describe('fitNumber', () => {
  const fit = (value: number, width: number, number?: string) => fitNumber(String(value), value, number, 'en', width, text => text.length);

  it('leaves out digits behind the separator, never others', () => {
    expect(fit(3.14159, 10)).toBe('3.14159');
    expect(fit(3.14159, 4)).toBe('3.14');
    expect(fit(123456.789, 7)).toBe('123457');
    expect(fit(123456, 4)).toBe('####');
  });

  it('keeps the digits of a number format', () => {
    expect(fit(3.14, 3, 'number:2')).toBe('###');
  });
});
