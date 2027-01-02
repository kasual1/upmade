import type { UpmadeWidgetJsonPatch } from '../protocol';
import { applyPatch, diff } from '../shared/merge-patch';
import { createRandom } from '../test-utils/random';
import { SharedData, type SendUpdate } from './shared-data';

type Data = Record<string, unknown>;

const KEYS = ['a', 'b', 'c'];

describe('SharedData', () => {
  beforeEach(() => void jest.spyOn(console, 'warn').mockImplementation(() => {}));
  afterEach(() => jest.restoreAllMocks());

  it('always shows the confirmed data with the unconfirmed updates on top', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const random = createRandom(seed);
      const pick = (count: number) => Math.floor(random() * count);
      const createPatch = (depth: number): Data =>
        Object.fromEntries(
          KEYS.filter(() => random() < 0.45).map(key => {
            const kind = pick(depth ? 5 : 3);
            return [key, kind < 2 ? pick(3) : kind === 2 ? null : createPatch(depth - 1)];
          }),
        );

      let confirmed: Data = { a: { b: 1 } };
      const open: { patches: UpmadeWidgetJsonPatch[]; settle: Parameters<SendUpdate>[1] }[] = [];
      const shared = new SharedData(
        confirmed,
        ({ patches }, settle) => open.push({ patches: [...patches], settle }),
        () => false,
      );
      let followed: Data = shared.get();
      shared.subscribe(({ patch }) => (followed = applyPatch(followed, patch)));

      for (let step = 0; step < 25; step++) {
        const action = pick(5);
        if (action < 2) {
          shared.update(createPatch(2)).catch(() => {});
          shared.flush();
        } else if (action === 2) {
          const patch = createPatch(2);
          confirmed = applyPatch(confirmed, patch);
          shared.receive(patch, 'remote');
        } else if (open.length) {
          const { patches, settle } = open.shift()!;
          if (random() < 0.3) {
            settle.reject(new Error('Refused'));
          } else {
            // The board did what the page asked for, or something else.
            const patch =
              random() < 0.5 ? diff(confirmed, patches.reduce(applyPatch<Data>, confirmed)) : createPatch(2);
            confirmed = applyPatch(confirmed, patch);
            settle.resolve({ patch });
          }
        }
        const expected = open.flatMap(({ patches }) => patches).reduce(applyPatch<Data>, confirmed);
        expect({ seed, step, data: shared.get() }).toEqual({ seed, step, data: expected });
        expect({ seed, step, followed }).toEqual({ seed, step, followed: expected });
      }
    }
  });
});
