import * as Y from 'yjs';
import { createDefinition, sync, syncAll, useSameRealmClone, WidgetPeer } from '../../__fixtures__/widget-board';
import { JsonHelper, type JsonObject } from '../../helpers/json.helper';
import { UpmadeWidgetDataMap } from './widget-data.structure';
import { LOCAL_USER } from './widget-history.structure';

jest.mock('../../configs/default-sync.config', () => ({ DEFAULT_SYNC_CONFIG: { providers: [] } }));

// Three people, each with an agent, work on the same widgets, delete and undo at random and sync now and then. After
// every step each board has to keep the promises of widgets. `WIDGET_RANDOM_RUNS=5000` runs more, `WIDGET_RANDOM_SEED=7`
// one alone.

const RUNS = Number(process.env.WIDGET_RANDOM_RUNS ?? 60);
const ONLY_SEED = Number(process.env.WIDGET_RANDOM_SEED ?? 0);
const STEPS = 80;
const KEYS = ['k1', 'k2', 'k3', 'k4'];

const definition = createDefinition({ data: { version: 1, schema: { type: 'object' }, initial: { k1: 0, el: { e1: { x: 1, t: 'a' } } } } });

/** What one person's board should look like, followed from events alone. */
interface Expectation {
  /** The data as a widget's page has it, built from the reported patches. */
  page: JsonObject;
  /** Who wrote each top-level value last, as seen on this board. */
  writers: Map<string, string>;
}

const createRandom = (seed: number) => () => {
  seed = (Math.imul(seed ^ (seed >>> 15), 1 | seed) + 0x6d2b79f5) | 0;
  return ((seed ^ (seed >>> 14)) >>> 0) / 4294967296;
};

const sorted = (value: any): any =>
  Array.isArray(value)
    ? value.map(sorted)
    : value && typeof value === 'object'
      ? Object.fromEntries(
          Object.keys(value)
            .sort()
            .map(key => [key, sorted(value[key])]),
        )
      : value;
const text = (value: unknown): string => JSON.stringify(sorted(value));

const storedData = (peer: WidgetPeer, id: string): JsonObject | undefined => {
  const entry = peer.doc.getMap('widgetData').get(id) as Y.Map<any> | undefined;
  return entry && new UpmadeWidgetDataMap(entry.get('data')).data;
};

