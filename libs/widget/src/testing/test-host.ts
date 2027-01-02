import {
  UPMADE_WIDGET_LIMITS,
  UPMADE_WIDGET_PORT,
  UPMADE_WIDGET_PROTOCOL_VERSION,
  type UpmadeWidgetHostNotifications,
  type UpmadeWidgetHostRequests,
  type UpmadeWidgetJsonPatch,
  type UpmadeWidgetNotifications,
  type UpmadeWidgetRequests,
} from '../protocol';
import { Connection, type WidgetPort } from '../shared/connection';
import { UpmadeWidgetError } from '../shared/errors';
import { copyJsonObject, isEmpty } from '../shared/json';
import { applyPatch, diff } from '../shared/merge-patch';
import type {
  UpmadeWidgetActionInput,
  UpmadeWidgetActionName,
  UpmadeWidgetActionOutput,
  UpmadeWidgetContext,
  UpmadeWidgetDefinition,
  UpmadeWidgetPatch,
  UpmadeWidgetTypes,
} from '../types';
import { TestHistory } from './history';
import { createPortPair } from './port-pair';

type Data = Record<string, unknown>;
type ChangeOrigin = UpmadeWidgetHostNotifications['upmade/data/changed']['origin'];
type Async<V> = V | Promise<V>;

export interface UpmadeWidgetTestHostOptions<T extends UpmadeWidgetTypes = any> {
  /** Merged into the definition's initial data. With `dataVersion`, the whole stored data instead. */
  data?: UpmadeWidgetPatch<T['data']>;
  /** The version of `data`. An older one than the definition's runs the widget's migrations first. */
  dataVersion?: number;
  context?: Partial<UpmadeWidgetContext>;
  /**
   * Checks the data after each change and returns what is wrong with it, or nothing. The board checks the
   * definition's schema; use a validator of your choice here.
   */
  validate?: (data: T['data']) => string | { path?: string; message: string } | null | undefined | void;
  /** The app's services by name. */
  services?: {
    [name: string]: (
      input: any,
      context: { objectId: string; caller: 'user' | 'agent' | 'app'; signal: AbortSignal },
    ) => Async<unknown>;
  };
  /**
   * The definition's resources by name. Needed if the definition comes from `widget.config.ts` and isn't built. Files
   * are their content. Scripts are functions that return their exports: `{ pdf: () => import('./pdf') }`.
   */
  resources?: { [name: string]: string | Uint8Array<ArrayBuffer> | Blob | (() => Async<object>) };
  /** The port of a widget in an iframe. Without it, the next `connect()` on this page is connected. */
  port?: MessagePort;
}

/** The board's side of one widget, in memory. */
export interface UpmadeWidgetTestHost<T extends UpmadeWidgetTypes = any> {
  /** The data on the board, frozen. */
  readonly data: Readonly<T['data']>;
  readonly context: UpmadeWidgetContext;
  /** What the widget passed to `setSummary()`. */
  readonly summary: string;
  /** The files stored with `assets.put()`, by id. Add entries for assets that the data refers to. */
  readonly assets: Map<string, Blob>;
  /** What the widget downloaded with `files.save()`. */
  readonly downloads: { name: string; blob: Blob }[];
  /** Resolves when the widget has called `ready()`. Rejects if none has connected after three seconds. */
  ready(): Promise<void>;
  /** Resolves when the widget has sent all its updates and the board has answered them. */
  settled(): Promise<void>;
  /** Calls `fn` with the data after every change on the board. Returns a function that ends it. */
  onDataChange(fn: (data: Readonly<T['data']>) => void): () => void;
  /** Changes the data like a colleague (`'remote'`, the default), an agent, or the app (`'user'`). */
  update(patch: UpmadeWidgetPatch<T['data']>, origin?: 'remote' | 'agent' | 'user'): void;
  /** Changes what the widget knows about its surroundings, e.g. `setContext({ readOnly: true })`. */
  setContext(changes: Partial<UpmadeWidgetContext>): void;
  undo(): void;
  redo(): void;
  /**
   * Runs an action, writes its changes and returns its result. Rejects with the handler's message if it fails. The
   * caller is an agent if `caller` is omitted, so `undo()` doesn't undo the changes.
   */
  callAction<K extends UpmadeWidgetActionName<T>>(
    name: K,
    input: UpmadeWidgetActionInput<T, K>,
    options?: { caller?: 'agent' | 'app'; signal?: AbortSignal },
  ): Promise<UpmadeWidgetActionOutput<T, K>>;
  runExport(id: T['exports'] & string, options?: { signal?: AbortSignal }): Promise<Blob>;
  /** Runs the widget's migrations from `version` to the definition's version. Doesn't change `data`. */
  convert(data: object, version: number): Promise<T['data']>;
  /** Ends the connection. Call it after each test. */
  dispose(): void;
}

