/*
 * The widget format as the board needs it. Copied from @upmade/widget's `types.ts`, which @upmade/core must not import;
 * libs/widget/compat/widget.compat.ts checks that both still match.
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
type Input<T, P extends string, K> = IsAny<T> extends true ? any : K extends keyof Part<T, P> ? (Part<T, P>[K] extends { input: infer I } ? I : {}) : unknown;
type Output<T, P extends string, K> = K extends keyof Part<T, P> ? (Part<T, P>[K] extends { output: infer O } ? O : void) : unknown;
type Async<V> = V | Promise<V>;

/** The names of a widget's actions. */
export type UpmadeWidgetActionName<T> = Names<T, 'actions'>;
/** The input of one action. */
export type UpmadeWidgetActionInput<T, K> = Input<T, 'actions', K>;
/** The result of one action. */
export type UpmadeWidgetActionOutput<T, K> = Output<T, 'actions', K>;

/** A JSON Merge Patch (RFC 7396): objects are merged, other values and arrays are replaced, `null` removes a key. */
export type UpmadeWidgetPatch<V> = V extends readonly unknown[] ? V : V extends object ? { [K in keyof V]?: UpmadeWidgetPatch<V[K]> | null } : V;

/** Something agents and the app can do with a widget: an MCP tool without its name. */
export interface UpmadeWidgetAction {
  title?: UpmadeLocalizedText;
  /** What the action does and returns, for agents. At most 1,000 characters. */
  description: string;
  /** The input, always an object. */
  inputSchema: UpmadeJsonSchema;
  outputSchema?: UpmadeJsonSchema;
  /** An action with `readOnlyHint` can't change the data. */
  annotations?: { readOnlyHint?: boolean };
  /** Example inputs, shown to agents. */
  examples?: readonly object[];
  /** How long the action may take in milliseconds. 30,000 when omitted, at most 300,000. */
  timeoutMs?: number;
}

/** What the iframe loads. */
export interface UpmadeWidgetContent {
  readonly html?: string;
  readonly css?: string;
  /** One ES module without imports. */
  readonly script: string;
}

/** An installed widget, made by `defineWidget` of @upmade/widget: branded and deeply frozen. */
export interface UpmadeWidgetDefinition<T extends UpmadeWidgetTypes = any> {
  /** The version of the widget format. */
  readonly apiVersion: number;
  /** e.g. `acme.checklist`. Stored on boards, so it never changes. */
  readonly id: string;
  /** The package's version, for messages only. */
  readonly version: string;
  readonly title: UpmadeLocalizedText;
  readonly description: UpmadeLocalizedText;
  /** A `data:image/` URL, or the name of a built-in icon. */
  readonly icon?: string;
  /** In pixels. */
  readonly size: { width: number; height: number; minWidth?: number; minHeight?: number };
  readonly content: () => Promise<UpmadeWidgetContent>;
  /** Large files loaded on demand. */
  readonly resources?: { readonly [name: string]: () => Promise<string | Uint8Array> };
  readonly data: { version: number; schema: UpmadeJsonSchema; initial: T['data'] };
  readonly actions?: { [K in Names<T, 'actions'>]: UpmadeWidgetAction };
  readonly exports?: { [K in T['exports'] & string]: { title: UpmadeLocalizedText; extension: string; mimeType: string } };
  /**
   * `instructions` explain the widget to agents. `data` says how they use the data directly: `'write'` (default)
   * reads and patches it, `'read'` changes it through actions only, `'none'` leaves agents the actions and the
   * summary.
   */
  readonly agents?: { instructions?: string; data?: 'write' | 'read' | 'none' };
  /** What the widget asks for beyond its own data. Nothing is granted until the app approves it. */
  readonly permissions?: {
    network?: readonly { host: string; reason: string }[];
    services?: { [K in Names<T, 'services'>]: { reason: string; inputSchema?: UpmadeJsonSchema; outputSchema?: UpmadeJsonSchema } };
  };
  /** Types only, never set. Carries `T` between the two copies of these types. */
  readonly __types?: T;
}

/** What a service learns about the call. */
export interface UpmadeWidgetServiceContext {
  /** The widget on the board that calls the service. */
  objectId: string;
  /** `agent` and `app` during an action or export they run, otherwise `user`. That doesn't prove that a person clicked. */
  caller: 'user' | 'agent' | 'app';
  /** Aborted when the widget cancels the call, the action behind it is stopped or the widget is removed. */
  signal: AbortSignal;
}

/** A widget with what it may use. */
export interface UpmadeWidgetOptions<T extends UpmadeWidgetTypes = any> {
  widget: UpmadeWidgetDefinition<T>;
  /** The servers it may reach, as plain host names with an optional port. Only those it declares are approved. */
  network?: readonly string[];
  /** The services it may call. Providing a function approves it. They run in the app, so keys stay out of the widget. */
  services?: { [K in Names<T, 'services'>]?: (input: Input<T, 'services', K>, context: UpmadeWidgetServiceContext) => Async<Output<T, 'services', K>> };
  /** Whether agents may use it. Defaults to `true`. */
  agents?: boolean;
  /** Whether the insert menus offer it. Defaults to `true`. */
  insertable?: boolean;
}

/** An entry of the `widgets` prop. */
export type UpmadeWidgetRegistration = UpmadeWidgetDefinition | UpmadeWidgetOptions;

/** A registered widget as menus show it, in the editor's language. */
export interface UpmadeWidgetInfo {
  id: string;
  title: string;
  description: string;
  /** A `data:image/` URL, or the name of an icon. */
  icon: string;
  /** The size it is added in, in pixels. */
  size: { width: number; height: number };
  /** Whether the insert menus offer it. */
  isInsertable: boolean;
}
