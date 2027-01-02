import type { UpmadeAgentToolResult, UpmadeAgentWidgetGuide } from '../../interfaces/agent.interface';
import type { UpmadeLocalizedText, UpmadeWidgetDefinition } from '../../interfaces/widget.interface';
import { UPMADE_WIDGET_LIMITS } from '../../interfaces/widget-protocol.interface';
import { JsonHelper, type JsonValue } from '../../helpers/json.helper';
import { LocalizationHelper } from '../../helpers/localization.helper';

/** Longest guide as JSON. Longer ones leave parts out. */
const MAX_GUIDE_LENGTH = 24_000;
/** Most data or result in one answer, as JSON. */
const MAX_ANSWER_LENGTH = UPMADE_WIDGET_LIMITS.actionResult;
/** Parts and keys named in a message. */
const MAX_LISTED = 20;

const format = (count: number): string => count.toLocaleString('en-US');

/** A text of a widget's definition as agents read it. */
export function toAgentText(text: UpmadeLocalizedText): string {
  return LocalizationHelper.resolveText(text, 'en');
}

/** What an agent learns about a widget, with a message if parts had to be left out. */
export function createWidgetGuide(definition: UpmadeWidgetDefinition): Pick<UpmadeAgentToolResult, 'guide' | 'message'> {
  const guide = describeDefinition(definition);
  const omitted: string[] = [];
  const omit = (name: string, remove: () => void): void => {
    const { length } = JSON.stringify(guide);
    if (length > MAX_GUIDE_LENGTH) {
      remove();
      if (JSON.stringify(guide).length < length) {
        omitted.push(name);
      }
    }
  };
  const actions = Object.values(guide.actions ?? {});
  omit('the examples', () => actions.forEach(action => delete action.examples));
  omit('dataFormat', () => delete guide.dataFormat);
  omit('the input schemas', () => actions.forEach(action => (action.input = { type: 'object' })));
  return omitted.length > 0 ? { guide, message: `The guide is too long, so it lacks ${omitted.join(', ')}. Wrong input is refused with a message that says why.` } : { guide };
}

function describeDefinition({ id, actions = {}, data, exports = {}, agents = {} }: UpmadeWidgetDefinition): UpmadeAgentWidgetGuide {
  const access = agents.data ?? 'write';
  const size = `${format(MAX_ANSWER_LENGTH)} characters`;
  return {
    widget: id,
    ...(agents.instructions ? { instructions: agents.instructions } : {}),
    ...(Object.keys(actions).length > 0
      ? {
          actions: Object.fromEntries(
            Object.entries(actions).map(([name, { description, inputSchema, examples }]) => [name, { description, input: inputSchema, ...(examples?.length ? { examples } : {}) }]),
          ),
        }
      : {}),
    ...(access === 'none' ? {} : { dataFormat: data.schema }),
    ...(access === 'read' ? { dataHint: 'Read only. Change the data with the actions.' } : {}),
    ...(Object.keys(exports).length > 0
      ? {
          exports: Object.fromEntries(Object.entries(exports).map(([name, { title }]) => [name, toAgentText(title)])),
          exportHint: "The user downloads these with Export in the widget's titlebar.",
        }
      : {}),
    limits:
      access === 'none'
        ? `An action's result can have at most ${size}. Ask for less at once if there is more.`
        : `An answer can have at most ${size} of data or result. Read larger data in parts with path.`,
  };
}

/** The data at a JSON Pointer, or a message why there is none or too much of it. */
export function readDataPart(data: JsonValue, pointer: string): { data: JsonValue } | { message: string } {
  if (pointer !== '' && !pointer.startsWith('/')) {
    return { message: '"path" must be a JSON Pointer that starts with "/", e.g. "/pages/p1".' };
  }
  let part = data;
  let parent = '';
  for (const key of pointer.split('/').slice(1)) {
    const child = childOf(part, JsonHelper.unescapeKey(key));
    if (child === undefined) {
      return { message: `"path": there is nothing at "${parent}/${key}". ${describeKeys(part, parent)}` };
    }
    part = child;
    parent += `/${key}`;
  }
  const { length } = JSON.stringify(part);
  return length <= MAX_ANSWER_LENGTH ? { data: part } : { message: describeParts(part, pointer, length) };
}

/** What an action returned, or a message if that is too much for an answer. */
export function limitResult(result: unknown): Pick<UpmadeAgentToolResult, 'result' | 'message'> {
  const length = JSON.stringify(result)?.length ?? 0;
  if (length === 0) {
    return {};
  }
  return length <= MAX_ANSWER_LENGTH
    ? { result }
    : { message: `The action has run, but its result has ${format(length)} characters, more than the ${format(MAX_ANSWER_LENGTH)} of an answer. Ask for less at once.` };
}

function childOf(value: JsonValue, key: string): JsonValue | undefined {
  if (Array.isArray(value)) {
    return /^(0|[1-9]\d*)$/.test(key) ? value[Number(key)] : undefined;
  }
  return JsonHelper.isObject(value) ? JsonHelper.get(value, key) : undefined;
}

function describeKeys(value: JsonValue, pointer: string): string {
  const name = pointer === '' ? 'The data' : `"${pointer}"`;
  if (Array.isArray(value)) {
    return `${name} is an array with ${value.length} entries.`;
  }
  if (!JsonHelper.isObject(value)) {
    return `${name} is a single value.`;
  }
  const keys = Object.keys(value).map(key => `"${JsonHelper.escapeKey(key)}"`);
  return keys.length > 0 ? `${name} has ${listFirst(keys)}.` : `${name} is empty.`;
}

/** Tells how to read a value in parts, the largest ones first. */
function describeParts(value: JsonValue, pointer: string, length: number): string {
  const start = `The data${pointer && ` at "${pointer}"`} has ${format(length)} characters, more than the ${format(MAX_ANSWER_LENGTH)} of an answer.`;
  if (typeof value !== 'object' || value === null) {
    return start;
  }
  const parts = Object.entries(value)
    .map(([key, part]) => ({ path: `${pointer}/${JsonHelper.escapeKey(key)}`, length: JSON.stringify(part).length }))
    .sort((a, b) => b.length - a.length)
    .map(part => `"${part.path}" (${format(part.length)})`);
  return `${start} Read it in parts with path: ${listFirst(parts)}.`;
}

function listFirst(names: string[]): string {
  const rest = names.length - MAX_LISTED;
  return names.slice(0, MAX_LISTED).join(', ') + (rest > 0 ? ` and ${format(rest)} more` : '');
}