/** How long `ready()` waits for `connect()`, in milliseconds. Less than most test runners give a test. */
const CONNECT_TIME = 3000;

const defaultContext = (definition: UpmadeWidgetDefinition): UpmadeWidgetContext => ({
  theme: {
    name: 'light',
    isDark: false,
    tokens: {
      colorBackground: '#ffffff',
      colorSurface: '#f5f5f5',
      colorText: '#1f1f1f',
      colorTextMuted: '#6b6b6b',
      colorBorder: '#dddddd',
      colorAccent: '#0b57d0',
      colorAccentText: '#ffffff',
      colorDanger: '#b3261e',
      fontFamily: 'sans-serif',
      radius: '8px',
    },
  },
  locale: 'en',
  name: typeof definition.title === 'string' ? definition.title : definition.title.en,
  readOnly: false,
  active: true,
  canUndo: false,
  canRedo: false,
  size: { width: definition.size.width, height: definition.size.height },
});

/** jsdom's `Blob` may lack `text()` and `arrayBuffer()`. */
function withReaders(blob: Blob): Blob {
  const read = (method: 'readAsText' | 'readAsArrayBuffer') => () =>
    new Promise<any>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader[method](blob);
    });
  return typeof blob.arrayBuffer === 'function'
    ? blob
    : Object.assign(blob, { text: read('readAsText'), arrayBuffer: read('readAsArrayBuffer') });
}

/** Imports the text of a script. Needs Node.js or a browser; Jest without ES modules can't do it. */
const importText = (script: string): Promise<unknown> =>
  import(/* @vite-ignore */ /* webpackIgnore: true */ `data:text/javascript,${encodeURIComponent(script)}`);

/**
 * Plays the board for one widget, in unit tests and without a browser. Create it before the widget's code runs:
 *
 * ```ts
 * const host = createTestHost(checklistWidget);
 * await import('./src/main');
 * await host.ready();
 * expect(await host.callAction('add_items', { texts: ['Milk'] })).toEqual({ added: 1 });
 * ```
 *
 * It keeps the same rules as the board: patches are merged and answered in order, refused updates are rolled back,
 * an action's changes are written in one step, and undo leaves newer changes of others alone. It doesn't check
 * schemas; see `validate`.
 */
