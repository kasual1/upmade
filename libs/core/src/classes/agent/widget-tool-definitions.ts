import { parseJsonObject, refuseWidgetUse, waitForWidget } from '../../helpers/agentic-widget.helper';
import type { JsonObject } from '../../helpers/json.helper';
import type { UpmadeAgenticCallWidgetAction, UpmadeAgenticUpdateWidgetAction } from '../../interfaces/agentic-action.interface';
import type { UpmadeAgentToolResult } from '../../interfaces/agent.interface';
import { UpmadeWidgetError } from '../objects/widget-error.class';
import { UpmadeWidgetObject } from '../objects/widget-object.class';
import {
  CALL_WIDGET_TOOL_DESCRIPTION,
  CALL_WIDGET_TOOL_NAME,
  CALL_WIDGET_TOOL_SCHEMA,
  CREATE_WIDGET_TOOL_DESCRIPTION,
  CREATE_WIDGET_TOOL_NAME,
  createWidgetToolSchema,
  READ_WIDGET_TOOL_DESCRIPTION,
  READ_WIDGET_TOOL_NAME,
  readWidgetToolSchema,
  UPDATE_WIDGET_TOOL_DESCRIPTION,
  UPDATE_WIDGET_TOOL_NAME,
  UPDATE_WIDGET_TOOL_SCHEMA,
  type UpmadeCallWidgetToolInput,
  type UpmadeCreateWidgetToolInput,
  type UpmadeReadWidgetToolInput,
  type UpmadeUpdateWidgetToolInput,
} from './agent-tool-schemas';
import { defineCanvasTool, formatAgentToolResult, toolInput, type UpmadeCanvasToolContext, type UpmadeCanvasToolEnv, type UpmadeCanvasToolInputContext } from './canvas-tool';
import { createWidgetGuide, limitResult, readDataPart, toAgentText } from './widget-guide';

/** Whether the widget tools are offered: only with a widget that agents may use. */
export function widgetToolsEnabled({ options, widgets }: UpmadeCanvasToolEnv): boolean {
  return (options.widgets ?? true) && widgets.length > 0;
}

function jsonObject(value: unknown, field: string, ctx: UpmadeCanvasToolInputContext): JsonObject {
  try {
    return parseJsonObject(value, field);
  } catch (error) {
    return ctx.invalid((error as Error).message);
  }
}

/** Places a registered widget. */
export const createWidgetTool = defineCanvasTool<
  UpmadeCreateWidgetToolInput,
  { widget: string; data?: JsonObject; options: { x: number; y: number; width?: number; height?: number; name?: string } }
>({
  name: CREATE_WIDGET_TOOL_NAME,
  enabled: widgetToolsEnabled,
  description: CREATE_WIDGET_TOOL_DESCRIPTION,
  inputSchema: ({ widgets }) =>
    createWidgetToolSchema(widgets.map(({ definition: { id, title, description } }) => ({ id, title: toAgentText(title), description: toAgentText(description) }))),
  textFields: ['name'],
  example: { widget: 'acme.checklist', x: 0, y: 0, name: 'Tasks' },
  prepare: ({ widget, x, y, width, height, name, data }, ctx) => ({
    widget,
    ...(data === undefined ? {} : { data: jsonObject(data, 'data', ctx) }),
    options: {
      x: toolInput.finite(x, 'x'),
      y: toolInput.finite(y, 'y'),
      ...(width === undefined ? {} : { width: toolInput.positive(width, 'width') }),
      ...(height === undefined ? {} : { height: toolInput.positive(height, 'height') }),
      ...(name === undefined ? {} : { name: toolInput.string(name, 'name') }),
    },
  }),
  execute: async ({ widget, data, options }, ctx) => {
    const { core } = ctx;
    if (!core || !ctx.isAdded) {
      return ctx.removedResult();
    }
    if (!core.store.objects?.isReady) {
      return ctx.refusalResult('engine-disconnected');
    }
    let object: UpmadeWidgetObject;
    try {
      object = UpmadeWidgetObject.create(core, widget, { ...options, data });
    } catch (error) {
      if (!(error instanceof UpmadeWidgetError)) {
        throw error;
      }
      return error.code === 'not-found' ? ctx.refusalResult('widget-unavailable', [], `The widget "${widget}" is no longer installed.`) : ctx.invalid(error.message);
    }
    const refusal = refuseWidgetUse(core, object, data ? 'write' : 'describe');
    if (refusal) {
      return ctx.refusalResult(refusal.reason, [], refusal.message);
    }
    object.width = Math.max(object.width, object.minimumSize.width);
    object.height = Math.max(object.height, object.minimumSize.height);
    return ctx.perform({ type: 'addObject', object }, { details: () => (data ? {} : createWidgetGuide(object.definition!)) });
  },
});

