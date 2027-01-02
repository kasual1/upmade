import { JsonHelper, type JsonObject } from '../../helpers/json.helper';
import { JsonSchemaHelper } from '../../helpers/json-schema.helper';
import { LocalizationHelper } from '../../helpers/localization.helper';
import { UpmadeMathHelper } from '../../helpers/math.helper';
import { UpmadeWidgetInfoHelper } from '../../helpers/widget-info.helper';
import type { UpmadeLocalizedText, UpmadeWidgetDefinition, UpmadeWidgetPatch, UpmadeWidgetTypes } from '../../interfaces/widget.interface';
import { UPMADE_WIDGET_LIMITS } from '../../interfaces/widget-protocol.interface';
import type { UpmadeCore } from '../core/core.class';
import type { UpmadeIconName } from '../registries/icon-registry.class';
import { UpmadeWidgetDataMap } from '../structures/widget-data.structure';
import { UpmadeFrameObject } from './frame-object.class';
import { UpmadeWidgetError } from './widget-error.class';
import type { UpmadeWidgetSession } from './widget-session.class';

/** Size of a saved widget whose own is missing or broken. */
const DEFAULT_WIDTH = 320;
const DEFAULT_HEIGHT = 240;

/** What is saved with the object. Its data is stored apart from it, see `UpmadeWidgetDataStore`. */
const SAVED_FIELDS = [
  '__class__',
  'id',
  'workspaceId',
  'userId',
  'widgetId',
  'name',
  'translateX',
  'translateY',
  'width',
  'height',
  'scale',
  'rotation',
  'zIndex',
  'opacity',
  'borderRadius',
  'boxShadow',
  'isLoading',
] as const;

/**
 * Whether a widget can be used here:
 * - `ready`
 * - `missing`: it isn't registered
 * - `newer`: its data, or the widget itself, is made for a later version than the one installed
 * - `outdated`: its data is of an earlier version and has to be converted first
 */
export type UpmadeWidgetAvailability = 'ready' | 'missing' | 'newer' | 'outdated';

/** Why a widget can't be shown: see `UpmadeWidgetAvailability`, or it was stopped and can be reloaded. */
export type UpmadeWidgetPlaceholder = 'missing' | 'newer' | 'failed';

export interface UpmadeWidgetCreateOptions<T extends UpmadeWidgetTypes = any> {
  /** Merged into the widget's initial data. */
  data?: UpmadeWidgetPatch<T['data']>;
  x?: number;
  y?: number;
  /** In pixels at a zoom of 100%, like `x` and `y`. The widget's own size when omitted. */
  width?: number;
  height?: number;
  name?: string;
}

/**
 * A widget on the board. Boards store which widget it is and its data, never its code: that comes from the widgets
 * registered in the app. One that isn't registered stays on the board with its data.
 */
export class UpmadeWidgetObject<T extends UpmadeWidgetTypes = any> extends UpmadeFrameObject {
  override __class__: string = 'UpmadeWidgetObject';

  /** Types only, never set. */
  declare readonly __types?: T;

  /** The `id` of the widget's definition. */
  widgetId: string = '';

  private _data: JsonObject | null = null;
  private _dataVersion: number = 0;

  /**
   * Creates a widget that can be added to the board. Throws an `UpmadeWidgetError` if it isn't registered or the data
   * doesn't match its schema. Without `widget` it is empty, to be filled by `deserialize`.
   */
  static override create<T extends UpmadeWidgetTypes = any>(
    core: UpmadeCore,
    widget?: UpmadeWidgetDefinition<T> | string,
    options: UpmadeWidgetCreateOptions<T> = {},
  ): UpmadeWidgetObject<T> {
    const object = new UpmadeWidgetObject<T>();
    object._core = core;
    object.workspaceId = core.store.state.activeWorkspace!.id;
    object.userId = core.user?.id;
    object.scale = 1;
    object.zIndex = core.store.currentZIndex;
    if (widget === undefined) {
      return object;
    }

    const id = typeof widget === 'string' ? widget : widget.id;
    const definition = core.widgetRegistry.get(id)?.definition;
    if (!definition) {
      throw new UpmadeWidgetError({ code: 'not-found', message: `The widget "${id}" is not registered. Add it to "widgets" first.` });
    }
    object.widgetId = id;
    object.name = options.name;
    object.translateX = options.x ?? 0;
    object.translateY = options.y ?? 0;
    object.width = options.width ?? definition.size.width;
    object.height = options.height ?? definition.size.height;
    object.adoptData(createData(definition, options.data), definition.data.version);
    return object;
  }

