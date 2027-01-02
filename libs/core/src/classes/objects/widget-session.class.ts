import { UpmadeDownloadHelper } from '../../helpers/download.helper';
import { UpmadeWidgetDocumentHelper } from '../../helpers/widget-document.helper';
import { JsonHelper, type JsonObject, type JsonValue } from '../../helpers/json.helper';
import { JsonSchemaHelper } from '../../helpers/json-schema.helper';
import type { UpmadeJsonSchema, UpmadeWidgetContent, UpmadeWidgetDefinition } from '../../interfaces/widget.interface';
import type { UpmadeWidgetDataChangeEvent, UpmadeWidgetUpdateResult } from '../../interfaces/widget-data.interface';
import {
  UPMADE_WIDGET_LIMITS,
  UPMADE_WIDGET_PORT_MESSAGE,
  UPMADE_WIDGET_PROTOCOL_VERSION,
  type UpmadeWidgetContext,
  type UpmadeWidgetErrorCode,
  type UpmadeWidgetHostNotifications,
  type UpmadeWidgetInput,
  type UpmadeWidgetJsonPatch,
  type UpmadeWidgetNotifications,
  type UpmadeWidgetRequests,
} from '../../interfaces/widget-protocol.interface';
import type { UpmadeRegisteredWidget } from '../registries/widget.registry';
import type { UpmadeObjectMap } from '../structures/object-map.structure';
import { UpmadeWidgetDataMap } from '../structures/widget-data.structure';
import { UpmadeWidgetAssets } from './widget-assets.class';
import { UPMADE_WIDGET_CHECK_MESSAGE, UPMADE_WIDGET_DRAG_MESSAGE, UPMADE_WIDGET_FOCUS_MESSAGE, UPMADE_WIDGET_PRESS_MESSAGE, UPMADE_WIDGET_UNLOAD_MESSAGE } from './widget-bootstrap.script';
import { UpmadeWidgetConnection, type UpmadeWidgetConnectionHandlers } from './widget-connection.class';
import { UpmadeWidgetError } from './widget-error.class';
import type { UpmadeWidgetObject } from './widget-object.class';
import { UpmadeWidgetServiceCalls } from './widget-service-calls.class';
import type { UpmadeCore } from '../core/core.class';

/**
 * - `idle`: its page isn't loaded
 * - `loading`: the page is loading or hasn't called `ready()` yet
 * - `ready`: it can run actions and exports
 * - `failed`: it was stopped and shows a placeholder until it is reloaded
 */
export type UpmadeWidgetState = 'idle' | 'loading' | 'ready' | 'failed';

export interface UpmadeWidgetCallOptions {
  /** Who runs the action. Its changes are written as theirs. Defaults to `app`. */
  caller?: 'agent' | 'app';
  signal?: AbortSignal;
  /** Writes the action's changes in one step. By default they are written as a step of the user. */
  write?: (patches: readonly UpmadeWidgetJsonPatch[]) => UpmadeWidgetUpdateResult;
}

type Params<Method extends keyof UpmadeWidgetRequests> = Partial<UpmadeWidgetRequests[Method]['params']>;
type Result<Method extends keyof UpmadeWidgetRequests> = UpmadeWidgetRequests[Method]['result'];

/** How long after its `load` event a page may take to connect, in milliseconds. */
const LOAD_GRACE = 2_000;

/**
 * Browsers can run all widgets in one process. While many of them start, none can answer that its page is still ours, so
 * they get this many times as long for it.
 */
const CHECK_ROUNDS = 15;

/** Longest message of a failed action that is passed on. */
const MAX_MESSAGE = 2_000;

/** How long after the person has left a widget it may still save a file that takes time to make. */
const DOWNLOAD_GRACE = 60_000;

/** A widget can't fill the person's disk: more files than this within the time, in milliseconds, are refused. */
const MAX_DOWNLOADS = 10;
const DOWNLOAD_TIME = 60_000;

