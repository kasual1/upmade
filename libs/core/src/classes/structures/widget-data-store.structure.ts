import * as Y from 'yjs';
import { JsonError, JsonHelper, type JsonObject } from '../../helpers/json.helper';
import { JsonSchemaHelper } from '../../helpers/json-schema.helper';
import type { UpmadeWidgetDefinition } from '../../interfaces/widget.interface';
import { UPMADE_WIDGET_LIMITS } from '../../interfaces/widget-protocol.interface';
import { UpmadeWidgetError } from '../objects/widget-error.class';
import { UpmadeWidgetDataMap, type UpmadeWidgetDataChange } from './widget-data.structure';

/** The data of a widget as it is stored. */
export interface UpmadeStoredWidgetData {
  /** Frozen. Unchanged parts stay the same objects. */
  readonly data: JsonObject;
  /** The version of the data, as the widget's definition counts it. */
  readonly version: number;
}

/** What changed since the last report. */
export interface UpmadeWidgetDataReport extends UpmadeStoredWidgetData {
  /** Turns the data of the last report into `data`. Empty if only the version changed. */
  readonly patch: JsonObject;
}

interface StoredWidget {
  values: UpmadeWidgetDataMap;
  /** The map `values` reads. */
  source: Y.Map<unknown>;
  version: number;
  reportedVersion: number;
}

/**
 * The data of all widgets of a board, in the document's root map `widgetData`. An entry has the ID of the widget's
 * object and holds the `version` of the data and the `data` itself, see `UpmadeWidgetDataMap`.
 *
 * It belongs to the object map, which decides about transactions, and keeps both entries of a widget together.
 */
export class UpmadeWidgetDataStore {
  readonly map: Y.Map<unknown>;
  private readonly _widgets = new Map<string, StoredWidget>();

  constructor(doc: Y.Doc) {
    this.map = doc.getMap('widgetData');
  }

  has(id: string): boolean {
    return this.read(id) !== undefined;
  }

  get(id: string): UpmadeStoredWidgetData | undefined {
    const widget = this.read(id);
    return widget && { data: widget.values.data, version: widget.version };
  }

  /** Stores the data of a new widget. Call it in a transaction, like everything that writes. */
  add(id: string, { data, version }: UpmadeStoredWidgetData): void {
    const entry = new Y.Map<unknown>();
    entry.set('version', version);
    entry.set('data', UpmadeWidgetDataMap.create(data));
    this.map.set(id, entry);
  }

  /** Makes the data of a widget equal to other data of the same version, by writing only the differences. */
  overwrite(id: string, data: JsonObject): void {
    const { values } = this.require(id);
    const patch = JsonHelper.diff(values.data, data);
    const change = patch && values.prepare([patch]);
    if (change) {
      values.commit(change);
    }
  }

  delete(id: string): void {
    this.map.delete(id);
  }

  clear(): void {
    this.map.clear();
  }

  /**
   * Checks merge patches for a widget and works out what they change, without writing. Returns `null` if they change
   * nothing. Throws an `UpmadeWidgetError` if they can't be stored or the result doesn't match the schema. Errors that
   * were there before don't count, because edits of two people can merge into invalid data.
   */
  prepare(id: string, patches: readonly unknown[], schema: UpmadeWidgetDefinition['data']['schema']): UpmadeWidgetDataChange | null {
    const { values } = this.require(id);
    const change = this.prepareChange(values, patches);
    if (!change) {
      return null;
    }
    if (JSON.stringify(patches).length > UPMADE_WIDGET_LIMITS.patches) {
      throw new UpmadeWidgetError({ code: 'too-large', message: `One update can have at most ${UPMADE_WIDGET_LIMITS.patches} characters of JSON.` });
    }
    const errors = JsonSchemaHelper.validateChange(schema, change.before, change.after, [change.patch]);
    if (errors.length > 0) {
      throw new UpmadeWidgetError({ code: 'invalid', message: errors.map(({ message }) => message).join(' '), path: errors[0].path });
    }
    return change;
  }

