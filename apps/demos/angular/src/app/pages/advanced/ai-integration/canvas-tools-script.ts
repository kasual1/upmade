import type { UpmadeCanvasSnapshot, UpmadeChatMessage, UpmadeChatRequest, UpmadeChatToolResultPart, UpmadeScriptedAnswer } from '@upmade/angular-editor';

/** The prompt the chat box starts with. */
export const SUGGESTED_PROMPT = 'Draw a flowchart: Idea → Build → Ship';

const DEFAULT_STEPS = ['Idea', 'Build', 'Ship'];
const BOX = { width: 160, height: 70 };
const GAP = 80;
/** Angular pink, as in the demo's seed objects and theme. */
const BOX_STYLE = { fillColor: '#ffd5ea', strokeColor: '#ff6ab5' };
const ARROW = { arrows: { end: { enabled: true } } };

/** What the script reads from a tool's JSON output. */
type ToolOutput = { completed?: boolean; objectIds?: string[]; reason?: string; message?: string };

/**
 * The demo's script: stands in for your server and its model, so the demo works without an API key. The page passes
 * it to `createScriptedTransport()`. A real model gets the same request (the conversation and the canvas tools) and
 * chooses its tool calls itself; here only that choice is scripted, the tools run for real. Each step reads the
 * current turn: look at the board, draw one box per step of the prompt in free space inside the view, then connect the
 * boxes with the IDs they came back with. A real app uses `createHttpTransport('/api/chat')` instead.
 */
export function answerFlowchartPrompt(request: UpmadeChatRequest): string | UpmadeScriptedAnswer {
  return drawFlowchart(request, false);
}

/** Like `answerFlowchartPrompt()`, but once the boxes are connected, the agent selects everything on the board. */
export function answerFlowchartPromptAndSelectAll(request: UpmadeChatRequest): string | UpmadeScriptedAnswer {
  return drawFlowchart(request, true);
}

function drawFlowchart(request: UpmadeChatRequest, selectAll: boolean): string | UpmadeScriptedAnswer {
  // The current turn: the newest user message and what followed it.
  const lastUser = request.messages.map(message => message.role).lastIndexOf('user');
  const turn = request.messages.slice(lastUser + 1);
  const results = turn.flatMap(message => message.parts).filter((part): part is UpmadeChatToolResultPart => part.type === 'tool-result');
  const offers = (name: string) => request.tools.some(tool => tool.name === name);
  const named = stepsOf(promptOf(request.messages[lastUser]));
  const steps = named ?? DEFAULT_STEPS;

  // A real model would read why a tool failed and maybe try again. This one stops.
  // The flowchart is done by the time it selects, so a failed selection doesn't matter.
  const failed = results.find(result => result.name !== 'select' && (result.isError || parse(result.output).completed === false));
  if (failed) {
    const { message, reason } = parse(failed.output);
    return `I had to stop: ${failed.name} failed (${message ?? reason ?? 'no reason given'}).`;
  }

  // 1. Look at the board, to find free space.
  if (turn.length === 0 && offers('observe_canvas')) {
    return { text: 'Let me look at the board first.', toolCalls: [{ tool: 'observe_canvas', input: {} }] };
  }

  // 2. One box per step, in a row in free space inside the view.
  const shapes = results.filter(result => result.name === 'create_shape');
  if (shapes.length === 0) {
    if (!offers('create_shape')) {
      return 'I have no tool to draw shapes here.';
    }
    const { x, y, width, height, gap } = layoutRow(results.find(result => result.name === 'observe_canvas')?.output, steps.length);
    return {
      text: `Drawing ${steps.length} boxes in free space.`,
      toolCalls: steps.map((text, i) => ({
        tool: 'create_shape',
        input: { shapeType: 'rectangle', x: x + i * (width + gap), y, width, height, text, style: BOX_STYLE },
      })),
    };
  }

  // 3. Connect the boxes in order, with the IDs the create_shape results returned.
  const boxIds = shapes.map(result => parse(result.output).objectIds?.[0]).filter((id): id is string => typeof id === 'string');
  if (boxIds.length < 2) {
    return 'I could not draw the boxes.';
  }
  if (offers('connect') && !results.some(result => result.name === 'connect')) {
    return {
      text: 'Connecting them in order.',
      toolCalls: boxIds.slice(1).map((to, i) => ({ tool: 'connect', input: { from: boxIds[i], to, style: ARROW } })),
    };
  }

  // 4. Select everything: what was on the board before, the boxes and the arrows. Only agents have this tool.
  if (selectAll && offers('select') && !results.some(result => result.name === 'select')) {
    const before = topLevelIds(results.find(result => result.name === 'observe_canvas')?.output);
    const arrowIds = results.filter(result => result.name === 'connect').flatMap(result => parse(result.output).objectIds ?? []);
    return { text: 'Selecting everything.', toolCalls: [{ tool: 'select', input: { objectIds: [...before, ...boxIds, ...arrowIds] } }] };
  }

  const chain = steps.join(' → ');
  const done = named
    ? `Here is your flowchart: ${chain}.`
    : `This demo draws flowcharts, so I drew ${chain}. Name your own steps, e.g. "Draw a flowchart: Plan -> Do -> Check".`;
  // Working as the user, everything this prompt did is one step of the user's undo history. An agent's changes
  // (a prompt sent to an agent picked above the chat box) go into the agent's own history instead.
  return request.mode === 'user' ? `${done} Click an empty spot on the board and press Ctrl+Z to undo all of it at once.` : done;
}