/** The code of each widget. Loaded once, and again after a failure. */
const contents = new WeakMap<UpmadeWidgetDefinition, Promise<UpmadeWidgetContent>>();

function loadContent(definition: UpmadeWidgetDefinition): Promise<UpmadeWidgetContent> {
  let content = contents.get(definition);
  if (!content) {
    content = definition.content().then(loaded => {
      if (typeof loaded?.script !== 'string') {
        throw new Error('Its content has no script.');
      }
      return loaded;
    });
    contents.set(definition, content);
    content.catch(() => contents.delete(definition));
  }
  return content;
}

const fail = (code: UpmadeWidgetErrorCode, message: string, path?: string): never => {
  throw new UpmadeWidgetError({ code, message, path });
};

const createToken = (): string => crypto.getRandomValues(new Uint32Array(4)).join('');

/** An own entry of a definition's actions, exports or resources. */
const ownEntry = <V>(entries: { readonly [name: string]: V } | undefined, name: string): V | undefined => (entries && Object.hasOwn(entries, name) ? entries[name] : undefined);

/**
 * A widget while it runs: its page, the connection to it and what the page knows. It belongs to the widget on the
 * board rather than to its object, which every synced change replaces, and outlives the page too.
 */
export class UpmadeWidgetSession {
  /** What the widget says about itself, for agents. Empty while it isn't running. */
  summary = '';

  private _state: UpmadeWidgetState = 'idle';
  private _isStarted = false;
  private _isClosed = false;
  private _object: UpmadeWidgetObject | null = null;
  private _iframe: HTMLIFrameElement | null = null;
  private _connection: UpmadeWidgetConnection | null = null;

  /** The widget that was loaded last, also if it failed. */
  private _widget: UpmadeRegisteredWidget | null = null;
  /** The widget whose page is in the iframe, and the token of the page. */
  private _page: { widget: UpmadeRegisteredWidget; content: UpmadeWidgetContent; token: string } | null = null;
  /** Counts the attempts to load the page, because its code may arrive after the next attempt has begun. */
  private _attempt = 0;
  private _hasRetried = false;
  /** The `load` events since the port has arrived. */
  private _loads = 0;
  /** What the page has to answer to prove that it is still ours. */
  private _check: string | null = null;
  private _loadTimer: ReturnType<typeof setTimeout> | undefined;
  private _connectTimer: ReturnType<typeof setTimeout> | undefined;

  /** The data the page has. */
  private _reported: JsonObject | null = null;
  private _hasAskedForData = false;
  /** Set while the page has converted data that isn't stored yet: what it was converted from. */
  private _conversion: { from: JsonObject; isRunning: boolean } | null = null;
  /** Changes written for the page's own update, which are its answer. */
  private _ownChanges: JsonObject[] | null = null;
  private _context: UpmadeWidgetContext | null = null;
  private _isDraggable: boolean | null = null;
  /** When the person has left the widget. */
  private _leftAt = -Infinity;
  /** When it saved its latest files. */
  private _downloads: number[] = [];
  private readonly _assets: UpmadeWidgetAssets;
  private readonly _serviceCalls: UpmadeWidgetServiceCalls;
  private readonly _waiting = new Set<() => void>();

  constructor(
    private readonly _core: UpmadeCore,
    private readonly _map: UpmadeObjectMap<any>,
    /** The widget's object ID. */
    readonly objectId: string,
  ) {
    this._assets = new UpmadeWidgetAssets(_core, () => this._reported);
    this._serviceCalls = new UpmadeWidgetServiceCalls(objectId);
  }

  get state(): UpmadeWidgetState {
    return this._state;
  }

  /** Whether the widget should have a page: it was visible or used before, and wasn't stopped. */
  get isRunning(): boolean {
    return this._isStarted && this._state !== 'failed';
  }

  /** Whether the page has its data, so that it can show something. */
  get isConnected(): boolean {
    return this._context !== null;
  }

  /** How long ago the person has left the widget, in milliseconds. 0 while they use it. */
  get unusedFor(): number {
    return this._context?.active ? 0 : performance.now() - this._leftAt;
  }

