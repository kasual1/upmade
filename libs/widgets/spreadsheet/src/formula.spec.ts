import { decodeFormula, encodeFormula, findReferences, referenceName, shiftFormula } from './formula';
import { getLayout } from './layout';
import { deleteLines, insertLines } from './sheet';
import { applyPatch, createRandom, createSheet } from './test-utils';

const sheet = createSheet();
const layout = getLayout(sheet);

describe('encodeFormula and decodeFormula', () => {
  it.each([
    ['=B2*2', '={2:2}*2'],
    ['=$B2+B$2+$B$2', '={2:$2}+{$2:2}+{$2:$2}'],
    ['=SUM(B2:B9)', '=SUM({2:2~9:2})'],
    ['=SUM($A$1:B2)', '=SUM({$1:$1~2:2})'],
    ['=SUM(B:C)', '=SUM({:2~:3})'],
    ['=SUM($B:B)', '=SUM({:$2~:2})'],
    ['=SUM(2:3)', '=SUM({2:~3:})'],
    ['=IF(A1="A1","B2 ""C3""",A2)', '=IF({1:1}="A1","B2 ""C3""",{2:1})'],
    ['=LOG10(A1)', '=LOG10({1:1})'],
    ['=Sheet1!A1', '=Sheet1!{1:1}'],
    ['={1,2;3,4}', '={1,2;3,4}'],
    ['=1E5+2', '=1E5+2'],
    ['=A1#', '={1:1}#'],
    ['=#REF!+A1', '=#REF!+{1:1}'],
    ['=A1:INDEX(B:B,3)', '={1:1}:INDEX({:2~:2},3)'],
    ['=Größe1+A1', '=Größe1+{1:1}'],
    ['=my_A1+A1.5', '=my_A1+A1.5'],
  ])('stores %s with ids', (typed, stored) => {
    expect(encodeFormula(typed, layout)).toBe(stored);
    expect(decodeFormula(stored, layout)).toBe(typed);
  });

  it('accepts small letters and shows capitals', () => {
    expect(decodeFormula(encodeFormula('=sum(a1:b2)', layout), layout)).toBe('=sum(A1:B2)');
  });

  it('leaves references outside the sheet as they are and ends ranges with the sheet', () => {
    expect(encodeFormula('=A20000+ZZ1', layout)).toBe('=A20000+ZZ1');
    expect(encodeFormula('=SUM(A2:A1048576)', layout)).toBe('=SUM({2:1~10000:1})');
  });

  it('never takes typed text for a stored reference', () => {
    const stored = encodeFormula('={2:3}&"{2:3}"', layout);
    expect(decodeFormula(stored, layout)).toBe('={ 2:3}&"{2:3}"');
  });

  it('puts the ends of a range in order', () => {
    expect(decodeFormula(encodeFormula('=SUM(B$9:$A2)', layout), layout)).toBe('=SUM($A2:B$9)');
  });

  it('breaks references that make no sense', () => {
    expect(decodeFormula('={nope:1}+{1:}+{1:1~nope:2}', layout)).toBe('=#REF!+#REF!+#REF!');
  });
});

describe('findReferences', () => {
  const find = (text: string) => findReferences(text, layout).map(({ start, end, reference }) => [text.slice(start, end), referenceName(reference), reference.kind]);

  it('finds cells, ranges, columns and rows with their places', () => {
    expect(find('=b2+$C$3*SUM(B$9:$A2)-SUM($B:A)/SUM(3:$2)&"D4"')).toEqual([
      ['b2', 'B2', 'cell'],
      ['$C$3', '$C$3', 'cell'],
      ['B$9:$A2', '$A2:B$9', 'range'],
      ['$B:A', 'A:$B', 'columns'],
      ['3:$2', '$2:3', 'rows'],
    ]);
  });

  it('ends ranges with the sheet and leaves out what lies outside', () => {
    expect(find('=A2:A99999+A99999')).toEqual([['A2:A99999', 'A2:A10000', 'range']]);
    expect(find('=LOG10(1)+A1B')).toEqual([]);
  });
});

describe('after rows and columns have changed', () => {
  const stored = encodeFormula('=SUM(B2:B4)+B3', layout);

  it('follows inserted rows', () => {
    const changed = applyPatch(sheet, insertLines(sheet, 'rows', 2, 2, createRandom(1)));
    expect(decodeFormula(stored, getLayout(changed))).toBe('=SUM(B2:B6)+B5');
  });

  it('shrinks ranges and breaks references to deleted cells', () => {
    const without = (from: number, count: number) => decodeFormula(stored, getLayout(applyPatch(sheet, deleteLines(sheet, 'rows', from, count))));
    expect(without(1, 1)).toBe('=SUM(B2:B3)+B2');
    expect(without(3, 1)).toBe('=SUM(B2:B3)+B3');
    expect(without(2, 1)).toBe('=SUM(B2:B3)+#REF!');
    expect(without(1, 3)).toBe('=SUM(#REF!)+#REF!');
  });

  it('shrinks whole columns and breaks them when all are gone', () => {
    const columns = encodeFormula('=SUM(B:C)', layout);
    const one = applyPatch(sheet, deleteLines(sheet, 'cols', 2, 1));
    expect(decodeFormula(columns, getLayout(one))).toBe('=SUM(B:B)');
    expect(decodeFormula(columns, getLayout(applyPatch(one, deleteLines(one, 'cols', 1, 1))))).toBe('=SUM(#REF!)');
  });
});

describe('shiftFormula', () => {
  const shift = (typed: string, rows: number, cols: number) => decodeFormula(shiftFormula(encodeFormula(typed, layout), rows, cols, layout), layout);

  it('moves references without a dollar sign', () => {
    expect(shift('=B2+$B2+B$2+$B$2', 1, 2)).toBe('=D3+$B3+D$2+$B$2');
    expect(shift('=SUM(B$2:B5)', 3, 0)).toBe('=SUM(B$2:B8)');
    expect(shift('=SUM(B:C)+SUM(2:3)', 1, 1)).toBe('=SUM(C:D)+SUM(3:4)');
  });

  it('breaks references that leave the sheet', () => {
    expect(shift('=B2', -2, 0)).toBe('=#REF!');
    expect(shift('=SUM(A1:B2)', 0, -1)).toBe('=SUM(#REF!)');
  });

  it('keeps the dollar sign at its end when the ends pass each other', () => {
    expect(shift('=SUM(B$5:B5)', -3, 0)).toBe('=SUM(B2:B$5)');
  });
});
