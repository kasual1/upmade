import { applyPatch, diff } from '../shared/merge-patch';
import { createTestHost } from '../testing';
import { createPortPair } from '../testing/port-pair';
import { defineWidget } from '../define-widget';
import { UPMADE_WIDGET_PORT } from '../protocol';
import type { WidgetPort } from '../shared/connection';
import { createRandom } from '../test-utils/random';
import { connect } from './connect';

/*
 * Random runs of a page against the test host. Messages wait on their way until the run delivers them, so updates,
 * answers, refusals, undo, actions and changes of others cross in every order the port allows.
 */

type Data = Record<string, unknown>;

const RUNS = 300;
const STEPS = 60;

/** A port pair whose messages are delivered one at a time by `deliver`. */
function createSlowPorts() {
  const [hostPort, pagePort] = createPortPair();
  const waiting: { [side: string]: (() => void)[] } = { host: [], page: [] };
  const delay = (port: WidgetPort, queue: (() => void)[]) => {
    const post = port.postMessage;
    port.postMessage = message => void queue.push(() => post(message));
  };
  delay(hostPort, waiting['page']!);
  delay(pagePort, waiting['host']!);
  return {
    hostPort,
    pagePort,
    isEmpty: () => !waiting['host']!.length && !waiting['page']!.length,
    async deliver(side: 'host' | 'page') {
      waiting[side]!.shift()?.();
      for (let i = 0; i < 8; i++) {
        await Promise.resolve();
      }
    },
  };
}

const definition = defineWidget<{ data: Data; actions: { act: { input: { patches: Data[] } } } }>({
  id: 'test.random',
  title: 'Random',
  description: 'Random data.',
  size: { width: 1, height: 1 },
  entry: './main.ts',
  data: { version: 1, schema: { type: 'object' }, initial: { a: { x: 1, y: { z: 1 } }, b: 1, list: [1] } },
  actions: { act: { description: 'Writes.', inputSchema: { type: 'object' } } },
});

/** A random patch on few keys, so that conflicts are common. */
function randomPatch(next: () => number, depth = 3): Data {
  const patch: Data = {};
  for (const key of ['a', 'b', 'c', 'x', 'y', 'list'].filter(() => next() < 0.25)) {
    const kind = Math.floor(next() * (depth > 1 ? 6 : 4));
    const value = Math.floor(next() * 4);
    patch[key] = kind === 0 ? null : kind === 1 ? [value, null] : kind < 4 ? value : randomPatch(next, depth - 1);
  }
  return patch;
}

describe('a page and a board with crossing messages', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it(`end up with the same data in ${RUNS} random runs`, async () => {
    const seen = { rejected: 0, self: 0, remote: 0, history: 0, agent: 0, user: 0, crossed: 0 };
    for (let seed = 1; seed <= RUNS; seed++) {
      const next = createRandom(seed);
      const below = (limit: number) => Math.floor(next() * limit);
      const ports = createSlowPorts();
      const host = createTestHost(definition, {
        port: ports.hostPort as MessagePort,
        // Refuses about a fifth of the changes.
        validate: data => (JSON.stringify(data).length % 5 === 0 ? 'Refused' : undefined),
      });
      (globalThis as { [key: symbol]: unknown })[Symbol.for(UPMADE_WIDGET_PORT)] = ports.pagePort;
      const connecting = connect<{ data: Data; actions: { act: { input: { patches: Data[] } } } }>({
        actions: {
          act({ patches }, { data }) {
            patches.forEach(patch => void data.update(patch));
          },
        },
      });
      for (let i = 0; i < 4; i++) {
        await ports.deliver('host');
        await ports.deliver('page');
      }
      const widget = await connecting;
      widget.ready();

      // Whoever applies only the reported patches must always have the same data as `get()`.
      let followed = widget.data.get();
      let wrong = false;
      widget.data.subscribe(({ data, patch, origin }) => {
        followed = applyPatch(followed, patch);
        // Errors in a listener are only logged, so the run checks this afterwards.
        wrong ||= JSON.stringify(diff(followed, data)) !== '{}';
        seen[origin]++;
      });

      for (let step = 0; step < STEPS; step++) {
        const kind = below(20);
        if (kind < 6) {
          const [group] = [undefined, 'g', 'h'].slice(below(3));
          widget.data.update(randomPatch(next), { group, history: next() < 0.9 }).catch(() => {});
        } else if (kind < 9) {
          try {
            host.update(randomPatch(next), (['remote', 'agent', 'user'] as const)[below(3)]);
            seen.crossed += ports.isEmpty() ? 0 : 1;
          } catch {
            // Refused.
          }
        } else if (kind === 9) {
          (next() < 0.5 ? widget.undo : widget.redo)();
        } else if (kind === 10) {
          (next() < 0.5 ? host.undo : host.redo)();
        } else if (kind === 11) {
          host.callAction('act', { patches: [randomPatch(next), randomPatch(next)] }).catch(() => {});
        } else if (kind === 12) {
          jest.advanceTimersByTime(20);
        } else {
          for (let count = below(6); count >= 0; count--) {
            await ports.deliver(next() < 0.5 ? 'host' : 'page');
          }
        }
      }

      for (let rest = 0; rest < 10 || !ports.isEmpty(); rest++) {
        jest.advanceTimersByTime(50);
        await ports.deliver('host');
        await ports.deliver('page');
      }
      expect({ seed, wrong, data: widget.data.get() }).toEqual({ seed, wrong: false, data: host.data });
      expect(followed).toEqual(host.data);
      expect({ seed, context: widget.context }).toEqual({ seed, context: host.context });
      host.dispose();
    }
    // The runs are only worth something if everything happened often.
    expect(Object.entries(seen).filter(([, count]) => count < 100)).toEqual([]);
  }, 60_000);
});