  /** Whether the page may not change the data yet, because its converted data isn't stored. */
  get isReadOnly(): boolean {
    return this._conversion !== null;
  }

  /** The widget's page. */
  buildDocument(): string {
    const { widget, content, token } = this._page!;
    return UpmadeWidgetDocumentHelper.build(content, { approvedHosts: widget.approvedHosts, token });
  }

  /** Gives the widget a page with the next render. It keeps it from then on, also outside the viewport. */
  start(): void {
    this._isStarted = true;
  }

  /** Loads the page again, also after it was stopped. */
  reload(): void {
    this._hasRetried = false;
    this._widget = null;
    if (this._iframe) {
      void this.load();
    } else {
      this.start();
      this.setState('idle');
    }
    this._core.rerender();
  }

  /** Connects to the object's iframe. An object that takes over the iframe of another keeps its page. */
  attach(object: UpmadeWidgetObject): void {
    this._object = object;
    if (this._iframe !== object.elementRef) {
      this.leaveIframe();
      this._iframe = object.elementRef;
      this._iframe.addEventListener('load', this.handleLoad);
    }
  }

  /** The object has lost its iframe, and its page with it. */
  detach(): void {
    this.disconnect('The widget was removed from the page.');
    this.leaveIframe();
    this._object = null;
    if (this._state !== 'failed') {
      this.setState('idle');
    }
  }

  /** The widget is no longer on the board. */
  close(): void {
    this._isClosed = true;
    this.detach();
    this.notifyWaiting();
  }

  /** Loads the widget's page into the iframe. */
  async load(): Promise<void> {
    const attempt = ++this._attempt;
    this.disconnect('The widget was loaded again.');
    this.setState('loading');
    const widget = this._core.widgetRegistry.get(this._object!.widgetId);
    if (!widget) {
      return;
    }
    this._widget = widget;
    try {
      const content = await loadContent(widget.definition);
      if (attempt === this._attempt && this._object) {
        this._page = { widget, content, token: createToken() };
        window.addEventListener('message', this.handleWindowMessage);
        this._object.showDocument();
      }
    } catch (error) {
      if (attempt === this._attempt) {
        this.stop('its code could not be loaded', error);
      }
    }
  }

  /** Tells the page what has changed around it, and loads it again if the widget was registered differently. */
  update(object: UpmadeWidgetObject): void {
    const widget = this._core.widgetRegistry.get(object.widgetId);
    if (widget && this._widget && !isSameWidget(widget, this._widget)) {
      this.reload();
      return;
    }
    if (this._connection) {
      this.updateDraggable(object);
      this.updateContext(object);
    }
  }

  /** Passes a change of the stored data on to the page. */
  handleDataChange({ patch, data, version, origin }: UpmadeWidgetDataChangeEvent): void {
    if (!this._reported) {
      return;
    }
    if (this._conversion) {
      void this.advanceConversion();
      return;
    }
    if (version !== this.targetVersion) {
      this.reload();
      return;
    }
    this._reported = data as JsonObject;
    if (this._ownChanges) {
      this._ownChanges.push(patch as JsonObject);
    } else {
      this._connection!.notify('upmade/data/changed', { patch, origin });
    }
  }

