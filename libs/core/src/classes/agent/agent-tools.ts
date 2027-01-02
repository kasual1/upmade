import type { UpmadeAgentTool, UpmadeAgentToolsOptions } from '../../interfaces/agent.interface';
import { bindCanvasTool, createCanvasToolEnv, isCanvasToolOffered, type UpmadeToolActor } from './canvas-tool';
import { UPMADE_CANVAS_TOOLS } from './canvas-tool-definitions';
import { callWidgetTool, createWidgetTool, readWidgetTool, updateWidgetTool } from './widget-tool-definitions';

export { AGENT_TOOL_REASON_HINTS, formatAgentToolResult, type UpmadeToolActor } from './canvas-tool';
export { MODEL_IFRAME_CONTENT_SECURITY_POLICY } from './canvas-tool-definitions';

/**
 * Creates the provider-neutral tools of an actor from the canvas tool definitions (`UPMADE_CANVAS_TOOLS`):
 * those offered to the actor's kind and enabled by the options, filtered by `only` and renamed by `prefix`.
 * Each tool is a self-contained object (its `run` works when copied, as tool runners do) and never throws for
 * mistakes of the model. An actor working as the user gets no `click`, `select`, `clear_selection`, `undo` or
 * `redo`, and descriptions written for working as the user.
 */
export function createActorTools(actor: UpmadeToolActor, options: UpmadeAgentToolsOptions = {}): UpmadeAgentTool[] {
  const env = createCanvasToolEnv(actor, options);
  return UPMADE_CANVAS_TOOLS.filter(definition => isCanvasToolOffered(definition, env) && isToolWanted(definition.name, options)).map(definition =>
    bindCanvasTool(actor, definition, options),
  );
}

const WIDGET_TOOLS = [createWidgetTool, readWidgetTool, updateWidgetTool, callWidgetTool];

/** Whether the option `only` lets a tool through. It takes names with and without the prefix. */
export function isToolWanted(name: string, { only, prefix = '' }: UpmadeAgentToolsOptions): boolean {
  return !only || only.includes(name) || (prefix !== '' && only.includes(`${prefix}${name}`));
}

/** Whether the options ask for tools that use widgets. They are offered once widgets are known. */
export function asksForWidgetTools(options: UpmadeAgentToolsOptions): boolean {
  return options.widgets !== false && WIDGET_TOOLS.some(({ name }) => isToolWanted(name, options));
}

/** The tools of an agent (`agent.tools()`). */
export function createAgentTools(agent: UpmadeToolActor, options: UpmadeAgentToolsOptions = {}): UpmadeAgentTool[] {
  return createActorTools(agent, options);
}
