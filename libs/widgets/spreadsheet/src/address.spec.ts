import { cellName, columnIndex, columnName, parseRange, rangeName } from './address';

describe('columnName and columnIndex', () => {
  it.each([[0, 'A'], [25, 'Z'], [26, 'AA'], [51, 'AZ'], [52, 'BA'], [701, 'ZZ'], [702, 'AAA'], [16383, 'XFD']])('%d is %s', (index, name) => {
    expect(columnName(index)).toBe(name);
    expect(columnIndex(name)).toBe(index);
    expect(columnIndex(name.toLowerCase())).toBe(index);
  });
});

describe('parseRange', () => {
  const parse = (text: string) => parseRange(text, 100, 10);

  it('reads cells, ranges, whole columns and whole rows', () => {
    expect(parse('B3')).toEqual({ top: 2, left: 1, bottom: 2, right: 1 });
    expect(parse('a1:c10')).toEqual({ top: 0, left: 0, bottom: 9, right: 2 });
    expect(parse('$A$1:C$10')).toEqual({ top: 0, left: 0, bottom: 9, right: 2 });
    expect(parse('B:C')).toEqual({ top: 0, left: 1, bottom: 99, right: 2 });
    expect(parse('2:5')).toEqual({ top: 1, left: 0, bottom: 4, right: 9 });
  });

  it('puts the ends in order', () => {
    expect(parse('C10:A1')).toEqual(parse('A1:C10'));
    expect(parse('C2:A10')).toEqual(parse('A2:C10'));
  });

  it('cuts off what reaches beyond the sheet', () => {
    expect(parse('A2:A1048576')).toEqual({ top: 1, left: 0, bottom: 99, right: 0 });
  });

  it.each(['', 'A', '5', 'A0', 'A1:B', 'A:5', 'A1:B2:C3', 'Total', 'A1 B2', 'Sheet1!A1'])('refuses %j and says what is possible', text => {
    expect(() => parse(text)).toThrow(`"${text}" is not a range. Use the form "B2", "A1:C10", "A:C" or "2:5".`);
  });

  it('refuses what lies outside the sheet', () => {
    expect(() => parse('A101')).toThrow('A101 is outside the sheet, which ends at J100.');
    expect(() => parse('K1:L5')).toThrow('K1:L5 is outside the sheet');
  });
});

it('names cells and ranges', () => {
  expect(cellName(2, 27)).toBe('AB3');
  expect(rangeName({ top: 0, left: 0, bottom: 9, right: 2 })).toBe('A1:C10');
  expect(rangeName({ top: 1, left: 1, bottom: 1, right: 1 })).toBe('B2');
});
