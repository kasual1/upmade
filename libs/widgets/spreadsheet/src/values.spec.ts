import { formatValue, parseInput, parseNumberFormat, toInputText } from './values';

describe('parseInput', () => {
  it.each([
    ['5', { value: 5 }],
    [' -0.5 ', { value: -0.5 }],
    ['+7', { value: 7 }],
    ['.5', { value: 0.5 }],
    ['-0', { value: 0 }],
    ['1,234.5', { value: 1234.5 }],
    ['1e3', { value: 1000 }],
    ['5%', { value: 0.05, number: 'percent:0' }],
    ['12.5 %', { value: 0.125, number: 'percent:1' }],
    ['$5.50', { value: 5.5, number: 'currency:USD' }],
    ['-$5', { value: -5, number: 'currency:USD' }],
    ['$-5', { value: -5, number: 'currency:USD' }],
    ['950 €', { value: 950, number: 'currency:EUR' }],
    ['EUR 950', { value: 950, number: 'currency:EUR' }],
    ['12 zł', { value: 12, number: 'currency:PLN' }],
    ['true', { value: true }],
    ['FALSE', { value: false }],
    ['2024-01-15', { value: 45306, number: 'date' }],
    ['1/15/2024', { value: 45306, number: 'date' }],
    ['1/15/24', { value: 45306, number: 'date' }],
    ['2024-01-15 12:00', { value: 45306.5, number: 'datetime' }],
    ['2024-01-15T12:00:00', { value: 45306.5, number: 'datetime' }],
    ['06:00', { value: 0.25, number: 'time' }],
    ['=sum(A1:A3) ', { value: '=sum(A1:A3)' }],
  ])('reads %j', (text, expected) => {
    expect(parseInput(text)).toEqual(expected);
  });

  it.each([
    ['1.234,5', { value: 1234.5 }],
    ['0,5', { value: 0.5 }],
    ['1.5', { value: 1.5 }],
    ['1.234', { value: 1234 }],
    ['9,99 €', { value: 9.99, number: 'currency:EUR' }],
    ['15.1.2024', { value: 45306, number: 'date' }],
    ['15.01.24', { value: 45306, number: 'date' }],
    ['2024-01-15', { value: 45306, number: 'date' }],
  ])('reads %j in German', (text, expected) => {
    expect(parseInput(text, 'de')).toEqual(expected);
  });

  it('reads French numbers with spaces between the groups', () => {
    expect(parseInput('1 234,5', 'fr')).toEqual({ value: 1234.5 });
    expect(parseInput('1\u202f234,5', 'fr')).toEqual({ value: 1234.5 });
  });

  it.each(['01234', '4111111111111111', '1.2.34', '1,2,3', '12,34', '2024-13-01', '30/2/2024', '25:00', 'Item 5', '5 apples', '-', '1 000', 'Infinity', '0x10', ' padded', '1.2.3.4', '€', '%'])(
    'keeps %j as text',
    text => {
      expect(parseInput(text)).toEqual({ value: text });
    },
  );

  it('takes what follows an apostrophe as text', () => {
    expect(parseInput("'5")).toEqual({ value: '5' });
    expect(parseInput("'=A1")).toEqual({ value: "'=A1" });
    expect(parseInput("''x")).toEqual({ value: "''x" });
  });

  it('marks a lone equals sign as text, because stored texts starting with one are formulas', () => {
    expect(parseInput('=')).toEqual({ value: "'=" });
  });

  it('has nothing to say about an empty text', () => {
    expect(parseInput('')).toBeUndefined();
  });
});

describe('toInputText', () => {
  it.each(['en', 'de', 'fr', 'en-GB', 'nl', 'pl'])('gives back what was typed in %s', locale => {
    const typed = ['5', '-0,5', '1.5', '1,234', '5%', '12.5%', '9.99 €', 'true', '2024-01-15', '2024-01-15 10:30', '10:30:15', 'Rent', "'5", "'=A1", "''x", "'true", '01234', '1e-7', '123456789012345', "'"];
    for (const text of typed) {
      const parsed = parseInput(text, locale)!;
      expect(parseInput(toInputText(parsed.value, parsed.number, locale), locale)?.value).toBe(parsed.value);
    }
  });

  it('uses the notation of the language', () => {
    expect(toInputText(1234.5, undefined, 'de')).toBe('1234,5');
    expect(toInputText(0.125, 'percent:1', 'de')).toBe('12,5%');
    expect(toInputText(45306, 'date', 'de')).toBe('2024-01-15');
    expect(toInputText('5', undefined)).toBe("'5");
    expect(toInputText('5 apples', undefined)).toBe('5 apples');
  });
});

describe('formatValue', () => {
  const spaces = (text: string) => text.replace(/[\u00a0\u202f]/g, ' ');

  it.each<[number, string | undefined, string, string]>([
    [1234.5, undefined, 'en', '1234.5'],
    [0.1 + 0.2, undefined, 'en', '0.3'],
    [1 / 3, undefined, 'de', '0,3333333333'],
    [123456789012, undefined, 'en', '123456789012'],
    [1e21, undefined, 'en', '1E21'],
    [1234.5, 'number:2', 'de', '1.234,50'],
    [1234.5, 'number:0', 'en', '1,235'],
    [950, 'currency:EUR', 'de', '950,00 €'],
    [950, 'currency:EUR:0', 'en', '€950'],
    [950, 'currency:JPY', 'en', '¥950'],
    [0.125, 'percent:1', 'en', '12.5%'],
    [45306, 'date', 'de', '15.01.2024'],
    [45306, 'date', 'en', '01/15/2024'],
    [45306.4375, 'time', 'de', '10:30'],
    [-5, 'date', 'en', '-5'],
    [5, 'unknown', 'en', '5'],
  ])('shows %d as %s in %s', (value, number, locale, expected) => {
    expect(spaces(formatValue(value, number, locale))).toBe(expected);
  });

  it('leaves texts alone and writes booleans like formulas do', () => {
    expect(formatValue('5', 'currency:EUR')).toBe('5');
    expect(formatValue(true, 'percent:0')).toBe('TRUE');
  });
});

describe('parseNumberFormat', () => {
  it('reads kind, currency and digits', () => {
    expect(parseNumberFormat('number')).toEqual({ kind: 'number' });
    expect(parseNumberFormat('number:3')).toEqual({ kind: 'number', digits: 3 });
    expect(parseNumberFormat('currency:CHF:0')).toEqual({ kind: 'currency', currency: 'CHF', digits: 0 });
    expect(parseNumberFormat('date')).toEqual({ kind: 'date' });
    expect(parseNumberFormat('currency')).toBeUndefined();
    expect(parseNumberFormat('date:2')).toBeUndefined();
  });
});