  /**
   * Runs an action of the widget and writes what it changes in one step. Starts the widget if needed. Rejects with an
   * `UpmadeWidgetError` if the input or the result doesn't match its schema, if the action fails and if it takes too long.
   */
  async callAction(name: string, input: unknown, { caller = 'app', signal, write }: UpmadeWidgetCallOptions = {}): Promise<unknown> {
    const { id, actions } = this.requireDefinition();
    const action = ownEntry(actions, name) ?? fail('not-found', `The widget "${id}" has no action "${name}".`);
    const checked = checkJson(action.inputSchema, input ?? {}, 'input', 'invalid');
    const isReadOnly = action.annotations?.readOnlyHint === true;
    const time = Math.min(action.timeoutMs ?? UPMADE_WIDGET_LIMITS.actionTime, UPMADE_WIDGET_LIMITS.actionTimeMax);

    this._assets.grant(checked);
    return this.run({ time, signal, writes: !isReadOnly }, async (connection, limited) => {
      const call = () => connection.request('tools/call', { name, arguments: checked, caller }, limited);
      const result = await this._serviceCalls.during({ caller, signal: limited }, call);
      if (result.isError) {
        fail('failed', typeof result.message === 'string' && result.message ? result.message.slice(0, MAX_MESSAGE) : `The action "${name}" failed.`);
      }
      const patches = Array.isArray(result.patches) ? result.patches : [];
      if (patches.length > 0 && isReadOnly) {
        fail('read-only', `The action "${name}" must not change the data.`);
      }
      const output = checkOutput(action.outputSchema, result.structuredContent, name);
      if (patches.length > 0) {
        const written = write ? write(patches) : this._map.updateWidgetData(this.objectId, patches);
        if ('error' in written) {
          throw new UpmadeWidgetError(written.error);
        }
      }
      return output;
    });
  }

  /**
   * Resolves once the widget can run actions and, with `writes`, its data can be changed. Starts the widget if needed.
   * Rejects with an `UpmadeWidgetError` if that takes longer than `time`.
   */
  async whenReady({ writes, time, signal }: { writes: boolean; time: number; signal?: AbortSignal }): Promise<void> {
    await this.run({ time, readyTime: time, signal, writes }, async () => undefined);
  }

  /** Runs one of the widget's exports and returns the file. Starts the widget if needed. */
  async runExport(exportId: string, { signal }: { signal?: AbortSignal } = {}): Promise<File> {
    const { id, exports } = this.requireDefinition();
    const { extension, mimeType } = ownEntry(exports, exportId) ?? fail('not-found', `The widget "${id}" has no export "${exportId}".`);
    return this.run({ time: UPMADE_WIDGET_LIMITS.exportTime, signal, writes: false }, async (connection, limited) => {
      const call = () => connection.request('upmade/exports/run', { id: exportId }, limited);
      const { blob } = await this._serviceCalls.during({ caller: 'app', signal: limited }, call);
      if (!(blob instanceof Blob)) {
        fail('failed', `The export "${exportId}" returned no file.`);
      }
      return new File([blob!], UpmadeDownloadHelper.toFileName(`${this._object!.title}.${extension}`), { type: mimeType });
    });
  }

  /** Stops the widget. It shows a placeholder until it is reloaded. */
  stop(reason: string, error?: unknown): void {
    console.error(`[Upmade] The widget "${this._object?.widgetId ?? this.objectId}" was stopped because ${reason}.`, ...(error === undefined ? [] : [error]));
    this._attempt++;
    this.disconnect(`The widget was stopped because ${reason}.`);
    this.setState('failed');
    this._core.rerender();
  }

  private updateContext(object: UpmadeWidgetObject): void {
    const previous = this._context;
    if (previous) {
      this._context = this.createContext(object);
      if (previous.active && !this._context.active) {
        this._leftAt = performance.now();
      }
      const changes = getChanges(previous, this._context);
      if (Object.keys(changes).length > 0) {
        this._connection!.notify('ui/notifications/host-context-changed', changes);
      }
    }
  }

  private setState(state: UpmadeWidgetState): void {
    this._state = state;
    this.notifyWaiting();
  }

  private notifyWaiting(): void {
    [...this._waiting].forEach(check => check());
  }

  private leaveIframe(): void {
    this._iframe?.removeEventListener('load', this.handleLoad);
    this._iframe = null;
  }

  /** Forgets the page and everything it was told. */
  private disconnect(reason: string): void {
    window.removeEventListener('message', this.handleWindowMessage);
    clearTimeout(this._loadTimer);
    clearTimeout(this._connectTimer);
    this._connection?.close(reason);
    this._connection = null;
    this._page = null;
    this._loads = 0;
    this._check = null;
    this._reported = null;
    this._hasAskedForData = false;
    this._conversion = null;
    this._context = null;
    this._isDraggable = null;
    this.summary = '';
  }

