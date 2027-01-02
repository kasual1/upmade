import {
  UPMADE_WIDGET_LIMITS,
  UPMADE_WIDGET_PROTOCOL_VERSION,
  type UpmadeWidgetHostNotifications,
  type UpmadeWidgetHostRequests,
  type UpmadeWidgetJsonPatch,
  type UpmadeWidgetNotifications,
  type UpmadeWidgetRequests,
} from '../protocol';
import { Connection, type ConnectionHandlers } from '../shared/connection';
import { toErrorData } from '../shared/errors';
import { copyJson, copyJsonObject } from '../shared/json';
import type {
  UpmadeWidgetActionContext,
  UpmadeWidgetClient,
  UpmadeWidgetClientOptions,
  UpmadeWidgetContext,
  UpmadeWidgetTypes,
} from '../types';
import { bindText } from './bind-text';
import { takePort } from './port';
import { SharedData, StagedData, type UpdateOptions } from './shared-data';

declare const SDK_VERSION: string;

type Requests = UpmadeWidgetHostRequests;
type Handlers = ConnectionHandlers<Requests, UpmadeWidgetHostNotifications>;

/** The options without their types: names come from the board and may not exist. */
interface AnyOptions {
  migrations?: Record<number, (data: unknown) => unknown>;
  actions?: Record<string, (input: unknown, context: UpmadeWidgetActionContext<any>) => unknown>;
  exports?: Record<string, (context: { data: object; signal: AbortSignal }) => unknown>;
}

const own = <V>(record: Record<string, V> | undefined, key: string): V | undefined =>
  record && Object.hasOwn(record, key) ? record[key] : undefined;

