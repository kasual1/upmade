/*
 * The widget format. The parts that the board needs too are copied to @upmade/core's `widget.interface.ts`;
 * compat/widget.compat.ts checks that both still match.
 */

/** A JSON Schema (2020-12). Branches of `oneOf` need a shared `const` property, such as `kind`. */
export type UpmadeJsonSchema = { readonly [keyword: string]: unknown };

/** A text, or one per locale. `en` is the fallback and what agents read; "de-AT" falls back to "de", then "en". */
export type UpmadeLocalizedText = string | ({ readonly en: string } & { readonly [locale: string]: string });

/** One interface per widget, used by its definition, its code in the iframe and the app. */
export interface UpmadeWidgetTypes {
  /** The shared data: JSON without `null` (except inside arrays). */
  data: object;
  /** e.g. `{ add_items: { input: { texts: string[] }; output: { added: number } } }`. */
  actions?: object;
  /** e.g. `{ 'currency-rates': { input: { base: string }; output: { usd: number } } }`. */
  services?: object;
  /** e.g. `'csv' | 'xlsx'`. */
  exports?: string;
  /** e.g. `'pdf' | 'inter.ttf'`. */
  resources?: string;
}

type Part<T, P extends string> = T extends { [K in P]: infer V } ? V : {};
type IsAny<T> = 0 extends 1 & T ? true : false;
type Names<T, P extends string> = IsAny<T> extends true ? string : keyof Part<T, P> & string;
/** `any` for a widget whose types aren't known, so that a list of registrations takes services with typed inputs. */
type Input<T, P extends string, K> =
  IsAny<T> extends true
    ? any
    : K extends keyof Part<T, P>
      ? Part<T, P>[K] extends { input: infer I }
        ? I
        : {}
      : unknown;
type Output<T, P extends string, K> = K extends keyof Part<T, P>
  ? Part<T, P>[K] extends { output: infer O }
    ? O
    : void
  : unknown;
type Async<V> = V | Promise<V>;

/** The names of a widget's actions. */
export type UpmadeWidgetActionName<T> = Names<T, 'actions'>;
/** The input of one action. */
export type UpmadeWidgetActionInput<T, K> = Input<T, 'actions', K>;
/** The result of one action. */
export type UpmadeWidgetActionOutput<T, K> = Output<T, 'actions', K>;

/** A JSON Merge Patch (RFC 7396): objects are merged, other values and arrays are replaced, `null` removes a key. */
export type UpmadeWidgetPatch<V> = V extends readonly unknown[]
  ? V
  : V extends object
    ? { [K in keyof V]?: UpmadeWidgetPatch<V[K]> | null }
    : V;

/** Something agents and the app can do with a widget: an MCP tool without its name. */
export interface UpmadeWidgetAction {
  title?: UpmadeLocalizedText;
  /** What the action does and returns, for agents. At most 1,000 characters. */
  description: string;
  /** The input, always an object. */
  inputSchema: UpmadeJsonSchema;
  /** The result. Agents read at most 50,000 characters of it, so let them ask for a part of something long. */
  outputSchema?: UpmadeJsonSchema;
  /** An action with `readOnlyHint` can't change the data. */
  annotations?: { readOnlyHint?: boolean };
  /** Example inputs, shown to agents. */
  examples?: readonly object[];
  /** How long the action may take in milliseconds. 30,000 when omitted, at most 300,000. */
  timeoutMs?: number;
}