  /** Accepts the first port of the page, and what the start script reports without it. Nothing else is ever read. */
  private readonly handleWindowMessage = ({ source, data, ports }: MessageEvent): void => {
    if (!this._page || data?.token !== this._page.token) {
      return;
    }
    if (data.type === UPMADE_WIDGET_UNLOAD_MESSAGE) {
      this.replaceForeignPage();
    } else if (data.type === UPMADE_WIDGET_FOCUS_MESSAGE) {
      this._core.widgetManager.handleFocus(this._object!, data.hasFocus === true);
    } else if (data.type === UPMADE_WIDGET_PRESS_MESSAGE) {
      this._core.widgetManager.handlePress(this._object!);
    } else if (data.type === UPMADE_WIDGET_PORT_MESSAGE && !this._connection && source === this._iframe?.contentWindow && ports.length === 1) {
      clearTimeout(this._loadTimer);
      this._connection = new UpmadeWidgetConnection(ports[0], {
        requests: this.requests,
        notifications: this.notifications,
        violated: reason => this.stop(`it ${reason}`),
      });
      this._connectTimer = setTimeout(() => this.stop('its code did not call connect()'), UPMADE_WIDGET_LIMITS.readyTime);
      this.updateDraggable(this._object!);
    }
  };

  /**
   * Each page loads once. A `load` before the port is either that of our page, which can overtake the port, or of the
   * blank page an iframe starts with. So the first one after the port can still be ours, or already that of another page
   * the widget has opened. Only ours can answer over the port.
   */
  private readonly handleLoad = (): void => {
    if (!this._page) {
      return;
    }
    if (!this._connection) {
      this.replaceUnlessReported(1);
    } else if (++this._loads > 1) {
      this.replaceForeignPage();
    } else {
      this._check = createToken();
      this._iframe!.contentWindow?.postMessage({ type: UPMADE_WIDGET_CHECK_MESSAGE, check: this._check }, '*');
      this.replaceUnlessReported(CHECK_ROUNDS);
    }
  };

  /** In rounds, because a page that keeps the whole tab busy holds up its answer together with the timer. */
  private replaceUnlessReported(rounds: number): void {
    clearTimeout(this._loadTimer);
    this._loadTimer = setTimeout(() => (rounds > 1 ? this.replaceUnlessReported(rounds - 1) : this.replaceForeignPage()), LOAD_GRACE);
  }

  private replaceForeignPage(): void {
    if (!this._hasRetried) {
      this._hasRetried = true;
      void this.load();
      this._core.rerender();
    } else if (this._connection) {
      this.stop('its page was replaced by another one');
    } else {
      this.stop('its page could not start. If your app has a content security policy, it applies to widgets too and has to allow inline scripts');
    }
  }

  private readonly requests: UpmadeWidgetConnectionHandlers['requests'] = {
    'ui/initialize': () => this.initialize(),
    'upmade/data/update': params => this.updateData(params),
    'upmade/assets/put': async ({ blob }) => ({ id: await this._assets.put(requireFile(blob)) }),
    'upmade/assets/get': async ({ id }, signal) => ({ blob: await this._assets.get(String(id), signal) }),
    'upmade/resources/get': params => this.loadResource(params),
    'ui/download-file': params => this.saveFile(params),
    'upmade/services/call': async ({ name, input }, signal) => {
      const output = await this._serviceCalls.call(this._core.widgetRegistry.get(this._page!.widget.definition.id), String(name), input, signal);
      this._assets.grant(output);
      return { output };
    },
  };

