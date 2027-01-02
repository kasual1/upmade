import { fromLocalFormula, toLocalFormula } from './local-formula';
import { getLocalFunctions } from './local-functions';

describe('fromLocalFormula and toLocalFormula', () => {
  it.each([
    ['=ROUND(A1*1.5,2)', '=ROUND(A1*1,5;2)'],
    ['=SUM(1,2,0.5)', '=SUM(1;2;0,5)'],
    ['={1,2;3.5,4}', '={1\\2;3,5\\4}'],
    ['=IF(A1="1.5,2",".",B2)', '=IF(A1="1.5,2";".";B2)'],
    ['=SUM(A1:B2,$C$3)*.5', '=SUM(A1:B2;$C$3)*,5'],
    ['=STDEV.S(A1:A3)-1.5E3', '=STDEV.S(A1:A3)-1,5E3'],
  ])('shows %s as %s where the decimal separator is a comma', (english, local) => {
    expect(toLocalFormula(english, 'de')).toBe(local);
    expect(fromLocalFormula(local, 'de')).toBe(english);
    expect(toLocalFormula(english, 'en-GB')).toBe(english);
    expect(fromLocalFormula(english, 'en-GB')).toBe(english);
  });

  it('takes English notation as far as it is clear', () => {
    expect(fromLocalFormula('=round(A1*1.5,2)', 'de')).toBe('=ROUND(A1*1.5,2)');
    expect(fromLocalFormula('=SUM(A1; 2)', 'en')).toBe('=SUM(A1, 2)');
  });

  it('knows common functions by their local names', () => {
    expect(fromLocalFormula('=Summe(A1:A3)+WENN(B1>0;ZÄHLENWENN(A:A;"x");0)', 'de-AT')).toBe('=SUM(A1:A3)+IF(B1>0,COUNTIF(A:A,"x"),0)');
    expect(fromLocalFormula('=SI(Y(A1;B1);1;2)', 'es')).toBe('=IF(AND(A1,B1),1,2)');
    expect(fromLocalFormula('=SUMME(A1)', 'fr')).toBe('=SUMME(A1)');
  });

  it('has a name for every function in every language', () => {
    for (const language of ['de', 'es', 'fr', 'it', 'nl', 'pl', 'pt']) {
      const table = getLocalFunctions(language);
      expect([language, new Set(table.values()).size]).toEqual([language, 46]);
      expect([...table.values()]).not.toContain(undefined);
    }
    expect(getLocalFunctions('en').size).toBe(0);
  });
});