/** What an author writes in `widget.config.ts`. */
export interface UpmadeWidgetConfig<T extends UpmadeWidgetTypes> {
  /**
   * e.g. `acme.checklist`: lowercase parts with letters, digits and `-`, joined by dots, at most 64 characters.
   * Stored on boards, so it never changes. `upmade.` is reserved.
   */
  id: string;
  /** At most 60 characters per language. */
  title: UpmadeLocalizedText;
  /** One sentence for people and agents. At most 200 characters per language. */
  description: UpmadeLocalizedText;
  /** A `data:image/` URL, or the name of a built-in icon. */
  icon?: string;
  /** In pixels. */
  size: { width: number; height: number; minWidth?: number; minHeight?: number };
  /** The code that runs in the iframe, relative to this file. */
  entry: string;
  /**
   * Large files loaded on demand, e.g. `{ pdf: './src/pdf.ts', 'inter.ttf': './fonts/Inter.ttf' }`. Without `./` at
   * the start it is a file in an npm package: `{ 'engine.wasm': 'library/dist/engine.wasm' }`.
   */
  resources?: { [K in T['resources'] & string]: string };
  /** `version` is a whole number from 1. Raise it with a migration when the shape of the data changes. */
  data: { version: number; schema: UpmadeJsonSchema; initial: T['data'] };
  actions?: { [K in Names<T, 'actions'>]: UpmadeWidgetAction };
  exports?: { [K in T['exports'] & string]: { title: UpmadeLocalizedText; extension: string; mimeType: string } };
  /**
   * `instructions` (at most 4,000 characters) explain the widget to agents. `data` says how they use the data
   * directly: `'write'` (default) reads and patches it, `'read'` changes it through actions only, `'none'` leaves
   * agents the actions and the summary.
   */
  agents?: { instructions?: string; data?: 'write' | 'read' | 'none' };
  /** What the widget needs beyond its own data. The app decides; the widget has to work without it. */
  permissions?: {
    /** Plain host names with an optional port, reached over https and wss. */
    network?: readonly { host: string; reason: string }[];
    services?: {
      [K in Names<T, 'services'>]: {
        reason: string;
        inputSchema?: UpmadeJsonSchema;
        outputSchema?: UpmadeJsonSchema;
      };
    };
  };
}

/** What the iframe loads. */
export interface UpmadeWidgetContent {
  readonly html?: string;
  readonly css?: string;
  /** One ES module without imports. */
  readonly script: string;
}

/** What a built package exports: branded, deeply frozen, with loaders in place of `entry` and `resources`. */
export interface UpmadeWidgetDefinition<T extends UpmadeWidgetTypes = any> extends Readonly<
  Omit<UpmadeWidgetConfig<T>, 'entry' | 'resources'>
> {
  /** The version of the widget format. */
  readonly apiVersion: number;
  /** The package's version, for messages only. */
  readonly version: string;
  readonly content: () => Promise<UpmadeWidgetContent>;
  readonly resources?: { readonly [name: string]: () => Promise<string | Uint8Array> };
  /** Types only, never set. Carries `T` between the two copies of these types. */
  readonly __types?: T;
}

/** What `upmade-widget build` passes to `defineWidget` in place of an author's `UpmadeWidgetConfig`. */
export type UpmadeWidgetBuiltConfig<T extends UpmadeWidgetTypes> = Omit<UpmadeWidgetConfig<T>, 'entry' | 'resources'> &
  Pick<UpmadeWidgetDefinition<T>, 'version' | 'content' | 'resources'> & {
    /** The format the widget was built for. The current one when omitted. */
    apiVersion?: number;
  };

// The iframe's side

/** What a widget knows about its surroundings. */
export interface UpmadeWidgetContext {
  /** `tokens` are CSS values. They are also set as CSS variables: `colorBackground` as `--upmade-color-background`. */
  theme: { name: string; isDark: boolean; tokens: Record<string, string> };
  /** e.g. `de-AT`. */
  locale: string;
  /** The name of this widget on the board. */
  name: string;
  /** Updates are refused while this is `true`. */
  readOnly: boolean;
  /** Whether the person has selected the widget and can use it. */
  active: boolean;
  canUndo: boolean;
  canRedo: boolean;
  /** In CSS pixels. */
  size: { width: number; height: number };
}

/** Why an update or a request failed. */
export type UpmadeWidgetErrorCode =
  'invalid' | 'gone' | 'too-large' | 'read-only' | 'not-found' | 'not-allowed' | 'failed';

/** What a rejected promise of the client carries. */
export interface UpmadeWidgetErrorData {
  code: UpmadeWidgetErrorCode;
  message: string;
  /** Where the data is wrong, as a JSON Pointer such as `/items/a/text`. */
  path?: string;
}

/** Who changed the data. `rejected`: an own update was refused and rolled back. */
export type UpmadeWidgetChangeOrigin = 'self' | 'user' | 'agent' | 'remote' | 'history' | 'rejected';