  private readonly notifications: UpmadeWidgetConnectionHandlers['notifications'] = {
    'upmade/loaded': ({ check }) => {
      if (check === this._check) {
        clearTimeout(this._loadTimer);
      }
    },
    'ui/notifications/initialized': () => {
      // Not before the page knows its first data and context, which these changes are for.
      void this._map.whenFullySynced().then(() => this.advanceConversion());
      this._core.rerender();
    },
    'upmade/ready': () => {
      if (this._context && this._state === 'loading') {
        this.setState('ready');
      }
    },
    'upmade/history': ({ action }: Partial<UpmadeWidgetNotifications['upmade/history']>) => {
      if (action === 'undo' || action === 'redo') {
        this.handleInput({ type: action });
      }
    },
    'upmade/summary': ({ text }) => {
      this.summary = typeof text === 'string' ? text.slice(0, UPMADE_WIDGET_LIMITS.summary) : '';
    },
    'upmade/input': input => this.handleInput(input),
  };

  private handleInput(input: Partial<UpmadeWidgetInput>): void {
    if (this._object) {
      this._core.widgetManager.handleInput(this._object, input);
    }
  }

  private initialize(): Result<'ui/initialize'> | Promise<Result<'ui/initialize'>> {
    if (this._hasAskedForData) {
      fail('failed', 'The widget is connected already.');
    }
    this._hasAskedForData = true;
    clearTimeout(this._connectTimer);
    const { data, version } = this.readStored();
    return version < this.targetVersion ? this.initializeConverted() : this.shareData(data);
  }

  /** Converts data of an earlier version in the page. It stays read-only until the result is stored. */
  private async initializeConverted(): Promise<Result<'ui/initialize'>> {
    try {
      const { data, from } = await this.convertStored();
      this._conversion = { from, isRunning: false };
      return this.shareData(data);
    } catch (error) {
      if (this._connection) {
        this.stop('its data could not be converted', error);
      }
      throw error;
    }
  }

  private shareData(data: JsonObject): Result<'ui/initialize'> {
    const object = this._object!;
    this._reported = data;
    this._context = this.createContext(object);
    return {
      protocolVersion: UPMADE_WIDGET_PROTOCOL_VERSION,
      widget: { id: object.widgetId, objectId: this.objectId },
      data,
      context: this._context,
      services: [...this._page!.widget.services.keys()],
    };
  }

  private updateData({ patches, group, history }: Params<'upmade/data/update'>): Result<'upmade/data/update'> {
    if (!this._reported || this.isReadOnly) {
      fail('read-only', 'The data can not be changed yet.');
    }
    if (!Array.isArray(patches)) {
      fail('invalid', '"patches" must be an array.');
    }
    const before = this._reported!;
    const changes: JsonObject[] = (this._ownChanges = []);
    try {
      const result = this._map.updateWidgetData(this.objectId, patches!, { group: typeof group === 'string' ? group : undefined, history: history !== false });
      if ('error' in result) {
        throw new UpmadeWidgetError(result.error);
      }
    } finally {
      this._ownChanges = null;
    }
    const patch = changes.length === 1 ? changes[0] : JsonHelper.diff(before, this._reported!);
    return { patch: (patch ?? {}) as UpmadeWidgetJsonPatch };
  }

  private async loadResource({ name }: Params<'upmade/resources/get'>): Promise<Result<'upmade/resources/get'>> {
    const load = ownEntry(this._page!.widget.definition.resources, String(name)) ?? fail('not-found', `The widget has no resource "${name}".`);
    return { blob: new Blob([(await load()) as BlobPart]) };
  }

  /**
   * Downloads a file for the person. Only for someone who uses the widget, or for the app: the files of an agent's
   * action would come without anyone having asked for them.
   */
  private saveFile({ blob, name }: Params<'ui/download-file'>): Result<'ui/download-file'> {
    const file = requireFile(blob);
    const now = performance.now();
    const caller = this._serviceCalls.caller;
    if (caller === 'agent') {
      fail('not-allowed', "A widget can't save files during an agent's action.");
    }
    if (caller === 'user' && this.unusedFor >= DOWNLOAD_GRACE) {
      fail('not-allowed', 'A widget can only save files while a person uses it.');
    }
    this._downloads = this._downloads.filter(time => now - time < DOWNLOAD_TIME);
    if (this._downloads.length >= MAX_DOWNLOADS) {
      fail('not-allowed', `A widget can save at most ${MAX_DOWNLOADS} files in ${DOWNLOAD_TIME / 1000} seconds.`);
    }
    this._downloads.push(now);
    UpmadeDownloadHelper.save(file, typeof name === 'string' ? name : '');
    return {};
  }