  /** The widget as it is registered now, or `undefined` if it isn't. */
  get definition(): UpmadeWidgetDefinition<T> | undefined {
    return this._core.widgetRegistry.get(this.widgetId)?.definition;
  }

  get availability(): UpmadeWidgetAvailability {
    const { definition } = this;
    if (!definition) {
      return this._core.widgetRegistry.needsNewerVersion(this.widgetId) ? 'newer' : 'missing';
    }
    const { version } = definition.data;
    if (this._dataVersion === version) {
      return 'ready';
    }
    return this._dataVersion > version ? 'newer' : 'outdated';
  }

  /** The shared data. Frozen; `updateWidget()` of the editor changes it. */
  get data(): Readonly<T['data']> {
    return (this._data ?? {}) as Readonly<T['data']>;
  }

  /** The version of the data, as the widget's definition counts it. */
  get dataVersion(): number {
    return this._dataVersion;
  }

  /** Whether the object has its data. One that was just read from `objects` doesn't. @internal */
  get hasData(): boolean {
    return this._data !== null;
  }

  /** The name of this widget, or the title of its kind in the editor's language. */
  override get title(): string {
    const { definition } = this;
    return this.name || (definition && LocalizationHelper.resolveText(definition.title, this._core.localizationManager.currentLocale)) || this.widgetId;
  }

  /** The widget's icon: a `data:image/` URL, or the name of a registered icon. */
  get icon(): UpmadeIconName {
    return UpmadeWidgetInfoHelper.resolveIcon(this.definition);
  }

  /** The files this widget can be exported to, with their titles in the editor's language. Empty while it can't be used. */
  get exports(): { id: string; title: string }[] {
    const { currentLocale } = this._core.localizationManager;
    const exports: Record<string, { title: UpmadeLocalizedText }> = (!this.placeholder && this.definition?.exports) || {};
    return Object.entries(exports).map(([id, { title }]) => ({ id, title: LocalizationHelper.resolveText(title, currentLocale) }));
  }

  /** Whether `downloadExport()` is running. */
  get isExporting(): boolean {
    return this._core.widgetExportManager.isRunning(this);
  }

  /** The size below which the widget isn't usable, in its own pixels. */
  get minimumSize(): { width: number; height: number } {
    const { minWidth = 0, minHeight = 0 } = this.definition?.size ?? {};
    return { width: minWidth, height: minHeight };
  }

  /** The running widget. It stays the same when a synced change replaces this object. */
  get session(): UpmadeWidgetSession {
    return this._core.widgetManager.getSession(this);
  }

  /** What is shown in place of the widget, or `null` if it can be used. */
  get placeholder(): UpmadeWidgetPlaceholder | null {
    const { availability } = this;
    if (availability === 'missing' || availability === 'newer') {
      return availability;
    }
    return this.session.state === 'failed' ? 'failed' : null;
  }

  /** Runs one of the `exports` and downloads the file. Tells the user if that fails. */
  async downloadExport(exportId: string): Promise<void> {
    await this._core.widgetExportManager.download(this, exportId);
  }

  override get isDocumentLoaded(): boolean {
    return this.isMounted && this.session.isConnected;
  }

  /** The page belongs to the widget, not to its version or servers: the session loads it again when those change. */
  protected override get documentKey(): string {
    return this.widgetId;
  }

  /** The page only works with the connection it was loaded with. */
  protected override get keepsDocumentOnRemount(): boolean {
    return false;
  }

  protected override buildDocument(): string {
    return this.session.buildDocument();
  }

  /** The widget's code may have to be loaded first. */
  protected override loadDocument(): void {
    void this.session.load();
  }

  /**
   * Puts the page into the iframe. Called by the session once it has the widget's code. Takes the iframe off the page
   * for a moment, because one that is loaded again there adds a step to the history of the browser.
   * @internal
   */
  showDocument(): void {
    const iframe = this.elementRef;
    const { parentNode, nextSibling } = iframe;
    const hasFocus = this.hasFocusedInputElement();
    iframe.remove();
    super.loadDocument();
    parentNode?.insertBefore(iframe, nextSibling);
    if (hasFocus) {
      iframe.contentWindow?.focus();
    }
  }