/** The text the user typed (chips follow it as a second text part). */
function promptOf(message: UpmadeChatMessage | undefined): string {
  const part = message?.parts.find(part => part.type === 'text');
  return part?.type === 'text' ? part.text : '';
}

/** The 2 to 5 steps of "Draw a flowchart: Idea → Build → Ship" (or with "->"). `null` when it names none. */
function stepsOf(prompt: string): string[] | null {
  const steps = prompt
    .slice(prompt.indexOf(':') + 1)
    .split(/→|-+>/)
    .map(step => step.trim().replace(/[.!?]+$/, ''))
    .filter(step => step !== '');
  return steps.length >= 2 ? steps.slice(0, 5) : null;
}

/** A tool's JSON output, or `{}` when it is not JSON. */
function parse(output: string): ToolOutput {
  try {
    return JSON.parse(output) ?? {};
  } catch {
    return {};
  }
}

/** The IDs of the objects in a snapshot, without those inside a group. */
function topLevelIds(snapshot: string | undefined): string[] {
  try {
    const { objects } = JSON.parse(snapshot ?? '') as UpmadeCanvasSnapshot;
    return objects.filter(object => !object.parentId).map(object => object.id);
  } catch {
    return [];
  }
}

/**
 * Where the row of boxes goes: inside the visible part of the board, so the view needs no `fit_viewport` afterwards.
 * The row shrinks to fit the view's width and takes the free strip closest to the view's center.
 */
function layoutRow(snapshot: string | undefined, count: number): { x: number; y: number; width: number; height: number; gap: number } {
  try {
    const { viewport, objects } = JSON.parse(snapshot ?? '') as UpmadeCanvasSnapshot;
    const scale = Math.min(1, (viewport.width * 0.9) / (count * BOX.width + (count - 1) * GAP));
    const width = Math.round(BOX.width * scale);
    const height = Math.round(BOX.height * scale);
    const gap = Math.round(GAP * scale);
    const x = Math.round(viewport.x + (viewport.width - (count * width + (count - 1) * gap)) / 2);
    const center = viewport.y + (viewport.height - height) / 2;
    // A row is free when no object reaches into it (plus a margin of half a gap above and below).
    const free = (y: number) => objects.every(object => object.y + object.height <= y - gap / 2 || object.y >= y + height + gap / 2);
    // Try the center first, then strips further and further above and below it, as long as they are in view.
    for (let offset = 0; offset <= (viewport.height - height) / 2; offset += gap / 2) {
      const y = [center + offset, center - offset].find(free);
      if (y !== undefined) {
        return { x, y: Math.round(y), width, height, gap };
      }
    }
    return { x, y: Math.round(center), width, height, gap };
  } catch {
    return { x: 0, y: 0, ...BOX, gap: GAP };
  }
}