export interface UpmadeWidgetData<D> {
  /** The data, frozen. Unchanged parts keep their identity. */
  get(): Readonly<D>;
  /**
   * Shows the change at once and resolves when the board has accepted it. Each update is one undo step; consecutive
   * updates with the same `group` share one. `history: false` keeps an update out of the undo history.
   *
   * Rejects with `{ code: 'invalid' | 'gone' | 'too-large' | 'read-only', path?, message }` after rolling the change
   * back. A rejection is logged, so the promise can be ignored.
   */
  update(patch: UpmadeWidgetPatch<D>, options?: { group?: string; history?: boolean }): Promise<void>;
}

export interface UpmadeWidgetChange<D> {
  data: Readonly<D>;
  /** Exactly what changed since the last call; removed keys are `null`. Empty if a rejection changed nothing. */
  patch: UpmadeWidgetPatch<D>;
  origin: UpmadeWidgetChangeOrigin;
}

export interface UpmadeWidgetActionContext<D> {
  /**
   * The data with the action's own changes. They are written in one step when the handler succeeds and dropped when
   * it throws. Use this one after the first `await`, where `widget.data` is the person's again.
   */
  data: UpmadeWidgetData<D>;
  /** Aborted when the caller stops the action or its time is up. */
  signal: AbortSignal;
  caller: 'agent' | 'app';
}

/** The handlers a widget passes to `connect()`. */
export interface UpmadeWidgetClientOptions<T extends UpmadeWidgetTypes> {
  /**
   * `migrations[2]` turns data of version 1 into version 2. They get frozen data, return new data and must give the
   * same result every time, so no random ids.
   */
  migrations?: { [toVersion: number]: (data: any) => any };
  /**
   * One handler per action. It returns JSON, of which agents read at most 50,000 characters. An error's message goes to
   * the caller. Don't wait for layout or animation frames.
   */
  actions?: {
    [K in Names<T, 'actions'>]: (
      input: Input<T, 'actions', K>,
      context: UpmadeWidgetActionContext<T['data']>,
    ) => Async<Output<T, 'actions', K>>;
  };
  /** One handler per export format. */
  exports?: {
    [K in T['exports'] & string]: (context: { data: Readonly<T['data']>; signal: AbortSignal }) => Async<Blob>;
  };
}

/** What `connect()` resolves with. */
export interface UpmadeWidgetClient<T extends UpmadeWidgetTypes> {
  data: UpmadeWidgetData<T['data']> & {
    /** Called after every change, own ones included, but not right away. Returns a function that ends it. */
    subscribe(fn: (change: UpmadeWidgetChange<T['data']>) => void): () => void;
  };
  readonly context: UpmadeWidgetContext;
  /** Called after every change, but not right away. Returns a function that ends it. */
  onContextChange(fn: (context: UpmadeWidgetContext) => void): () => void;
  /** Call this once the widget can work. Actions and exports wait for it. */
  ready(): void;
  /** Undoes the person's last step on the board. */
  undo(): void;
  redo(): void;
  /**
   * Connects an `<input>`, a `<textarea>` or a `contenteditable` element (as plain text) to one text in the data,
   * e.g. `bindText(title, ['items', id, 'text'])`. Keeps the caret in place, waits for input methods, makes each
   * focus session one undo step and sends Ctrl+Z to the board. Returns a function that ends it.
   *
   * With a `group`, typing shares its undo step with other updates of this group that come right before or after it,
   * e.g. with the update that created the text.
   */
  bindText(element: HTMLElement, path: readonly string[], options?: { group?: string }): () => void;
  /** Describes the widget's content to agents in at most 300 characters. Kept in memory, never stored. */
  setSummary(text: string): void;
  resources: {
    /** Loads one of the definition's `resources` as bytes. */
    load(name: T['resources'] & string): Promise<Uint8Array<ArrayBuffer>>;
    /** Loads a script from the definition's `resources` once and returns its exports. */
    import(name: T['resources'] & string): Promise<any>;
  };
  /** Files stored with the board. Put the returned reference into the data as it is. */
  assets: {
    put(blob: Blob): Promise<{ $asset: string }>;
    get(ref: { $asset: string }): Promise<Blob>;
  };
  files: {
    /** Downloads a file for the person. */
    save(blob: Blob, name: string): Promise<void>;
  };
  /** Functions the app provides. Inputs and results may contain `Blob`s. */
  services: {
    has(name: Names<T, 'services'>): boolean;
    call<K extends Names<T, 'services'>>(
      name: K,
      input: Input<T, 'services', K>,
      options?: { signal?: AbortSignal },
    ): Promise<Output<T, 'services', K>>;
  };
}
