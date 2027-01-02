import { findSeparator, readCsv, writeCsv } from './csv';

describe('writeCsv', () => {
  it('quotes only what needs it', () => {
    expect(writeCsv([['a', 1.5, true, null], ['x,y', 'say "hi"', 'two\nlines', ' padded'], ['a;b', 'plain text', { error: '#REF!' }, '']])).toBe(
      'a,1.5,TRUE,\r\n"x,y","say ""hi""","two\nlines"," padded"\r\na;b,plain text,#REF!,\r\n',
    );
  });

  it('takes another separator and a byte order mark', () => {
    expect(writeCsv([['a;b', 'c,d']], { separator: ';', bom: true })).toBe('\ufeff"a;b";c,d\r\n');
  });

  it('takes another decimal separator', () => {
    expect(writeCsv([[1.5, '1.5', -0.25]], { separator: ';', decimal: ',' })).toBe('1,5;1.5;-0,25\r\n');
    expect(writeCsv([[1.5]], { decimal: ',' })).toBe('"1,5"\r\n');
  });

  it('marks texts that other programs would run as a formula', () => {
    expect(writeCsv([['=1+1', '@SUM(A1)', '-a', '+49 (30) 123-45', '-5', '- item', -5]])).toBe("'=1+1,'@SUM(A1),'-a,+49 (30) 123-45,-5,'- item,-5\r\n");
  });
});

describe('readCsv', () => {
  it('reads quotes, line breaks and empty fields', () => {
    expect(readCsv('\ufeffa,"b ""c"" d","e\nf"\r\n,,\n"",x')).toEqual([['a', 'b "c" d', 'e\nf'], ['', '', ''], ['', 'x']]);
  });

  it('keeps empty lines and ignores the last line break', () => {
    expect(readCsv('a\n\nb\n')).toEqual([['a'], [''], ['b']]);
    expect(readCsv('a\rb')).toEqual([['a'], ['b']]);
    expect(readCsv('')).toEqual([]);
    expect(readCsv('a,')).toEqual([['a', '']]);
  });

  it('takes quotes inside a field as they are', () => {
    expect(readCsv('5" pipe,"a"b')).toEqual([['5" pipe', 'ab']]);
  });

  it.each([
    ['a;b;c\n1,5;2,5;3\n', ';'],
    ['a,b\n"x;y;z",2\n', ','],
    ['a\tb, c\n1\t2, 3\n', '\t'],
    ['one column\nonly\n', ','],
    ['a|b\n1|2\n', '|'],
    ['Report, March\na;b;c\n1;2;3\n4;5\n', ';'],
    ['', ','],
  ])('finds the separator of %j', (text, separator) => {
    expect(findSeparator(text)).toBe(separator);
  });

  it('reads back what was written', () => {
    const table = [['a', 'b,c', '"', "it's"], ['', 'x\r\ny', ';', ' '], ['\t', '', '', 'z']];
    for (const separator of [',', ';', '\t']) {
      expect(readCsv(writeCsv(table, { separator, bom: true }), separator)).toEqual([table[0], table[1], ["'\t", '', '', 'z']]);
    }
  });
});