describe('widgets on a shared board, at random (real Yjs)', () => {
  let restoreClone: () => void;
  let peers: WidgetPeer[];

  beforeAll(() => {
    restoreClone = useSameRealmClone();
    peers = ['a', 'b', 'c'].map(userId => new WidgetPeer(userId, [definition]));
  });

  afterAll(() => {
    peers.forEach(peer => peer.close());
    restoreClone();
  });

  const run = async (seed: number): Promise<string[]> => {
    const random = createRandom(seed * 104729);
    const pick = <V>(values: readonly V[]): V => values[Math.floor(random() * values.length)];
    const problems: string[] = [];
    const log: string[] = [];
    const ids = ['w0'];
    const report = (problem: string) => problems.push(`seed ${seed}, step ${log.length}: ${problem}`);

    for (const peer of peers) {
      peer.calls.length = 0;
      await peer.open();
      // Decides who wins when two people change the same value, and would be different in every run.
      peer.doc.clientID = 1 + Math.floor(random() * 1e9);
    }
    peers[0].add({ id: 'w0' }, definition.id);
    syncAll(...peers);
    peers[0].map.clearHistory();

    const expectations = peers.map(() => new Map<string, Expectation>());
    peers.forEach((peer, index) => {
      peer.map.onWidgetDataChange(({ objectId, patch, origin }) => {
        const expected = expectations[index].get(objectId);
        if (expected) {
          expected.page = JsonHelper.applyPatch(expected.page, patch as JsonObject);
          Object.keys(patch).forEach(key => expected.writers.set(key, origin));
        }
      });
    });

    const check = (peer: WidgetPeer, action: string) => {
      const expected = expectations[peers.indexOf(peer)];
      for (const id of ids) {
        const { objects } = peer.stored;
        const data = storedData(peer, id);
        const object = peer.widget(id);
        if (!!object !== (!!objects[id] && !!data)) {
          report(`${action}: shown without object and data, or hidden with both`);
        }
        if (objects[id] && ('data' in objects[id] || 'dataVersion' in objects[id])) {
          report(`${action}: the object's entry contains data`);
        }
        if (!object) {
          expected.delete(id);
          continue;
        }
        if (!expected.has(id)) {
          expected.set(id, { page: object.data as JsonObject, writers: new Map() });
        }
        if (text(object.data) !== text(data)) {
          report(`${action}: the object has other data than the document`);
        }
        if (text(expected.get(id)!.page) !== text(data)) {
          report(`${action}: the page has other data than the document`);
        }
      }
    };

    const createPatch = (): Record<string, unknown> => {
      const kind = random();
      if (kind < 0.5) {
        return { [pick(KEYS)]: Math.floor(random() * 99) };
      }
      if (kind < 0.6) {
        return { [pick(KEYS)]: null };
      }
      const element = pick(['e1', 'e2', 'e3']);
      const change = random();
      if (change < 0.25) {
        return { el: { [element]: null } };
      }
      return { el: { [element]: change < 0.6 ? { x: Math.floor(random() * 99) } : { x: 1, t: `n${Math.floor(random() * 99)}` } } };
    };

    /** Undoes or redoes as `author` and checks what it must not touch. */
    const travel = (peer: WidgetPeer, action: 'undo' | 'redo' | 'agentUndo', apply: () => void) => {
      const isAgent = action === 'agentUndo';
      const undoManager = isAgent ? (peer.map as any)._agents.get('agent')?.undoManager : peer.map.undoManager;
      const stack = action === 'redo' ? undoManager?.redoStack : undoManager?.undoStack;
      const step = stack?.[stack.length - 1];
      const history = (peer.map as any)._widgetHistory;
      const changesOnlyData = !!step && history.changesOnlyData(step);
      const length = stack?.length ?? 0;
      const before = ids.map(id => {
        const object = peer.widget(id);
        const authors: Set<unknown> = history._authors.get(id) ?? new Set();
        return (
          object && { id, x: object.translateX, data: object.data as JsonObject, authors: new Set(authors), writers: new Map(expectations[peers.indexOf(peer)].get(id)!.writers) }
        );
      });

      apply();

      if (changesOnlyData && stack.length !== length - 1) {
        report(`${action}: a data step took ${length - stack.length} steps with it`);
      }
      for (const state of before) {
        if (!state) {
          continue;
        }
        const after = peer.widget(state.id);
        if (!after) {
          const own = isAgent ? peer.map.getAgentOrigin('agent') : LOCAL_USER;
          if (changesOnlyData) {
            report(`${action}: a data step removed the widget`);
          } else if (action !== 'redo' && Array.from(state.authors).some(author => author !== own)) {
            report(`${action}: removed a widget that others changed`);
          }
          continue;
        }
        if (changesOnlyData && after.translateX !== state.x) {
          report(`${action}: a data step moved the widget`);
        }
        const others = isAgent ? ['user', 'remote'] : ['agent', 'remote'];
        for (const key of KEYS) {
          if (others.includes(state.writers.get(key)!) && text(JsonHelper.get(state.data, key)) !== text(JsonHelper.get(after.data as JsonObject, key))) {
            report(`${action}: replaced the newer value of "${key}" written by ${state.writers.get(key)}`);
          }
        }
      }
    };

    peers.forEach(peer => check(peer, 'start'));
    for (let step = 0; step < STEPS; step++) {
      const peer = pick(peers);
      const { map } = peer;
      const id = pick(ids);
      const object = peer.widget(id);
      const choice = random();
      let action = 'nothing';

      if (choice < 0.3 && object) {
        action = 'data';
        map.updateWidgetData(id, [createPatch()], random() < 0.3 ? { group: 'g' } : { history: random() > 0.1 });
      } else if (choice < 0.4 && object) {
        action = 'move';
        peer.moveTo(id, Math.floor(random() * 999));
      } else if (choice < 0.53 && object) {
        action = 'agent';
        const { writers } = expectations[peers.indexOf(peer)].get(id)!;
        const writersBefore = new Map(writers);
        KEYS.forEach(key => writers.delete(key));
        const lengthBefore = map.getAgentUndoStackLength('agent');
        const look = () => text([peer.widget(id)?.translateX, peer.widget(id)?.data]);
        const before = look();
        peer.asAgent(() => {
          map.updateWidgetData(id, [createPatch(), createPatch()]);
          if (random() < 0.3) {
            peer.moveTo(id, Math.floor(random() * 999));
          }
        });
        map.tagLastAgentStackItem('agent', [id]);
        const written = Array.from(writers.keys());
        writersBefore.forEach((writer, key) => !writers.has(key) && writers.set(key, writer));
        const length = map.getAgentUndoStackLength('agent');
        const next = random();
        if (length > lengthBefore && next < 0.3) {
          action = 'rollback';
          map.rollbackAgent('agent', length - 1);
          if (look() !== before) {
            report('rollback: left something behind');
          }
        } else if (length > lengthBefore && next < 0.6) {
          action = 'agent as the user';
          map.moveActorStepToUser('agent', { fromLength: length - 1, userIndex: map.undoState.undoStackSize });
          written.forEach(key => writers.set(key, 'user'));
        }
      } else if (choice < 0.56) {
        action = 'add';
        ids.push(`w${ids.length}`);
        const add = () => peer.add({ id: ids[ids.length - 1] }, definition.id);
        if (random() < 0.5) {
          add();
        } else {
          peer.asAgent(add);
        }
      } else if (choice < 0.7) {
        action = 'undo';
        travel(peer, 'undo', () => map.undo());
      } else if (choice < 0.76) {
        action = 'redo';
        travel(peer, 'redo', () => map.redo());
      } else if (choice < 0.83) {
        action = 'agentUndo';
        travel(peer, 'agentUndo', () => map.undoAgent('agent'));
      } else if (choice < 0.86 && object) {
        action = 'remove';
        map.remove(candidate => candidate.id === id);
        map.stopUndoCapturing();
      } else if (choice >= 0.86) {
        const to = pick(peers.filter(other => other !== peer));
        action = `sync to ${to.userId}`;
        sync(peer, to);
        check(to, action);
      }
      check(peer, action);
      log.push(`${peer.userId} ${action} ${id}: x=${peer.widget(id)?.translateX} ${text(storedData(peer, id))} undo=${map.undoState.undoStackSize}`);
    }

    for (let round = 0; round < 2; round++) {
      for (const from of peers) {
        for (const to of peers.filter(other => other !== from)) {
          sync(from, to);
          check(to, 'last sync');
        }
      }
    }
    const states = new Set(peers.map(peer => text([peer.stored, ids.map(id => !!peer.widget(id))])));
    if (states.size > 1) {
      report('the boards differ');
    }
    if (ONLY_SEED) {
      console.info(log.join('\n'));
    }
    return problems;
  };

  it(
    `keeps its promises in ${RUNS} runs`,
    async () => {
      const problems: string[] = [];
      const seeds = ONLY_SEED ? [ONLY_SEED] : Array.from({ length: RUNS }, (_, index) => index + 1);
      for (const seed of seeds) {
        problems.push(...(await run(seed)));
      }
      expect(problems.slice(0, 20)).toEqual([]);
    },
    RUNS * 1000,
  );
});
