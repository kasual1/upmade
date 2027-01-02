import { FUNCTION_NAMES } from '../functions';
import { getLocalFunctions } from '../local-functions';
import { createEngine } from '../test-utils';

describe('FUNCTION_NAMES', () => {
  it('has only functions that the engine knows, each once', async () => {
    const engine = await createEngine();
    engine.update(FUNCTION_NAMES.map((name, row) => ({ row, col: 0, input: `=${name}()` })));
    const results = engine.read({ top: 0, left: 0, bottom: FUNCTION_NAMES.length - 1, right: 0 });
    expect(FUNCTION_NAMES.filter((_, row) => JSON.stringify(results[row][0]) === '{"error":"#NAME?"}')).toEqual([]);
    expect(new Set(FUNCTION_NAMES).size).toBe(FUNCTION_NAMES.length);
    expect(FUNCTION_NAMES.length).toBeGreaterThan(400);
    engine.dispose();
  });

  it('has the functions with local names', () => {
    expect([...getLocalFunctions('de').values()].filter(name => !FUNCTION_NAMES.includes(name))).toEqual([]);
  });
});