/** Makes the theme available to CSS: `colorText` as `--upmade-color-text`, plus `data-upmade-theme`. */
function applyTheme(next: UpmadeWidgetContext, previous?: UpmadeWidgetContext): void {
  if (typeof document === 'undefined') {
    return;
  }
  const { dataset, style } = document.documentElement;
  const variable = (token: string) => `--upmade-${token.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`)}`;
  for (const token of Object.keys(previous?.theme.tokens ?? {})) {
    style.removeProperty(variable(token));
  }
  for (const [token, value] of Object.entries(next.theme.tokens)) {
    style.setProperty(variable(token), value);
  }
  dataset['upmadeTheme'] = style.colorScheme = next.theme.isDark ? 'dark' : 'light';
  document.documentElement.lang = next.locale;
}

/** Runs the migrations `version + 1` to `targetVersion`, each on frozen data. */
function convert(
  migrations: AnyOptions['migrations'],
  { data, version, targetVersion }: Requests['upmade/data/convert']['params'],
) {
  let converted = copyJsonObject(data, false);
  for (let next = version + 1; next <= targetVersion; next++) {
    const migration = migrations?.[next];
    try {
      if (!migration) {
        throw new Error(`connect() got no migrations[${next}].`);
      }
      converted = copyJsonObject(migration(converted), false);
    } catch (error) {
      const { message } = toErrorData(error);
      throw new Error(`The data could not be converted to version ${next}. ${message}`, { cause: error });
    }
  }
  return { data: converted };
}

/**
 * Connects the page to the board. Call it once, at the start of the widget's code, with the handlers for its actions,
 * exports and migrations. Call `ready()` on the result once the widget can work.
 */
export async function connect<T extends UpmadeWidgetTypes>(
  options: UpmadeWidgetClientOptions<T> = {},
): Promise<UpmadeWidgetClient<T>> {
  const { migrations, actions, exports } = options as AnyOptions;
  const port = await takePort();

  return new Promise((resolve, reject) => {
    let shared: SharedData;
    /** The action whose handler is running right now, before its first `await`. */
    let staged: StagedData | null = null;
    let context: UpmadeWidgetContext;
    let services: string[];
    let summary: string | undefined;
    const contextListeners = new Set<(context: UpmadeWidgetContext) => void>();
    const modules = new Map<string, Promise<unknown>>();

    const handlers: Handlers = {
      requests: {
        'upmade/data/convert': params => convert(migrations, params),

        async 'tools/call'({ name, arguments: input, caller }, signal) {
          const stage = new StagedData(shared);
          try {
            const handler = own(actions, name);
            if (!handler) {
              throw new Error(`The widget has no action "${name}".`);
            }
            const data = { get: () => stage.get(), update: (patch: unknown) => stage.update(patch) };
            let output: unknown;
            try {
              staged = stage;
              output = handler(input, { data, signal, caller });
            } finally {
              staged = null;
            }
            output = await output;
            const patches = stage.close();
            const structuredContent = output === undefined ? undefined : copyJson(output, true);
            // The board writes the patches now, so everything the person did before has to be there.
            shared.flush();
            return { structuredContent, patches };
          } catch (error) {
            return { isError: true, message: toErrorData(error).message, patches: [] };
          }
        },

        async 'upmade/exports/run'({ id }, signal) {
          const handler = own(exports, id);
          if (!handler) {
            throw new Error(`The widget has no export "${id}".`);
          }
          const blob = await handler({ data: shared.get(), signal });
          if (!(blob instanceof Blob)) {
            throw new Error(`The export "${id}" must return a Blob.`);
          }
          return { blob };
        },
      },
      notifications: {
        'upmade/data/changed': ({ patch, origin }) => shared.receive(patch, origin),
        'ui/notifications/host-context-changed': changes => {
          const previous = context;
          context = Object.freeze({ ...context, ...changes });
          if (changes.theme || changes.locale) {
            applyTheme(context, previous);
          }
          for (const listener of [...contextListeners]) {
            try {
              listener(context);
            } catch (error) {
              console.error(error);
            }
          }
        },
      },
    };

    const connection = new Connection<
      UpmadeWidgetRequests,
      UpmadeWidgetNotifications,
      Requests,
      UpmadeWidgetHostNotifications
    >(port, handlers, UPMADE_WIDGET_LIMITS.message);

    const travel = (action: 'undo' | 'redo') => {
      shared.flush();
      connection.notify('upmade/history', { action });
    };
    const undo = () => travel('undo');
    const redo = () => travel('redo');

    const loadResource = async (name: string): Promise<Blob> =>
      (await connection.request('upmade/resources/get', { name })).blob;

    const importResource = async (name: string): Promise<unknown> => {
      if (port.importResource) {
        return port.importResource(name);
      }
      const url = URL.createObjectURL(new Blob([await loadResource(name)], { type: 'text/javascript' }));
      try {
        return await import(/* @vite-ignore */ /* webpackIgnore: true */ url);
      } finally {
        URL.revokeObjectURL(url);
      }
    };

    const client: UpmadeWidgetClient<UpmadeWidgetTypes> = {
      data: {
        get: () => (staged ?? shared).get(),
        update: (patch, updateOptions) => (staged ?? shared).update(patch, updateOptions),
        subscribe: listener => shared.subscribe(listener),
      },
      get context() {
        return context;
      },
      onContextChange(listener) {
        contextListeners.add(listener);
        return () => void contextListeners.delete(listener);
      },
      ready: () => connection.notify('upmade/ready', {}),
      undo,
      redo,
      bindText(element, path, { group } = {}) {
        const binding = {
          get: client.data.get,
          update: (patch: UpmadeWidgetJsonPatch, updateOptions: UpdateOptions) =>
            void client.data.update(patch, updateOptions),
          subscribe: client.data.subscribe,
          undo,
          redo,
          isReadOnly: () => context.readOnly,
        };
        return bindText(element, path, binding, group);
      },
      setSummary(text) {
        const next = text.slice(0, UPMADE_WIDGET_LIMITS.summary);
        if (next !== summary) {
          summary = next;
          connection.notify('upmade/summary', { text: next });
        }
      },
      resources: {
        load: async name => new Uint8Array(await (await loadResource(name)).arrayBuffer()),
        import(name) {
          const loaded = modules.get(name) ?? importResource(name);
          modules.set(name, loaded);
          loaded.catch(() => modules.delete(name));
          return loaded;
        },
      },
      assets: {
        put: async blob => ({ $asset: (await connection.request('upmade/assets/put', { blob })).id }),
        async get({ $asset }) {
          // The board only gives out files that the data refers to, so it has to know the latest changes.
          shared.flush();
          return (await connection.request('upmade/assets/get', { id: $asset })).blob;
        },
      },
      files: {
        save: async (blob, name) => void (await connection.request('ui/download-file', { blob, name })),
      },
      services: {
        has: name => services.includes(name),
        call: async (name: string, input: unknown, callOptions?: { signal?: AbortSignal }) =>
          (await connection.request('upmade/services/call', { name, input }, callOptions?.signal)).output as never,
      },
    };

    connection.send(
      'ui/initialize',
      { protocolVersion: UPMADE_WIDGET_PROTOCOL_VERSION, sdkVersion: SDK_VERSION },
      {
        // Set up before the next message is handled: a change may follow directly.
        resolve(result) {
          if (result.protocolVersion !== UPMADE_WIDGET_PROTOCOL_VERSION) {
            reject(new Error(`[Upmade widget] The board speaks version ${result.protocolVersion} of the protocol.`));
            return;
          }
          ({ context, services } = result);
          Object.freeze(context);
          applyTheme(context);
          shared = new SharedData(
            result.data,
            (update, settle) => connection.send('upmade/data/update', update, settle),
            () => context.readOnly,
          );
          globalThis.addEventListener?.('pagehide', () => shared.flush());
          // The board handles its keys, such as undo, in a later listener. Earlier changes have to be there by then.
          globalThis.addEventListener?.('keydown', event => void ((event.ctrlKey || event.metaKey) && shared.flush()), true);
          connection.notify('ui/notifications/initialized', {});
          resolve(client as unknown as UpmadeWidgetClient<T>);
        },
        reject,
      },
    );
  });
}
