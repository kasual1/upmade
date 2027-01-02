import type { UpmadeAgentToolResult, UpmadeAgentWidgetGuide } from '../../interfaces/agent.interface';
import type { UpmadeLocalizedText, UpmadeWidgetDefinition } from '../../interfaces/widget.interface';
import { UPMADE_WIDGET_LIMITS } from '../../interfaces/widget-protocol.interface';
import { JsonHelper, type JsonValue } from '../../helpers/json.helper';
import { LocalizationHelper } from '../../helpers/localization.helper';
import { UpmadeToolInputError } from './canvas-tool';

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
    dataAccess: access,
    ...(access === 'none' ? {} : { dataFormat: data.schema }),
    ...(Object.keys(exports).length > 0
      ? {
          exports: Object.fromEntries(Object.entries(exports).map(([name, { title }]) => [name, toAgentText(title)])),
          exportHint: "The user downloads these with Export in the widget's titlebar.",
        }
      : {}),
    limits:
      access === 'none'
        ? `An action's result can have at most ${size}. Ask for less at once if there is more.`
        : `An answer can have at most ${size} of data or result. Larger data comes in parts, and the message says how to go on.`,
  };
}

/**
 * The data at a JSON Pointer. If that is too much for an answer, only the entries that fit, beginning with the key
 * `from`, and a message about the others. Throws an `UpmadeToolInputError` if there is nothing to return.
 */
export function readDataPart(data: JsonValue, pointer: string, from?: string): Pick<UpmadeAgentToolResult, 'data' | 'message'> {
  if (pointer !== '' && !pointer.startsWith('/')) {
    throw new UpmadeToolInputError('"path" must be a JSON Pointer that starts with "/", e.g. "/pages/p1".');
  }
  let part = data;
  let parent = '';
  for (const key of pointer.split('/').slice(1)) {
    const child = childOf(part, JsonHelper.unescapeKey(key));
    if (child === undefined) {
      throw new UpmadeToolInputError(`"path": there is nothing at "${parent}/${key}". ${describeKeys(part, parent)}`);
    }
    part = child;
    parent += `/${key}`;
  }
  if (from === undefined) {
    const { length } = JSON.stringify(part);
    if (length <= MAX_ANSWER_LENGTH) {
      return { data: part };
    }
    if (typeof part !== 'object') {
      throw new UpmadeToolInputError(`${nameOf(pointer)} has ${format(length)} characters, more than the ${format(MAX_ANSWER_LENGTH)} of an answer.`);
    }
  }
  return readEntries(part, pointer, from);
}

/** Entries of an object, or of an array by position, from a key on. */
function readEntries(value: JsonValue, pointer: string, from?: string): Pick<UpmadeAgentToolResult, 'data' | 'message'> {
  const entries = typeof value === 'object' && value !== null ? Object.entries(value) : [];
  if (!Array.isArray(value)) {
    // Keys have no fixed order, but the next answer has to go on where this one ends.
    entries.sort(([a], [b]) => (a < b ? -1 : 1));
  }
  const start = from === undefined ? 0 : entries.findIndex(([key]) => key === from);
  if (start < 0) {
    throw new UpmadeToolInputError(`"from": there is no such key. ${describeKeys(value, pointer)}`);
  }
  const fitting: [string, JsonValue][] = [];
  const tooLong: string[] = [];
  let end = start;
  let length = 2;
  for (; end < entries.length; end++) {
    const [key, part] = entries[end];
    const partLength = JSON.stringify(part).length;
    const entryLength = JSON.stringify(key).length + partLength + 2;
    if (entryLength + 2 > MAX_ANSWER_LENGTH && tooLong.length < MAX_LISTED) {
      tooLong.push(`"${pointer}/${JsonHelper.escapeKey(key)}" (${format(partLength)} characters)`);
      continue;
    }
    if (length + entryLength > MAX_ANSWER_LENGTH) {
      break;
    }
    fitting.push([key, part]);
    length += entryLength;
  }
  const message = [
    `This answer covers entries ${format(start + 1)} to ${format(end)} of ${format(entries.length)}.`,
    tooLong.length > 0 && `Too long for it, read them with path: ${tooLong.join(', ')}.`,
    end < entries.length && `Go on with ${pointer && `path "${pointer}" and `}from ${JSON.stringify(entries[end][0])}.`,
  ];
  return { data: Object.fromEntries(fitting), message: message.filter(Boolean).join(' ') };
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

function nameOf(pointer: string): string {
  return pointer === '' ? 'The data' : `"${pointer}"`;
}

function describeKeys(value: JsonValue, pointer: string): string {
  const name = nameOf(pointer);
  if (Array.isArray(value)) {
    return `${name} is an array with ${value.length} entries.`;
  }
  if (!JsonHelper.isObject(value)) {
    return `${name} is a single value.`;
  }
  const keys = Object.keys(value).map(key => `"${JsonHelper.escapeKey(key)}"`);
  if (keys.length === 0) {
    return `${name} is empty.`;
  }
  const rest = keys.length - MAX_LISTED;
  return `${name} has ${keys.slice(0, MAX_LISTED).join(', ')}${rest > 0 ? ` and ${format(rest)} more. Read path "${pointer}" to see all of them` : ''}.`;
}
