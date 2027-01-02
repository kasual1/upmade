import type { UpmadeCore } from '../classes/core/core.class';
import { UpmadeWidgetError } from '../classes/objects/widget-error.class';
import { UpmadeWidgetObject } from '../classes/objects/widget-object.class';
import type { UpmadeRegisteredWidget } from '../classes/registries/widget.registry';
import { AGENTIC_WIDGET_READY_MS } from '../constants/agentic-action.constants';
import type { UpmadeAgenticActionFailureReason } from '../interfaces/agentic-action.interface';
import type { UpmadeWidgetErrorCode } from '../interfaces/widget-protocol.interface';
import type { UpmadeAgenticRefusal } from '../types/agentic-action.types';
import { JsonHelper, type JsonObject, type JsonPath, type JsonValue } from './json.helper';

/** What an agent wants to do with a widget: learn about it, read its data, change its data or run an action. */
export type UpmadeAgenticWidgetUse = 'describe' | 'read' | 'write' | 'call';

/** Why the elements inside a widget can't be listed or used. */
export const WIDGET_ELEMENTS_MESSAGE = 'This is a widget. Its content can only be used with the tools for widgets, if you have them.';

/** Missing keys named in a message. */
const MAX_MISSING = 10;

const ERROR_REASONS: Record<UpmadeWidgetErrorCode, UpmadeAgenticActionFailureReason> = {
  'invalid': 'invalid-input',
  'too-large': 'invalid-input',
  'not-found': 'invalid-input',
  'gone': 'widget-action-failed',
  'read-only': 'widget-action-failed',
  'not-allowed': 'widget-action-failed',
  'failed': 'widget-action-failed',
};

/** The registered widgets that agents may use. */
export function getAgentWidgets(core: UpmadeCore | null | undefined): UpmadeRegisteredWidget[] {
  return core?.widgetRegistry?.getAll().filter(({ options }) => options.agents !== false) ?? [];
}

/** Why agents can't use a widget this way, or `null` if they can. */
export function refuseWidgetUse(core: UpmadeCore, object: UpmadeWidgetObject, use: UpmadeAgenticWidgetUse): UpmadeAgenticRefusal | null {
  const { id, widgetId, availability } = object;
  const refuse = (reason: UpmadeAgenticActionFailureReason, message: string): UpmadeAgenticRefusal => ({ reason, objectIds: [id], message });
  if (availability === 'missing') {
    return refuse('widget-unavailable', `The widget "${widgetId}" is not installed in this app.`);
  }
  if (availability === 'newer') {
    return refuse('widget-unavailable', `The widget "${widgetId}" needs a newer version than the one installed in this app.`);
  }
  const { definition, options } = core.widgetRegistry.get(widgetId)!;
  if (options.agents === false) {
    return refuse('not-allowed', `The app does not let agents use the widget "${widgetId}".`);
  }
  const access = definition.agents?.data ?? 'write';
  if (use === 'read' && access === 'none') {
    return refuse('not-allowed', `Agents can't read the data of the widget "${widgetId}", only use its actions.`);
  }
  if (use === 'write' && access !== 'write') {
    return refuse('not-allowed', `Agents can change the widget "${widgetId}" only with its actions.`);
  }
  return null;
}

/**
 * Waits until a widget has loaded and, with `writes`, its data was converted to the installed version. Resolves with a
 * refusal if that fails or takes too long, also if the widget was removed meanwhile.
 */
export async function waitForWidget(object: UpmadeWidgetObject, writes: boolean, signal?: AbortSignal | null): Promise<UpmadeAgenticRefusal | null> {
  try {
    await object.session.whenReady({ writes, time: AGENTIC_WIDGET_READY_MS, signal: signal ?? undefined });
    return null;
  } catch (error) {
    if (signal?.aborted) {
      return { reason: 'aborted' };
    }
    return { ...toWidgetRefusal(error, object.id), reason: 'widget-not-ready' };
  }
}

/** What an agent is told about an error of a widget that is still on the board. Throws any other error again. */
export function toWidgetRefusal(error: unknown, objectId: string): UpmadeAgenticRefusal {
  if (!(error instanceof UpmadeWidgetError)) {
    throw error;
  }
  return { reason: ERROR_REASONS[error.code], objectIds: [objectId], message: error.message };
}

/**
 * An object that a model or the app gives for a widget. Models may write it as a JSON string, because some can't send
 * objects with any keys. Throws a `TypeError` for everything else.
 */
export function parseJsonObject(value: unknown, field: string): JsonObject {
  let parsed = value;
  if (typeof value === 'string') {
    try {
      parsed = JSON.parse(value);
    } catch (error) {
      throw new TypeError(`"${field}" is not valid JSON: ${(error as Error).message}`);
    }
  }
  if (!JsonHelper.isObject(parsed)) {
    throw new TypeError(`"${field}" must be a JSON object.`);
  }
  return parsed;
}

/** The object that has to be added for a value at a JSON Pointer, such as `items.a` for `/items/a/text`, if it isn't there yet. */
export function findMissingParent(data: JsonObject, pointer = ''): string | undefined {
  const path = pointer.split('/').slice(1, -1).map(JsonHelper.unescapeKey);
  let value: JsonValue | undefined = data;
  for (let index = 0; index < path.length && JsonHelper.isObject(value); index++) {
    value = JsonHelper.get(value, path[index]);
    if (value === undefined) {
      return JsonHelper.toLabel(path.slice(0, index + 1));
    }
  }
  return undefined;
}

/** The keys that a merge patch removes, but that aren't there. At most 10. */
export function listMissingRemovals(data: JsonValue | undefined, patch: JsonObject, path: JsonPath = []): string[] {
  return Object.entries(patch)
    .flatMap(([key, value]) => {
      const current = JsonHelper.isObject(data) ? JsonHelper.get(data, key) : undefined;
      if (JsonHelper.isObject(value)) {
        return listMissingRemovals(current, value, [...path, key]);
      }
      return value === null && current === undefined ? [JsonHelper.toLabel([...path, key])] : [];
    })
    .slice(0, MAX_MISSING);
}
