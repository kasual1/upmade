import * as Y from 'yjs';
import { UpmadeCore } from '../classes/core/core.class';
import { UpmadeObjectMap } from '../classes/structures/object-map.structure';
import { UpmadeWidgetObject, type UpmadeWidgetCreateOptions } from '../classes/objects/widget-object.class';
import type { UpmadeWidgetDefinition, UpmadeWidgetRegistration } from '../interfaces/widget.interface';
import type { ProviderConfig } from '../interfaces/sync-provider.interface';
import { UPMADE_WIDGET_BRAND } from '../interfaces/widget-protocol.interface';

// Boards with the real core, the real object map and real Yjs documents, for specs about widgets.

/** Yjs refuses objects from the realm of Jest's own structuredClone. Returns a function that puts it back. */
export function useSameRealmClone(): () => void {
  const original = globalThis.structuredClone;
  const clone = (value: any): any => {
    if (Array.isArray(value)) {
      return value.map(clone);
    }
    return value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, clone(entry)])) : value;
  };
  (globalThis as any).structuredClone = clone;
  return () => void ((globalThis as any).structuredClone = original);
}

/** A built widget, as `defineWidget` of @upmade/widget returns it. */
export function createDefinition(overrides: Partial<UpmadeWidgetDefinition> = {}): UpmadeWidgetDefinition {
  const definition = {
    apiVersion: 1,
    id: 'acme.checklist',
    version: '1.0.0',
    title: 'Checklist',
    description: 'A list of tasks.',
    size: { width: 320, height: 400 },
    content: () => Promise.resolve({ script: '' }),
    data: {
      version: 1,
      schema: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          items: {
            type: 'object',
            additionalProperties: { type: 'object', required: ['text'], properties: { text: { type: 'string' }, done: { type: 'boolean' } } },
          },
        },
      },
      initial: { title: 'To do', items: {} },
    },
    ...overrides,
  };
  Object.defineProperty(definition, Symbol.for(UPMADE_WIDGET_BRAND), { value: true });
  return Object.freeze(definition) as UpmadeWidgetDefinition;
}

export interface EngineCall {
  name: string;
  args: any[];
}

/** One person with their copy of the board. */
export class WidgetPeer {
  readonly core: UpmadeCore;
  map!: UpmadeObjectMap<any>;
  /** What the core called on the engine, such as `emitObjectsUpdated`. */
  readonly calls: EngineCall[] = [];
  readonly engine: Record<string, any>;

  constructor(
    readonly userId: string,
    widgets: readonly UpmadeWidgetRegistration[] = [createDefinition()],
  ) {
    this.engine = new Proxy({ forceUpdate: 0, viewport: { cancelPendingUpdates: () => undefined }, objectConfig: undefined, objectTitlebar: undefined, host: null, widgets } as Record<string, any>, {
      get: (target, name: string) => (name in target ? target[name] : (...args: any[]) => void this.calls.push({ name, args })),
    });
    this.core = new UpmadeCore(this.engine as any);
    this.core.setUser({ id: userId, displayName: userId } as any);
    this.core.store.state.activeWorkspace = { id: 'ws' } as any;
  }

  static async create(userId = 'me', options: { widgets?: readonly UpmadeWidgetRegistration[]; providers?: ProviderConfig[] } = {}): Promise<WidgetPeer> {
    const peer = new WidgetPeer(userId, options.widgets);
    await peer.open(options.providers);
    return peer;
  }

  /** Opens the board, again if it was open before. */
  async open(providers: ProviderConfig[] = []): Promise<void> {
    this.map?.destroy();
    this.map = new UpmadeObjectMap<any>();
    this.core.store.state.objects = this.map;
    await this.map.initialize(this.core, 'ws', { providers });
  }

  get doc(): Y.Doc {
    return (this.map as unknown as { _ydoc: Y.Doc })._ydoc;
  }

  /** What the document holds, apart from the local objects. */
  get stored(): { objects: Record<string, any>; widgetData: Record<string, any> } {
    return { objects: this.doc.getMap('objects').toJSON(), widgetData: this.doc.getMap('widgetData').toJSON() };
  }

  add(options: UpmadeWidgetCreateOptions & { id?: string } = {}, widget: UpmadeWidgetDefinition | string = 'acme.checklist'): UpmadeWidgetObject {
    const object = UpmadeWidgetObject.create(this.core, widget, options);
    object.id = options.id ?? object.id;
    this.core.addObject(object);
    this.map.stopUndoCapturing();
    return object;
  }

  widget(id: string): UpmadeWidgetObject | undefined {
    return this.map.findById(id);
  }

  /** Moves an object as a drag does it, as one undo step. */
  moveTo(id: string, x: number): void {
    const object = this.map.findById(id);
    this.map.stopUndoCapturing();
    object.updatePosition(x, object.translateY);
    this.map.stopUndoCapturing();
  }

  /** Runs changes as an agent, as one step of its history. */
  asAgent(run: () => void, agentId = 'agent'): void {
    this.map.stopAgentCapturing(agentId);
    this.map.withOrigin(this.map.getAgentOrigin(agentId)!, run);
    this.map.stopAgentCapturing(agentId);
  }

  callsOf(name: string): any[][] {
    return this.calls.filter(call => call.name === name).map(call => call.args);
  }

  close(): void {
    this.map.destroy();
  }
}

/** Sends everything one person has to another, or to a server. */
export function sync(from: { doc: Y.Doc }, to: { doc: Y.Doc }): void {
  Y.applyUpdate(to.doc, Y.encodeStateAsUpdate(from.doc, Y.encodeStateVector(to.doc)), 'network');
}

/** Exchanges everything between all people, until nobody misses anything. */
export function syncAll(...peers: WidgetPeer[]): void {
  for (let round = 0; round < 2; round++) {
    for (const from of peers) {
      for (const to of peers) {
        if (from !== to) {
          sync(from, to);
        }
      }
    }
  }
}