export function createTestHost<T extends UpmadeWidgetTypes = any>(
  definition: UpmadeWidgetDefinition<T>,
  options: UpmadeWidgetTestHostOptions<T> = {},
): UpmadeWidgetTestHost<T> {
  const { validate, services = {}, resources = {} } = options;
  const objectId = 'test-widget';
  const currentVersion = definition.data.version;
  const storedVersion = options.dataVersion ?? currentVersion;
  if (storedVersion > currentVersion) {
    throw new Error(
      `The data has version ${storedVersion}, but the widget only knows versions up to ${currentVersion}.`,
    );
  }
  const start = options.dataVersion === undefined ? definition.data.initial : {};
  let data = copyJsonObject(applyPatch(start, (options.data ?? {}) as object), false);
  let reported = data;
  let context: UpmadeWidgetContext = { ...defaultContext(definition), ...options.context };
  let sentContext = context;
  let isConnected = false;
  /** Changes before the page has its first data are sent once it has. */
  let isInitialized = false;
  let summary = '';
  let lastMessage = 0;
  const history = new TestHistory();
  const assets = new Map<string, Blob>();
  const downloads: { name: string; blob: Blob }[] = [];
  const running = new Set<'agent' | 'app'>();
  const dataListeners = new Set<(data: T['data']) => void>();

  let setReady!: () => void;
  const isReady = new Promise<void>(resolve => (setReady = resolve));
  const waitUntilReady = async () => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const isMissing = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        if (!isConnected) {
          reject(
            new Error(
              'No widget has called connect() since createTestHost(). A file runs only when it is imported for the ' +
                'first time. Use one test host per test file, or call vi.resetModules() or jest.resetModules() ' +
                'before the next one.',
            ),
          );
        }
      }, CONNECT_TIME);
    });
    try {
      await Promise.race([isReady, isMissing]);
    } finally {
      clearTimeout(timer);
    }
  };

  const setData = (next: Data) => {
    if (next !== data) {
      data = next;
      dataListeners.forEach(listener => listener(data as T['data']));
    }
  };

  /** The difference to what the page was told last. */
  const report = (): UpmadeWidgetJsonPatch => {
    const patch = diff(reported, data);
    reported = data;
    return patch;
  };

  const setContext = (changes: Partial<UpmadeWidgetContext>) => {
    context = { ...context, ...changes };
    if (isInitialized) {
      connection.notify('ui/notifications/host-context-changed', changes);
    }
  };

  const updateHistoryContext = () => {
    const { canUndo, canRedo } = history;
    if (canUndo !== context.canUndo || canRedo !== context.canRedo) {
      setContext({ canUndo, canRedo });
    }
  };

  /** Writes patches as one step, or nothing if the result isn't valid. */
  const write = (patches: unknown[], step?: { group?: string }) => {
    const copies = patches.map(patch => copyJsonObject(patch, true));
    const next = copies.reduce(applyPatch<Data>, data);
    const problem = next === data ? undefined : validate?.(next as T['data']);
    if (problem) {
      throw new UpmadeWidgetError({
        code: 'invalid',
        ...(typeof problem === 'string' ? { message: problem } : problem),
      });
    }
    if (next !== data && step) {
      history.record(data, next, step.group);
    }
    setData(next);
  };

  const sendChange = (origin: ChangeOrigin) => {
    const patch = isInitialized ? report() : {};
    if (!isEmpty(patch)) {
      connection.notify('upmade/data/changed', { patch, origin });
    }
  };

  const travel = (action: 'undo' | 'redo') => {
    setData(history[action](data));
    sendChange('history');
    updateHistoryContext();
  };

  const convert = async (old: object, version: number): Promise<Data> => {
    const result = await connection.request('upmade/data/convert', {
      data: old as Data,
      version,
      targetVersion: currentVersion,
    });
    return copyJsonObject(result.data, false);
  };

  const loadResource = async (name: string): Promise<Blob> => {
    // A path, if the definition isn't built.
    const loader: unknown = definition.resources?.[name];
    const content = resources[name] ?? (typeof loader === 'function' ? await loader() : undefined);
    if (content === undefined) {
      const message = loader
        ? `The definition isn't built, so createTestHost() needs the resource "${name}" in "resources".`
        : `The widget has no resource "${name}".`;
      throw new UpmadeWidgetError({ code: 'not-found', message });
    }
    if (typeof content === 'function') {
      throw new UpmadeWidgetError({
        code: 'failed',
        message: `"${name}" is a function in this test, which only import() can use. load() needs the file's content.`,
      });
    }
    return content instanceof Blob ? content : new Blob([content as string]);
  };

  /** Runs one request with a time limit that starts when the widget is ready. */
  const withTimeout = async <V>(
    time: number,
    signal: AbortSignal | undefined,
    run: (signal: AbortSignal) => Promise<V>,
  ): Promise<V> => {
    const controller = new AbortController();
    const abort = () => controller.abort(signal!.reason);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const limit = (ms: number, message: string) => {
      clearTimeout(timer);
      timer = setTimeout(() => controller.abort(new UpmadeWidgetError({ code: 'failed', message })), ms);
    };
    const aborted = new Promise<never>((_resolve, reject) => {
      controller.signal.addEventListener('abort', () => reject(controller.signal.reason), { once: true });
    });
    if (signal?.aborted) {
      abort();
    }
    signal?.addEventListener('abort', abort, { once: true });
    try {
      limit(UPMADE_WIDGET_LIMITS.readyTime, 'The widget did not call ready() in time.');
      await Promise.race([waitUntilReady(), aborted]);
      limit(time, 'The widget took too long.');
      return await Promise.race([run(controller.signal), aborted]);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
    }
  };

  let port: WidgetPort;
  const scope = globalThis as { [key: symbol]: WidgetPort | undefined };
  const portKey = Symbol.for(UPMADE_WIDGET_PORT);
  let pagePort: WidgetPort | undefined;
  if (options.port) {
    port = options.port;
  } else {
    [port, pagePort] = createPortPair();
    pagePort.importResource = async name => {
      const script = resources[name];
      return typeof script === 'function' ? script() : importText(await (await loadResource(name)).text());
    };
    scope[portKey] = pagePort;
  }

  const connection = new Connection<
    UpmadeWidgetHostRequests,
    UpmadeWidgetHostNotifications,
    UpmadeWidgetRequests,
    UpmadeWidgetNotifications
  >(port, {
    requests: {
      async 'ui/initialize'() {
        isConnected = true;
        if (storedVersion < currentVersion) {
          setData(await convert(data, storedVersion));
          // The board is read-only until the converted data is stored.
          sentContext = { ...context, readOnly: true };
        } else {
          sentContext = context;
        }
        reported = data;
        return {
          protocolVersion: UPMADE_WIDGET_PROTOCOL_VERSION,
          widget: { id: definition.id, objectId },
          data,
          context: sentContext,
          services: Object.keys(services),
        };
      },
      'upmade/data/update'({ patches, group, history: isStep = true }) {
        if (context.readOnly) {
          throw new UpmadeWidgetError({ code: 'read-only', message: 'The widget is read-only.' });
        }
        write(patches, isStep ? { group } : undefined);
        const patch = report();
        void Promise.resolve().then(updateHistoryContext);
        return { patch };
      },
      'upmade/assets/put'({ blob }) {
        const id = `asset-${assets.size + 1}`;
        assets.set(id, withReaders(blob));
        return { id };
      },
      'upmade/assets/get'({ id }) {
        const blob = assets.get(id);
        if (!blob) {
          throw new UpmadeWidgetError({ code: 'not-found', message: `There is no asset "${id}".` });
        }
        return { blob: withReaders(blob) };
      },
      async 'upmade/resources/get'({ name }) {
        return { blob: withReaders(await loadResource(name)) };
      },
      'ui/download-file'({ blob, name }) {
        downloads.push({ blob: withReaders(blob), name });
        return {};
      },
      async 'upmade/services/call'({ name, input }, signal) {
        const service = Object.hasOwn(services, name) ? services[name] : undefined;
        if (!service) {
          throw new UpmadeWidgetError({ code: 'not-allowed', message: `The app doesn't provide "${name}".` });
        }
        const [caller = 'user'] = running;
        return { output: await service(input, { objectId, caller, signal }) };
      },
    },
    notifications: {
      'ui/notifications/initialized': () => {
        isInitialized = true;
        if (sentContext !== context) {
          connection.notify('ui/notifications/host-context-changed', context);
        }
        sendChange('remote');
      },
      'upmade/ready': () => setReady(),
      'upmade/history': ({ action }) => travel(action),
      'upmade/summary': ({ text }) => {
        summary = text;
      },
    },
  });
  const receive = port.onmessage!;
  port.onmessage = event => {
    lastMessage = Date.now();
    receive(event);
  };

  return {
    get data() {
      return data as T['data'];
    },
    get context() {
      return context;
    },
    get summary() {
      return summary;
    },
    assets,
    downloads,
    onDataChange(fn) {
      dataListeners.add(fn);
      return () => void dataListeners.delete(fn);
    },
    ready: waitUntilReady,
    async settled() {
      const quiet = UPMADE_WIDGET_LIMITS.updateInterval * 1.5;
      const started = Date.now();
      do {
        await new Promise(resolve => setTimeout(resolve, quiet / 3));
      } while (Date.now() - Math.max(started, lastMessage) < quiet);
    },
    update(patch, origin = 'remote') {
      write([patch], origin === 'user' ? {} : undefined);
      sendChange(origin);
      updateHistoryContext();
    },
    setContext,
    undo: () => travel('undo'),
    redo: () => travel('redo'),
    callAction(name, input, { caller = 'agent', signal } = {}) {
      const action = (
        definition.actions as { [name: string]: { timeoutMs?: number; annotations?: object } } | undefined
      )?.[name];
      return withTimeout(action?.timeoutMs ?? UPMADE_WIDGET_LIMITS.actionTime, signal, async limited => {
        running.add(caller);
        try {
          const result = await connection.request('tools/call', { name, arguments: input, caller }, limited);
          if (result.isError) {
            throw new UpmadeWidgetError({ code: 'failed', message: result.message ?? 'The action failed.' });
          }
          const { readOnlyHint } = (action?.annotations ?? {}) as { readOnlyHint?: boolean };
          if (result.patches.length && (readOnlyHint || context.readOnly)) {
            throw new UpmadeWidgetError({ code: 'read-only', message: `"${name}" must not change the data.` });
          }
          const isApp = caller === 'app';
          write(result.patches, isApp ? {} : undefined);
          sendChange(isApp ? 'user' : 'agent');
          updateHistoryContext();
          return result.structuredContent as never;
        } finally {
          running.delete(caller);
        }
      });
    },
    runExport: (id, { signal } = {}) =>
      withTimeout(UPMADE_WIDGET_LIMITS.exportTime, signal, async limited =>
        withReaders((await connection.request('upmade/exports/run', { id }, limited)).blob),
      ),
    convert: async (old, version) => (await convert(old, version)) as T['data'],
    dispose() {
      if (pagePort && scope[portKey] === pagePort) {
        delete scope[portKey];
      }
      connection.close('The test host was disposed.');
    },
  };
}
