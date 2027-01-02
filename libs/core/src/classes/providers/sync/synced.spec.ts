import { IDBKeyRange as FakeIDBKeyRange, indexedDB as fakeIndexedDB } from 'fake-indexeddb';
import * as decoding from 'lib0/decoding';
import * as encoding from 'lib0/encoding';
import { IndexeddbPersistence } from 'y-indexeddb';
import { readSyncMessage } from 'y-protocols/sync';
import * as Y from 'yjs';
import type { ISyncProvider } from '../../../interfaces/sync-provider.interface';
import { BroadcastSyncProvider } from './broadcast-sync-provider.class';
import { HocuspocusSyncProvider } from './hocuspocus-sync-provider.class';
import { IndexedDBSyncProvider } from './indexeddb-sync-provider.class';
import { WebSocketSyncProvider } from './websocket-sync-provider.class';

const mockHocuspocus: { configuration?: any } = {};
jest.mock('@hocuspocus/provider', () => ({
  HocuspocusProvider: class {
    isSynced = false;
    constructor(configuration: unknown) {
      mockHocuspocus.configuration = configuration;
    }
    on(): void {}
    off(): void {}
    connect(): void {}
    disconnect(): void {}
    destroy(): void {}
  },
}));

const SYNC_MESSAGE = 0;

/** A connection to a server that has a document and answers when it is told to. */
class FakeSocket {
  static readonly serverDoc = new Y.Doc();
  static last: FakeSocket;
  readonly OPEN = 1;
  readyState = 0;
  binaryType = '';
  onopen?: () => void;
  onmessage?: (event: { data: ArrayBuffer }) => void;
  onclose?: (event: unknown) => void;
  onerror?: (event: unknown) => void;
  private readonly _requests: Uint8Array[] = [];

  constructor() {
    FakeSocket.last = this;
  }

  open(): void {
    this.readyState = 1;
    this.onopen!();
  }

  send(message: Uint8Array): void {
    this._requests.push(message);
  }

  answer(): void {
    for (const request of this._requests.splice(0)) {
      const decoder = decoding.createDecoder(request);
      if (decoding.readVarUint(decoder) === SYNC_MESSAGE) {
        const reply = encoding.createEncoder();
        encoding.writeVarUint(reply, SYNC_MESSAGE);
        readSyncMessage(decoder, reply, FakeSocket.serverDoc, this);
        this.onmessage!({ data: encoding.toUint8Array(reply).slice().buffer });
      }
    }
  }

  close(): void {
    this.readyState = 3;
  }
}

describe('synced of the sync providers', () => {
  let doc: Y.Doc;
  let provider: ISyncProvider;

  const isSynced = async (): Promise<boolean> => {
    const pending = Symbol();
    return (await Promise.race([provider.synced, Promise.resolve().then(() => pending)])) !== pending;
  };

  beforeEach(() => (doc = new Y.Doc()));
  afterEach(() => {
    provider.destroy();
    doc.destroy();
    jest.restoreAllMocks();
  });

  it('WebSocket: when the document has arrived, which is later than connected', async () => {
    FakeSocket.serverDoc.getMap('objects').set('a', 1);
    provider = new WebSocketSyncProvider('room', doc, { url: 'ws://test', WebSocketPolyfill: FakeSocket, quiet: true });
    const connected = provider.connect();
    FakeSocket.last.open();
    await connected;
    expect(await isSynced()).toBe(false);

    FakeSocket.last.answer();
    expect(await isSynced()).toBe(true);
    expect(doc.getMap('objects').get('a')).toBe(1);
  });

  it('Hocuspocus: when the document has arrived, also long after connect() gave up', async () => {
    provider = new HocuspocusSyncProvider('room', doc, { quiet: true, connectionTimeout: 1 });
    await expect(provider.connect()).rejects.toThrow('timeout');
    expect(await isSynced()).toBe(false);
    mockHocuspocus.configuration.onSynced();
    expect(await isSynced()).toBe(true);
  });

  it('IndexedDB: when the saved document is loaded, without connect()', async () => {
    Object.assign(globalThis, { indexedDB: fakeIndexedDB, IDBKeyRange: FakeIDBKeyRange });
    const saved = new Y.Doc();
    const persistence = new IndexeddbPersistence('synced-spec', saved);
    await persistence.whenSynced;
    saved.getMap('objects').set('a', 1);
    await persistence.destroy();

    provider = new IndexedDBSyncProvider('synced-spec', doc);
    expect(await isSynced()).toBe(false);
    await provider.synced;
    expect(doc.getMap('objects').get('a')).toBe(1);
    await provider.reconnect();
  });

  it('Broadcast: after the time other tabs have to answer', async () => {
    const original = (globalThis as any).BroadcastChannel;
    (globalThis as any).BroadcastChannel = class {
      postMessage(): void {}
      close(): void {}
    };
    provider = new BroadcastSyncProvider('room', doc, { quiet: true });
    (globalThis as any).BroadcastChannel = original;
    expect(await isSynced()).toBe(false);
    await provider.connect();
    expect(await isSynced()).toBe(true);
  });
});
