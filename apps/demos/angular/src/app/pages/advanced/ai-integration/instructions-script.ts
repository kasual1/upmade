import type {
  UpmadeCanvasSnapshot,
  UpmadeChatRequest,
  UpmadeChatToolResultPart,
  UpmadeScriptedAnswer,
  UpmadeScriptedToolCall,
} from '@upmade/angular-editor';

/** The prompt the chat box starts with. */
export const SUGGESTED_PROMPT = 'Add a sticky note';

const NOTE = { width: 140, height: 100 };
const GAP = 20;
/** The notes go in a row above the shapes, from left to right. */
const ROW = { x: -230, y: -310 };

/** The house colors in `system`, e.g. "fill #ffd5ea, stroke #ff6ab5". A color it doesn't name is left out. */
function houseColors(system = ''): { fillColor?: string; strokeColor?: string } {
  return {
    fillColor: /fill (#[0-9a-f]+)/i.exec(system)?.[1],
    strokeColor: /stroke (#[0-9a-f]+)/i.exec(system)?.[1],
  };
}

/** The open board, from the app data in `context`. */
function boardName(context: Record<string, unknown> | undefined): string | undefined {
  const board = context?.['board'];
  return typeof board === 'string' ? board : undefined;
}

/** The next free place in the row: right of what is already in it, from the `observe_canvas` result. */
function nextInRow(snapshot: string | undefined): { x: number; y: number } {
  try {
    const { objects } = JSON.parse(snapshot ?? '') as UpmadeCanvasSnapshot;
    const inRow = objects.filter(object => object.y < ROW.y + NOTE.height && object.y + object.height > ROW.y);
    return { x: Math.max(ROW.x, ...inRow.map(object => object.x + object.width + GAP)), y: ROW.y };
  } catch {
    return ROW;
  }
}

/** Whether a tool did what it was asked. */
function succeeded(result: UpmadeChatToolResultPart): boolean {
  try {
    return JSON.parse(result.output).completed === true;
  } catch {
    return false;
  }
}

/**
 * The demo's script: stands in for your server and its model, so the demo works without an API key. The page passes
 * it to `createScriptedTransport()`. A real model reads the whole `system` text and the `context` data; this script
 * only picks the colors out of `system` and the board's name out of `context`. Like a model, it looks at the canvas,
 * adds a note in the house colors in a row above the shapes, fits the view and says it is done. A real app uses
 * `createHttpTransport('/api/chat')` instead.
 */
export function answerInstructionsPrompt(request: UpmadeChatRequest): string | UpmadeScriptedAnswer {
  // The current turn: what followed the newest user message.
  const lastUser = request.messages.map(message => message.role).lastIndexOf('user');
  const results = request.messages
    .slice(lastUser + 1)
    .flatMap(message => message.parts)
    .filter((part): part is UpmadeChatToolResultPart => part.type === 'tool-result');
  const offers = (name: string) => request.tools.some(tool => tool.name === name);
  const board = boardName(request.context);
  const where = board ? ` to the ${board} board` : '';

  // The note is placed: say how it went.
  const created = results.find(result => result.name === 'create_shape');
  if (created) {
    return succeeded(created) ? `Added a note${where}.` : 'I could not add the note.';
  }
  if (!offers('create_shape')) {
    return 'I cannot add notes here.';
  }
  // First look at the canvas, to find the next free place in the row.
  const observed = results.find(result => result.name === 'observe_canvas');
  if (!observed && offers('observe_canvas')) {
    return { text: 'Let me find a free spot.', toolCalls: [{ tool: 'observe_canvas', input: {} }] };
  }
  const note: UpmadeScriptedToolCall = {
    tool: 'create_shape',
    input: {
      shapeType: 'rectangle',
      ...nextInRow(observed?.output),
      ...NOTE,
      text: board ? `${board} note` : 'Note',
      style: houseColors(request.system),
    },
  };
  // Then show the whole board, the new note included.
  const fit: UpmadeScriptedToolCall[] = offers('fit_viewport') ? [{ tool: 'fit_viewport', input: {} }] : [];
  return { text: `Adding a note${where}.`, toolCalls: [note, ...fit] };
}