  protected override onIframeAttached(): void {
    this.session.attach(this);
  }

  override unmount(): void {
    const wasMounted = this.isMounted;
    super.unmount();
    if (wasMounted) {
      this._core.widgetManager.detach(this);
    }
  }

  /** Takes over the data as it is stored. Called by the object map after every change. @internal */
  adoptData(data: JsonObject, version: number): void {
    this._data = data;
    this._dataVersion = version;
  }

  /** Takes over place, size and looks of another widget, but not its data. @internal */
  adoptAppearance({ name, translateX, translateY, width, height, scale, rotation, zIndex, opacity, borderRadius, boxShadow }: UpmadeWidgetObject): void {
    Object.assign(this, { name, translateX, translateY, width, height, scale, rotation, zIndex, opacity, borderRadius, boxShadow });
  }

  /** What is stored in the board's `objects`: everything but the data. @internal */
  serializeWithoutData(): Record<string, unknown> {
    const serialized: Record<string, unknown> = {};
    for (const field of SAVED_FIELDS) {
      if (this[field] !== undefined) {
        serialized[field] = this[field];
      }
    }
    return serialized;
  }

  /** The object with its data, for the clipboard, exports and copies. */
  override serialize(): Record<string, unknown> {
    const serialized = this.serializeWithoutData();
    return this._data ? { ...serialized, data: this._data, dataVersion: this._dataVersion } : serialized;
  }

  /**
   * Reads the saved fields and nothing else, because boards and clipboards can contain anything. Throws if there is
   * data that can't be stored.
   */
  override deserialize<R>(stored: Record<string, unknown>): R {
    const readNumber = (value: unknown, fallback: number) => (UpmadeMathHelper.isFiniteNumber(value) ? value : fallback);
    const readPositive = (value: unknown, fallback: number) => (UpmadeMathHelper.isFiniteNumber(value) && value > 0 ? value : fallback);
    const readString = (value: unknown) => (typeof value === 'string' && value.length > 0 ? value : undefined);

    this.id = readString(stored.id) ?? this.id;
    this.workspaceId = readString(stored.workspaceId) ?? this.workspaceId;
    this.userId = readString(stored.userId);
    this.widgetId = readString(stored.widgetId) ?? '';
    this.name = readString(stored.name);
    this.translateX = readNumber(stored.translateX, 0);
    this.translateY = readNumber(stored.translateY, 0);
    this.width = readPositive(stored.width, DEFAULT_WIDTH);
    this.height = readPositive(stored.height, DEFAULT_HEIGHT);
    this.scale = readPositive(stored.scale, 1);
    this.rotation = readNumber(stored.rotation, 0);
    this.zIndex = readNumber(stored.zIndex, 0);
    this.opacity = readNumber(stored.opacity, 1);
    this.borderRadius = typeof stored.borderRadius === 'number' ? stored.borderRadius : readString(stored.borderRadius);
    this.boxShadow = readString(stored.boxShadow);
    this.isLoading = stored.isLoading === true;
    if (stored.data !== undefined) {
      const version = stored.dataVersion;
      if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
        throw new Error(`The data of widget "${this.widgetId}" has no valid "dataVersion".`);
      }
      this.adoptData(UpmadeWidgetDataMap.copy(stored.data), version);
    }
    return this as unknown as R;
  }
}

function createData(definition: UpmadeWidgetDefinition, patch: unknown): JsonObject {
  const fail = (code: 'invalid' | 'too-large', message: string, path?: string): never => {
    throw new UpmadeWidgetError({ code, message, path });
  };
  let data: JsonObject;
  try {
    const initial = UpmadeWidgetDataMap.copy(definition.data.initial);
    data = patch === undefined ? initial : JsonHelper.applyPatch(initial, UpmadeWidgetDataMap.copyPatch(patch));
  } catch (error) {
    return fail('invalid', error.message, error.path);
  }
  const errors = JsonSchemaHelper.validate(definition.data.schema, data);
  if (errors.length > 0) {
    return fail('invalid', errors.map(({ message }) => message).join(' '), errors[0].path);
  }
  if (JSON.stringify(data).length > UPMADE_WIDGET_LIMITS.data) {
    return fail('too-large', `The data of a widget can have at most ${UPMADE_WIDGET_LIMITS.data} characters of JSON.`);
  }
  return data;
}
