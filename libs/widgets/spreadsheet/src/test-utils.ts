import { readFileSync } from 'node:fs';
import * as Y from 'yjs';
import { cellName } from './address';
import { IronCalcEngine } from './engine/ironcalc-engine';
import { decodeFormula, isFormula } from './formula';
import { cellPosition, getLayout } from './layout';
import { INITIAL_DATA } from './schema';
import { setCells } from './sheet';
import type { SpreadsheetData, SpreadsheetInput, SpreadsheetPatch, SpreadsheetValue } from './types';

type Json = { [key: string]: unknown };

/** JSON Merge Patch without changing the original. Unchanged parts keep their identity, as in a widget. */
export function applyPatch<T extends object>(data: T, patch: object): T {
  const result: Json = { ...(data as Json) };
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) delete result[key];
    else if (isObject(value)) result[key] = applyPatch(isObject(result[key]) ? (result[key] as object) : {}, value);
    else result[key] = value;
  }
  return result as T;
}

export function createSheet(cells: { [name: string]: SpreadsheetInput } = {}): SpreadsheetData {
  return applyPatch(INITIAL_DATA, setCells(INITIAL_DATA, cells));
}

/** The sheet as people see it: stored values by cell name, formulas in A1 form. */
export function show(data: SpreadsheetData): { [name: string]: SpreadsheetValue } {
  const layout = getLayout(data);
  const entries = Object.entries(data.cells).flatMap(([key, value]) => {
    const position = cellPosition(layout, key);
    return position ? [{ ...position, value: isFormula(value) ? decodeFormula(value, layout) : value }] : [];
  });
  entries.sort((a, b) => a.row - b.row || a.col - b.col);
  return Object.fromEntries(entries.map(({ row, col, value }) => [cellName(row, col), value]));
}

export function createEngine(timeZone?: string): Promise<IronCalcEngine> {
  return IronCalcEngine.create(readFileSync(require.resolve('@ironcalc/wasm/wasm_bg.wasm')), timeZone);
}

/** Repeatable random numbers. */
export function createRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A board's copy of the widget data: one flat Yjs map per widget, with the path as the key and `{}` where an object
 * exists. Entries count only if all objects above them exist.
 */
export class Peer {
  private readonly doc = new Y.Doc();
  private readonly map = this.doc.getMap<unknown>('data');
  private readonly undoManager = new Y.UndoManager(this.map, { trackedOrigins: new Set(['user']), captureTimeout: 0, ignoreRemoteMapChanges: false });

  constructor(clientID: number) {
    this.doc.clientID = clientID;
  }

  public static createPair(data: SpreadsheetData): [Peer, Peer] {
    const peers: [Peer, Peer] = [new Peer(1), new Peer(2)];
    peers[0].doc.transact(() => peers[0].write('', data as unknown as Json));
    Peer.sync(...peers);
    return peers;
  }

  public static sync(...peers: Peer[]): void {
    const updates = peers.map(peer => Y.encodeStateAsUpdate(peer.doc));
    for (const peer of peers) for (const update of updates) Y.applyUpdate(peer.doc, update);
  }

  public get data(): SpreadsheetData {
    const result: Json = {};
    for (const key of [...this.map.keys()].sort()) {
      const path = key.split('/').map(part => part.replace(/~1/g, '/').replace(/~0/g, '~'));
      let parent: unknown = result;
      for (const part of path.slice(0, -1)) parent = isObject(parent) ? (parent as Json)[part] : undefined;
      const value = this.map.get(key);
      if (isObject(parent)) (parent as Json)[path[path.length - 1]] = isObject(value) ? {} : value;
    }
    return result as unknown as SpreadsheetData;
  }

  public update(patch: SpreadsheetPatch): void {
    this.doc.transact(() => this.write('', patch as Json), 'user');
  }

  public undo(): void {
    this.undoManager.undo();
  }

  private write(prefix: string, patch: Json): void {
    for (const [name, value] of Object.entries(patch)) {
      const key = prefix + name.replace(/~/g, '~0').replace(/\//g, '~1');
      if (value === null || (isObject(value) && !isObject(this.map.get(key)))) {
        for (const other of [...this.map.keys()]) if (other === key || other.startsWith(`${key}/`)) this.map.delete(other);
      }
      if (isObject(value)) {
        if (!this.map.has(key)) this.map.set(key, {});
        this.write(`${key}/`, value as Json);
      } else if (value !== null) {
        this.map.set(key, value);
      }
    }
  }
}

function isObject(value: unknown): value is object {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