  private get targetVersion(): number {
    return this._page!.widget.definition.data.version;
  }

  private readStored(): { data: JsonObject; version: number } {
    return this._map.getWidgetData(this.objectId) ?? fail('gone', 'The widget is no longer on the board.');
  }

  private async convertStored(): Promise<{ data: JsonObject; from: JsonObject }> {
    const { data: from, version } = this.readStored();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error('It took too long.')), UPMADE_WIDGET_LIMITS.readyTime);
    try {
      const result = await this._connection!.request('upmade/data/convert', { data: from, version, targetVersion: this.targetVersion }, controller.signal);
      return { data: UpmadeWidgetDataMap.copy(result.data), from };
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Converts again what others have changed meanwhile, and stores the result as soon as this copy of the board has
   * everything from the others.
   */
  private async advanceConversion(): Promise<void> {
    const { _conversion: conversion, _connection: connection } = this;
    if (!conversion || conversion.isRunning) {
      return;
    }
    conversion.isRunning = true;
    try {
      let stored = this._map.getWidgetData(this.objectId);
      while (stored && stored.version < this.targetVersion && stored.data !== conversion.from) {
        const { data, from } = await this.convertStored();
        if (this._connection !== connection) {
          return;
        }
        conversion.from = from;
        this.report(data, 'remote');
        stored = this._map.getWidgetData(this.objectId);
      }
      if (stored && stored.version < this.targetVersion && this._map.isFullySynced) {
        const result = this._map.storeConvertedWidgetData(this.objectId, this.targetVersion, this._reported, conversion.from);
        if ('error' in result) {
          throw new UpmadeWidgetError(result.error);
        }
        stored = this._map.getWidgetData(this.objectId);
      }
      if (stored?.version === this.targetVersion) {
        this._conversion = null;
        this.report(stored.data, 'remote');
        this.updateContext(this._object!);
        this.notifyWaiting();
      }
    } catch (error) {
      if (this._connection === connection) {
        this.stop('its data could not be converted', error);
      }
    } finally {
      conversion.isRunning = false;
    }
  }

  private report(data: JsonObject, origin: UpmadeWidgetHostNotifications['upmade/data/changed']['origin']): void {
    const patch = JsonHelper.diff(this._reported!, data);
    this._reported = data;
    if (patch) {
      this._connection!.notify('upmade/data/changed', { patch, origin });
    }
  }

  private createContext(object: UpmadeWidgetObject): UpmadeWidgetContext {
    const { widgetManager, localizationManager } = this._core;
    return {
      theme: widgetManager.theme,
      locale: localizationManager.currentLocale,
      name: object.title,
      readOnly: this.isReadOnly,
      active: widgetManager.isActive(object),
      canUndo: this._map.canUndo(),
      canRedo: this._map.canRedo(),
      size: { width: object.totalWidth, height: object.totalHeight },
    };
  }

  /** Without a titlebar, a widget that marks no element as its handle is dragged by its page. */
  private updateDraggable(object: UpmadeWidgetObject): void {
    const isDraggable = !this._core.objectTitlebarManager.isTitlebarShown(object);
    if (isDraggable !== this._isDraggable) {
      this._isDraggable = isDraggable;
      this._iframe!.contentWindow?.postMessage({ type: UPMADE_WIDGET_DRAG_MESSAGE, isDraggable }, '*');
    }
  }

  private requireDefinition(): UpmadeWidgetDefinition {
    const object = this._map.findById(this.objectId) as UpmadeWidgetObject | undefined;
    if (!object) {
      fail('gone', 'The widget is no longer on the board.');
    }
    const { availability, definition, widgetId } = object!;
    if (availability === 'missing') {
      fail('not-found', `The widget "${widgetId}" is not registered.`);
    }
    if (availability === 'newer') {
      fail('failed', `The widget "${widgetId}" needs a newer version.`);
    }
    return definition!;
  }

  /** Runs something in the page, with a time limit that starts when the page is ready. */
  private async run<V>(
    { time, readyTime = UPMADE_WIDGET_LIMITS.readyTime, signal, writes }: { time: number; readyTime?: number; signal?: AbortSignal; writes: boolean },
    action: (connection: UpmadeWidgetConnection, signal: AbortSignal) => Promise<V>,
  ): Promise<V> {
    signal?.throwIfAborted();
    const controller = new AbortController();
    const abort = (): void => controller.abort(signal!.reason);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const limit = (ms: number, message: string): void => {
      clearTimeout(timer);
      timer = setTimeout(() => controller.abort(new UpmadeWidgetError({ code: 'failed', message })), ms);
    };
    signal?.addEventListener('abort', abort, { once: true });
    try {
      limit(readyTime, 'The widget was not ready in time.');
      if (!this._isStarted) {
        this.start();
        this._core.rerender();
      }
      await this.waitUntilReady(writes, controller.signal);
      limit(time, 'The widget took too long.');
      return await action(this._connection!, controller.signal);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
    }
  }

  private waitUntilReady(writes: boolean, signal: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
      const end = (settle: () => void): void => {
        this._waiting.delete(check);
        signal.removeEventListener('abort', cancel);
        settle();
      };
      const check = (): void => {
        if (this._isClosed) {
          end(() => reject(new UpmadeWidgetError({ code: 'gone', message: 'The widget is no longer on the board.' })));
        } else if (this._state === 'failed') {
          end(() => reject(new UpmadeWidgetError({ code: 'failed', message: 'The widget was stopped. It has to be reloaded first.' })));
        } else if (this._state === 'ready' && !(writes && this.isReadOnly)) {
          end(resolve);
        }
      };
      const cancel = (): void => end(() => reject(signal.reason));
      this._waiting.add(check);
      signal.addEventListener('abort', cancel, { once: true });
      check();
    });
  }
}

