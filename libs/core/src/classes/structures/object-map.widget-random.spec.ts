import * as Y from 'yjs';
import { createDefinition, sync, syncAll, useSameRealmClone, WidgetPeer } from '../../__fixtures__/widget-board';
import { JsonHelper, type JsonObject, type JsonValue } from '../../helpers/json.helper';
import { UpmadeReviver } from '../core/reviver.class';
import { UpmadeWidgetDataMap } from './widget-data.structure';
import { LOCAL_USER } from './widget-history.structure';

jest.mock('../../configs/default-sync.config', () => ({ DEFAULT_SYNC_CONFIG: { providers: [] } }));

// Three people, each with an agent, work on the same widgets, delete, import and undo at random and sync now and then,
// with each other or through a server. In every second run one of them has the next version of the widget. After every
// step each board has to keep the promises of widgets. `WIDGET_RANDOM_RUNS=5000` runs more, `WIDGET_RANDOM_SEED=7` one
// alone.

const RUNS = Number(process.env.WIDGET_RANDOM_RUNS ?? 60);
const ONLY_SEED = Number(process.env.WIDGET_RANDOM_SEED ?? 0);
const STEPS = 120;
const KEYS = ['k1', 'k2', 'k3', 'k4'];

const createVersion = (version: number, initial: JsonObject) => createDefinition({ data: { version, schema: { type: 'object' }, initial } });
/** In version 2 all numbers are texts. */
const convert = (value: JsonValue): JsonValue =>
  typeof value === 'number' ? `v${value}` : JsonHelper.isObject(value) ? Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, convert(entry)])) : value;
const initial = { k1: 0, el: { e1: { x: 1, t: 'a' } } };
const definition = createVersion(1, initial);
const nextDefinition = createVersion(2, convert(initial) as JsonObject);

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

