import {
  createScriptedTransport,
  type UpmadeChatMessage,
  type UpmadeChatRequest,
  type UpmadeChatToolCallPart,
  type UpmadeChatToolResultPart,
  type UpmadeChatTransport,
  type UpmadeScriptedAnswer,
} from '@upmade/angular-editor';

/** The prompt the chat box starts with. */
export const SUGGESTED_PROMPT = 'Add notes: Goals, Risks, Next steps';

const MAX_ITEMS = 5;
const NOTE = { width: 160, height: 80 };
const NOTE_STYLE = { fillColor: '#fef3c7', strokeColor: '#f59e0b' };
/** Where the first row starts, below the seed shapes (they end at y = 120), and how far apart notes and rows are. */
const ROW_START = { x: -260, y: 160 };
const NOTE_STEP = 180;
const ROW_STEP = 110;

/** What the script reads from a tool's JSON output. */
type ToolOutput = { completed?: boolean; objectIds?: string[]; reason?: string; message?: string };

/**
 * The demo's transport: a script stands in for your server and its model, so the demo works without an API key. A
 * real model gets the same request (the conversation and the canvas tools) and chooses its tool calls itself; here
 * only that choice is scripted, the tools run for real, through the cursor of the agent the prompt goes to. Each step
 * reads the current turn: one note per step for each item after the colon, in a new row for each prompt, then it
 * shows the row. Every agent's session (`forAgent()`) sends through this one transport, so the row counter is shared,
 * and the delay keeps each prompt busy for a few seconds, so a second agent can start while the first still writes.
 * A real app uses `createHttpTransport('/api/chat')` instead.
 */
export function createAgentsTransport(): UpmadeChatTransport {
  let rows = 0;
  return createScriptedTransport(request => answerNotesPrompt(request, () => rows++), {
    delayMs: 1200,
    stream: { chunkSize: 40, chunkDelayMs: 12 },
  });
}

/** One model step: the next note of the prompt, then a view of the row, then the answer. */
function answerNotesPrompt(request: UpmadeChatRequest, nextRow: () => number): string | UpmadeScriptedAnswer {
  // The current turn: the newest user message and what followed it.
  const lastUser = request.messages.map(message => message.role).lastIndexOf('user');
  const turn = request.messages.slice(lastUser + 1);
  const results = turn.flatMap(message => message.parts).filter((part): part is UpmadeChatToolResultPart => part.type === 'tool-result');
  const offers = (name: string) => request.tools.some(tool => tool.name === name);
  const items = itemsOf(promptOf(request.messages[lastUser]));

  // A real model would read why a tool failed and maybe try again. This one stops.
  const failed = results.find(result => result.isError || parse(result.output).completed === false);
  if (failed) {
    const { message, reason } = parse(failed.output);
    return `I had to stop: ${failed.name} failed (${message ?? reason ?? 'no reason given'}).`;
  }

  // 1. The first note, in a new row for this prompt.
  const notes = results.filter(result => result.name === 'create_shape');
  if (notes.length === 0) {
    if (!offers('create_shape')) {
      return 'I have no tool to add notes here.';
    }
    const y = ROW_START.y + nextRow() * ROW_STEP;
    return { text: `Adding ${items.length === 1 ? 'a note' : `${items.length} notes`}.`, toolCalls: [addNote(items[0], 0, y)] };
  }

  // 2. The next note, one per step, in the row of the first.
  if (notes.length < items.length) {
    const item = items[notes.length];
    return { text: `Adding "${item}".`, toolCalls: [addNote(item, notes.length, rowOf(turn))] };
  }

  // 3. Pan and zoom the view to the row, with the IDs the create_shape results returned.
  const noteIds = notes.map(result => parse(result.output).objectIds?.[0]).filter((id): id is string => typeof id === 'string');
  if (noteIds.length > 0 && offers('fit_viewport') && !results.some(result => result.name === 'fit_viewport')) {
    return { text: 'Bringing them into view.', toolCalls: [{ tool: 'fit_viewport', input: { objectIds: noteIds } }] };
  }

  return 'Done.';
}

/** The `create_shape` call of the note at `index` in its row. */
function addNote(text: string, index: number, y: number) {
  return {
    tool: 'create_shape',
    input: { shapeType: 'rectangle', x: ROW_START.x + index * NOTE_STEP, y, ...NOTE, text, style: NOTE_STYLE },
  };
}

/** The text the user typed (chips follow it as a second text part). */
function promptOf(message: UpmadeChatMessage | undefined): string {
  const part = message?.parts.find(part => part.type === 'text');
  return part?.type === 'text' ? part.text : '';
}

/** The 1 to 5 items after the colon of "Add notes: Goals, Risks, Next steps". Without any, the prompt's first line. */
function itemsOf(prompt: string): string[] {
  const colon = prompt.indexOf(':');
  const items = (colon === -1 ? '' : prompt.slice(colon + 1))
    .split(/[,\n]/)
    .map(item => item.trim().replace(/[.!?]+$/, ''))
    .filter(item => item !== '');
  return items.length > 0 ? items.slice(0, MAX_ITEMS) : [prompt.split('\n')[0].trim().slice(0, 60) || 'Note'];
}

/** The top edge of this prompt's row: the `y` of the turn's first `create_shape` call. */
function rowOf(turn: UpmadeChatMessage[]): number {
  const first = turn
    .flatMap(message => message.parts)
    .find((part): part is UpmadeChatToolCallPart => part.type === 'tool-call' && part.name === 'create_shape');
  // A tool call's input is an object or a JSON string.
  const input = (typeof first?.input === 'string' ? parse(first.input) : first?.input) as { y?: unknown } | undefined;
  return typeof input?.y === 'number' ? input.y : ROW_START.y;
}

/** A tool's JSON output, or `{}` when it is not JSON. */
function parse(output: string): ToolOutput {
  try {
    return JSON.parse(output) ?? {};
  } catch {
    return {};
  }
}