/** Whether a page works with both. New functions for the same services do, because they are looked up with every call. */
function isSameWidget(a: UpmadeRegisteredWidget, b: UpmadeRegisteredWidget): boolean {
  const serviceNames = ({ services }: UpmadeRegisteredWidget): string => [...services.keys()].sort().join();
  return a === b || (a.definition === b.definition && a.approvedHosts.join() === b.approvedHosts.join() && serviceNames(a) === serviceNames(b));
}

function getChanges(from: UpmadeWidgetContext, to: UpmadeWidgetContext): Partial<UpmadeWidgetContext> {
  const isSameSize = (key: string): boolean => key === 'size' && from.size.width === to.size.width && from.size.height === to.size.height;
  return Object.fromEntries(Object.entries(to).filter(([key, value]) => value !== from[key as keyof UpmadeWidgetContext] && !isSameSize(key)));
}

function requireFile(blob: unknown): Blob {
  return blob instanceof Blob ? blob : fail('invalid', '"blob" must be a file.');
}

function checkJson(schema: UpmadeJsonSchema, value: unknown, root: string, code: UpmadeWidgetErrorCode): JsonValue {
  let copy: JsonValue;
  try {
    copy = JsonHelper.copy(value, { root });
  } catch (error) {
    return fail(code, error.message, error.path);
  }
  const errors = JsonSchemaHelper.validate(schema, copy, root);
  return errors.length > 0 ? fail(code, errors.map(({ message }) => message).join(' '), errors[0].path) : copy;
}

function checkOutput(schema: UpmadeJsonSchema | undefined, output: unknown, name: string): unknown {
  if (output === undefined) {
    return schema ? fail('failed', `The action "${name}" returned nothing.`) : undefined;
  }
  try {
    return checkJson(schema ?? {}, output, 'output', 'failed');
  } catch (error) {
    return fail('failed', `The action "${name}" returned an invalid result. ${error.message}`);
  }
}