const storedEntry = (peer: WidgetPeer, id: string) => peer.doc.getMap('widgetData').get(id) as Y.Map<any> | undefined;
const storedData = (peer: WidgetPeer, id: string): JsonObject | undefined => {
  const entry = storedEntry(peer, id);
  return entry && new UpmadeWidgetDataMap(entry.get('data')).data;
};
const installedVersion = (peer: WidgetPeer): number => peer.core.widgetRegistry.get(definition.id)!.definition.data.version;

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
    const server = random() < 0.5 ? { doc: new Y.Doc() } : null;
    const send = (from: WidgetPeer, to: WidgetPeer) => {
      if (server) {
        sync(from, server);
      }
      sync(server ?? from, to);
    };
    /** How often a turn to sync is taken. The others are offline. */
    const syncChance = pick([1, 0.5, 0.2]);
    let saved: { id: string } | null = null;
    /** Widgets that a person has imported, by their ID and the person's. They can have any version. */
    const imported = new Set<string>();

    for (const peer of peers) {
      peer.calls.length = 0;
      peer.engine.widgets = [peer === peers[2] && seed % 2 === 0 ? nextDefinition : definition];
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

    const createPatch = (): JsonObject => {
      const kind = random();
      if (kind < 0.45) {
        return { [pick(KEYS)]: Math.floor(random() * 99) };
      }
      if (kind < 0.5) {
        return { [pick(KEYS)]: '😀'.slice(0, 1) };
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

    /** Undoes or redoes as the user or their agent and checks what it must not touch. */
    const travel = (peer: WidgetPeer, action: 'undo' | 'redo' | 'agentUndo' | 'agentRedo', apply: () => void) => {
      const isAgent = action === 'agentUndo' || action === 'agentRedo';
      const undoManager = isAgent ? (peer.map as any)._agents.get('agent')?.undoManager : peer.map.undoManager;
      const stack = action === 'redo' || action === 'agentRedo' ? undoManager?.redoStack : undoManager?.undoStack;
      const steps = [...(stack ?? [])];
      const step = steps[steps.length - 1];
      const history = (peer.map as any)._widgetHistory;
      const changesOnlyData = !!step && history.changesOnlyData(step);
      const length = stack?.length ?? 0;
      const before = ids.map(id => {
        const object = peer.widget(id);
        return (
          object && {
            id,
            x: object.translateX,
            data: object.data as JsonObject,
            version: object.dataVersion,
            entry: storedEntry(peer, id),
            changes: Array.from<[unknown, number]>(history._authors.get(id) ?? []),
            writers: new Map(expectations[peers.indexOf(peer)].get(id)!.writers),
          }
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
          } else if (action !== 'redo' && state.changes.some(([author, time]) => author !== own && time > history.infoOf(steps[stack.length]).time)) {
            report(`${action}: removed a widget that others changed`);
          }
          continue;
        }
        if (changesOnlyData && after.translateX !== state.x) {
          report(`${action}: a data step moved the widget`);
        }
        const isUnknownVersion = state.version !== installedVersion(peer) && !imported.has(state.id + peer.userId);
        if (isUnknownVersion && storedEntry(peer, state.id) === state.entry && text(after.data) !== text(state.data)) {
          report(`${action}: changed data of another version`);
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
      const createOwnPatch = () => (installedVersion(peer) === 2 ? convert(createPatch()) : createPatch());

      if (!object && choice < 0.5) {
        action = 'nothing';
      } else if (object?.availability === 'outdated' && random() < 0.5) {
        action = 'convert';
        map.storeConvertedWidgetData(id, 2, convert(object.data as JsonObject), object.data);
      } else if (choice < 0.3 && object) {
        action = 'data';
        map.updateWidgetData(id, [createOwnPatch()], random() < 0.3 ? { group: 'g' } : { history: random() > 0.1 });
      } else if (choice < 0.4 && object) {
        action = 'move';
        peer.moveTo(id, Math.floor(random() * 999));
      } else if (choice < 0.5 && object) {
        action = 'agent';
        const { writers } = expectations[peers.indexOf(peer)].get(id)!;
        const writersBefore = new Map(writers);
        KEYS.forEach(key => writers.delete(key));
        const lengthBefore = map.getAgentUndoStackLength('agent');
        const look = () => text([peer.widget(id)?.translateX, peer.widget(id)?.data]);
        const before = look();
        peer.asAgent(() => {
          map.updateWidgetData(id, [createOwnPatch(), createOwnPatch()]);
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
      } else if (choice < 0.56 && (ids.length < 4 || !object)) {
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
      } else if (choice < 0.8) {
        action = 'agentUndo';
        travel(peer, 'agentUndo', () => map.undoAgent('agent'));
      } else if (choice < 0.815) {
        action = 'agentRedo';
        travel(peer, 'agentRedo', () => map.redoAgent('agent'));
      } else if (choice < 0.89 && object) {
        action = 'remove';
        map.remove(candidate => candidate.id === id);
        map.stopUndoCapturing();
      } else if (choice < 0.9 && object) {
        action = 'export';
        saved = JSON.parse(JSON.stringify(object.serialize()));
      } else if (choice < 0.91 && saved) {
        action = 'import';
        peer.core.addObject(new UpmadeReviver(peer.core).revive(saved));
        map.stopUndoCapturing();
        imported.add(saved.id + peer.userId);
      } else if (choice >= 0.91 && choice < 0.915) {
        action = 'forget';
        map.clearHistory();
      } else if (choice >= 0.915 && random() < syncChance) {
        const to = pick(peers.filter(other => other !== peer));
        action = `sync to ${to.userId}`;
        send(peer, to);
        check(to, action);
      }
      check(peer, action);
      log.push(`${peer.userId} ${action} ${id}: x=${peer.widget(id)?.translateX} ${text(storedData(peer, id))} undo=${map.undoState.undoStackSize}`);
    }

    for (let round = 0; round < 2; round++) {
      for (const from of peers) {
        for (const to of peers.filter(other => other !== from)) {
          send(from, to);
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
        problems.push(...(await run(seed).catch(error => [`seed ${seed}: ${error.stack}`])));
      }
      expect(problems.slice(0, 20)).toEqual([]);
    },
    RUNS * 1000,
  );
});