  /** Like `prepare()`, but for the complete data of another version, which isn't checked against a schema. */
  prepareConverted(id: string, data: unknown): UpmadeWidgetDataChange | null {
    const { values } = this.require(id);
    let converted: JsonObject;
    try {
      converted = UpmadeWidgetDataMap.copy(data);
    } catch (error) {
      throw toWidgetError(error);
    }
    const patch = JsonHelper.diff(values.data, converted);
    return patch ? this.prepareChange(values, [patch]) : null;
  }

  /** Writes a prepared change, and the version of converted data. */
  commit(id: string, change: UpmadeWidgetDataChange | null, version?: number): void {
    const { values } = this.require(id);
    if (change) {
      values.commit(change);
    }
    if (version !== undefined) {
      (this.map.get(id) as Y.Map<unknown>).set('version', version);
      this.read(id);
    }
  }

  /** The widget that one of the stored maps belongs to. */
  idOf(type: Y.AbstractType<any>): string | undefined {
    const entry = type.parent === this.map ? type : type.parent;
    return (entry?.parent === this.map && entry._item?.parentSub) || undefined;
  }

  /**
   * Takes over what a transaction changed, before anyone is told about it.
   * @returns The IDs of the widgets whose data, version or existence may have changed
   */
  refresh(transaction: Y.Transaction): Set<string> {
    const ids = new Set<string>();
    transaction.changed.forEach((keys, type) => {
      if (type === (this.map as Y.AbstractType<any>)) {
        keys.forEach(id => typeof id === 'string' && ids.add(id));
        return;
      }
      const id = this.idOf(type);
      if (id === undefined) {
        return;
      }
      ids.add(id);
      const widget = this._widgets.get(id);
      if (widget?.source === (type as unknown)) {
        widget.values.refresh(keys as Set<string>);
      }
    });
    ids.forEach(id => this.read(id));
    return ids;
  }

  /** What changed since the last call for this widget, or since it was first read. */
  takeReport(id: string): UpmadeWidgetDataReport | undefined {
    const widget = this._widgets.get(id);
    if (!widget) {
      return undefined;
    }
    const patch = widget.values.takePatch();
    const isConverted = widget.version !== widget.reportedVersion;
    widget.reportedVersion = widget.version;
    return patch || isConverted ? { patch: patch ?? {}, data: widget.values.data, version: widget.version } : undefined;
  }

  private prepareChange(values: UpmadeWidgetDataMap, patches: readonly unknown[]): UpmadeWidgetDataChange | null {
    let change: UpmadeWidgetDataChange | null;
    try {
      change = values.prepare(patches);
    } catch (error) {
      throw toWidgetError(error);
    }
    // What is already too large, for example after two people added something, can still be made smaller.
    if (change && change.size > UPMADE_WIDGET_LIMITS.data && change.size > values.size) {
      throw new UpmadeWidgetError({ code: 'too-large', message: `The data of a widget can have at most ${UPMADE_WIDGET_LIMITS.data} characters of JSON.` });
    }
    return change;
  }

  private require(id: string): StoredWidget {
    const widget = this.read(id);
    if (!widget) {
      throw new UpmadeWidgetError({ code: 'gone', message: `There is no data for widget "${id}".` });
    }
    return widget;
  }

  /** The widget as the document has it now. Others can write anything, so an entry may be incomplete. */
  private read(id: string): StoredWidget | undefined {
    const entry = this.map.get(id);
    const source = entry instanceof Y.Map ? entry.get('data') : undefined;
    const version = entry instanceof Y.Map ? entry.get('version') : undefined;
    if (!(source instanceof Y.Map) || typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
      this._widgets.delete(id);
      return undefined;
    }

    let widget = this._widgets.get(id);
    if (!widget) {
      widget = { values: new UpmadeWidgetDataMap(source), source, version, reportedVersion: version };
      this._widgets.set(id, widget);
    } else if (widget.source !== source) {
      // For example after undo has restored a deleted widget.
      widget.values.replaceMap(source);
      widget.source = source;
    }
    widget.version = version;
    return widget;
  }
}

/** Whether a value of the document's `objects` is a widget, which has its data here. */
export function isStoredWidget(stored: unknown): boolean {
  return (stored as { __class__?: unknown } | null | undefined)?.__class__ === 'UpmadeWidgetObject';
}

function toWidgetError(error: unknown): unknown {
  return error instanceof JsonError ? new UpmadeWidgetError({ code: 'invalid', message: error.message, path: error.path }) : error;
}
