import { SheetResults } from './results';
import { createEngine, createSheet } from './test-utils';

describe('SheetResults', () => {
  it('has all values but those of formulas before the engine has loaded', async () => {
    const results = new SheetResults(createEngine);
    const sheet = createSheet({ A1: 2, B1: "'=text", C1: '=A1*2' });
    expect(results.show(sheet).range({ top: 0, left: 0, bottom: 0, right: 3 })).toEqual([[2, '=text', undefined, null]]);
    expect(results.isLoaded).toBe(false);

    await results.load();
    expect(results.at(0, 2)).toBe(4);
  });

  it('loads the engine only for formulas', async () => {
    const load = jest.fn(createEngine);
    const results = new SheetResults(load);
    await results.compute(createSheet({ A1: 1 }));
    expect(load).not.toHaveBeenCalled();
    await results.compute(createSheet({ A1: '=1+1' }));
    await results.compute(createSheet({ A1: '=1+2' }));
    expect(load).toHaveBeenCalledTimes(1);
    expect(results.at(0, 0)).toBe(3);
  });

  it('can try again after the engine could not be loaded', async () => {
    const results = new SheetResults(jest.fn(createEngine).mockRejectedValueOnce(new Error('offline')));
    const sheet = createSheet({ A1: '=1+1' });
    await expect(results.compute(sheet)).rejects.toThrow('offline');
    expect(results.error?.message).toBe('offline');
    await results.compute(sheet);
    expect(results.error).toBeUndefined();
    expect(results.at(0, 0)).toBe(2);
  });

  it('includes what a formula fills in the used range', async () => {
    const results = new SheetResults(createEngine);
    expect(results.usedRange).toBeUndefined();
    await results.compute(createSheet({ A1: 1, B2: '=SEQUENCE(3,4)' }));
    expect(results.usedRange).toEqual({ top: 0, left: 0, bottom: 3, right: 4 });
    expect(results.at(3, 4)).toBe(12);
    results.show(createSheet({ A1: 1 }));
    expect(results.usedRange).toEqual({ top: 0, left: 0, bottom: 0, right: 0 });
  });
});