/** Tells how to use a widget, and what it contains. */
export const readWidgetTool = defineCanvasTool<UpmadeReadWidgetToolInput>({
  name: READ_WIDGET_TOOL_NAME,
  enabled: widgetToolsEnabled,
  description: READ_WIDGET_TOOL_DESCRIPTION,
  inputSchema: ({ widgets }) => readWidgetToolSchema(widgets.map(({ definition }) => definition.id)),
  removedFirst: true,
  example: { objectId: 'a' },
  prepare: ({ objectId, widget, path, from }, ctx) => {
    if ((objectId === undefined) === (widget === undefined)) {
      ctx.invalid('Give either "objectId" or "widget".');
    }
    // Some models send an empty string for what they leave out.
    const start = from === undefined || from === '' ? undefined : toolInput.string(from, 'from');
    const part = path ?? (start === undefined ? undefined : '');
    if (part !== undefined && objectId === undefined) {
      ctx.invalid('"path" and "from" need "objectId".');
    }
    return {
      ...(objectId === undefined ? {} : { objectId: toolInput.string(objectId, 'objectId') }),
      ...(widget === undefined ? {} : { widget }),
      ...(part === undefined ? {} : { path: toolInput.string(part, 'path') }),
      ...(start === undefined ? {} : { from: start }),
    };
  },
  execute: async ({ objectId, widget, path, from }, ctx) => {
    if (!ctx.core || !ctx.isAdded) {
      return ctx.removedResult();
    }
    if (objectId === undefined) {
      const definition = ctx.core.widgetRegistry.get(widget!)?.definition;
      return definition
        ? formatAgentToolResult({ completed: true, ...createWidgetGuide(definition) })
        : ctx.refusalResult('widget-unavailable', [], `The widget "${widget}" is no longer installed.`);
    }
    // Changes queued in the same reply come first.
    await ctx.whenIdle();
    return readWidgetObject(objectId, path, from, ctx);
  },
});

async function readWidgetObject(objectId: string, path: string | undefined, from: string | undefined, ctx: UpmadeCanvasToolContext): Promise<string> {
  let object = findWidget(objectId, ctx);
  if (typeof object === 'string') {
    return object;
  }
  const refusal = refuseWidgetUse(ctx.core!, object, path === undefined ? 'describe' : 'read');
  if (refusal) {
    return ctx.refusalResult(refusal.reason, refusal.objectIds, refusal.message);
  }
  const isDataVisible = object.definition!.agents?.data !== 'none';
  // Older data is converted first, so that it matches the guide. A widget without visible data describes itself.
  const mustWait = isDataVisible ? object.availability === 'outdated' : true;
  const failure = mustWait ? await waitForWidget(object, isDataVisible, ctx.signal) : null;
  if (failure && (isDataVisible || failure.reason === 'aborted')) {
    return ctx.refusalResult(failure.reason, failure.objectIds, failure.message);
  }
  // Everything may have changed meanwhile.
  object = mustWait ? findWidget(objectId, ctx) : object;
  if (typeof object === 'string') {
    return object;
  }
  const { definition, data, session } = object;
  if (path !== undefined) {
    return formatAgentToolResult({ completed: true, objectIds: [objectId], ...readDataPart(data as JsonObject, path, from) });
  }
  const { guide, message: omitted } = createWidgetGuide(definition!);
  const content: Partial<UpmadeAgentToolResult> = isDataVisible ? readDataPart(data as JsonObject, '') : { summary: session.summary || undefined, message: failure?.message };
  const message = [omitted, content.message].filter(Boolean).join(' ');
  return formatAgentToolResult({ completed: true, objectIds: [objectId], guide, ...content, message: message || undefined });
}

/** The widget a call is about, or the answer when there is none. */
function findWidget(objectId: string, ctx: UpmadeCanvasToolContext): UpmadeWidgetObject | string {
  if (!ctx.core || !ctx.isAdded) {
    return ctx.removedResult();
  }
  const map = ctx.core.store.objects;
  if (!map?.isReady) {
    return ctx.refusalResult('engine-disconnected');
  }
  const object = map.findById(objectId);
  return object instanceof UpmadeWidgetObject ? object : ctx.refusalResult('invalid-target', [objectId]);
}

/** Changes the data of a widget. */
export const updateWidgetTool = defineCanvasTool<UpmadeUpdateWidgetToolInput, UpmadeAgenticUpdateWidgetAction>({
  name: UPDATE_WIDGET_TOOL_NAME,
  enabled: widgetToolsEnabled,
  description: UPDATE_WIDGET_TOOL_DESCRIPTION,
  inputSchema: UPDATE_WIDGET_TOOL_SCHEMA,
  example: { objectId: 'a', data: '{"items":{"i1":{"done":true}}}' },
  prepare: ({ objectId, data }, ctx) => ({ type: 'updateWidget', objectId: toolInput.string(objectId, 'objectId'), data: jsonObject(data, 'data', ctx) }),
  execute: (action, ctx) => ctx.perform(action, { describeObjects: false, details: ({ message }) => ({ message }) }),
});

/** Runs one of a widget's actions. */
export const callWidgetTool = defineCanvasTool<UpmadeCallWidgetToolInput, UpmadeAgenticCallWidgetAction>({
  name: CALL_WIDGET_TOOL_NAME,
  enabled: widgetToolsEnabled,
  description: CALL_WIDGET_TOOL_DESCRIPTION,
  inputSchema: CALL_WIDGET_TOOL_SCHEMA,
  example: { objectId: 'a', action: 'add_items', input: '{"texts":["Book a room"]}' },
  prepare: ({ objectId, action, input }, ctx) => ({
    type: 'callWidget',
    objectId: toolInput.string(objectId, 'objectId'),
    action: toolInput.string(action, 'action') || ctx.invalid('"action" must not be empty.'),
    ...(input === undefined || input === '' ? {} : { input: jsonObject(input, 'input', ctx) }),
  }),
  execute: (action, ctx) => ctx.perform(action, { describeObjects: false, details: ({ output }) => limitResult(output) }),
});
