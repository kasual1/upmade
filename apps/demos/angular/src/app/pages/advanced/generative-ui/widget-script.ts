import {
  createScriptedTransport,
  type UpmadeCanvasSnapshot,
  type UpmadeChatMessage,
  type UpmadeChatRequest,
  type UpmadeChatToolResultPart,
  type UpmadeChatTransport,
  type UpmadeScriptedAnswer,
} from '@upmade/angular-editor';
import { POMODORO_TIMER } from './pomodoro-timer';

/*
 * The generative UI demos' script: a script stands in for the model, so the demos work without an API key. A real
 * model gets the same request (the conversation and the canvas tools) and writes the widget's code itself; here only
 * its answers are scripted, the tools run for real. A real app uses `createHttpTransport('/api/chat')` instead.
 */

/** The prompt the chat box starts with. */
export const BUILD_PROMPT = 'Build a pomodoro timer';

/** The timer's size: its content (about 260 × 380) with a little room around it, so it shows without clipping. */
const SIZE = { width: 340, height: 400 };

/** The space between widgets. */
const GAP = 48;

/** The timer's colors per color word: background, text, track and buttons, accent. Its css uses the red ones. */
const PALETTES: Record<string, string[]> = {
  red: ['#fff7f5', '#3b1d17', '#fbdcd5', '#e5533d'],
  blue: ['#f5f9ff', '#172a3b', '#d5e6fb', '#3d7be5'],
  green: ['#f5fbf6', '#17351f', '#d3f0da', '#2f9e55'],
  purple: ['#f9f5ff', '#2a173b', '#e6d9fb', '#7c4ddb'],
};

const COLOR_WORD = new RegExp(`\\b(${Object.keys(PALETTES).join('|')})\\b`);

/** How the text part the session adds for the chips starts. One line per chip follows. */
const CHIPS_HEADER = 'The prompt refers to:';

/** How long each answer takes before it starts, like a model thinking. */
const DELAY_MS = 400;

/** Streamed answers arrive 40 characters every 30 ms, so writing the timer's code takes about 2.5 seconds. */
const STREAM = { chunkSize: 40, chunkDelayMs: 30 };

/** What the script reads from a tool's JSON output. */
type ToolOutput = { completed?: boolean; reason?: string; message?: string; css?: string };

/**
 * The demos' transport: answers from the script, streamed like a model writes them. With `{ stream: false }` each
 * answer arrives whole, once it is all written: it takes as long as the streamed answer, but nothing shows until
 * it is done.
 */
export function createWidgetTransport({ stream = true }: { stream?: boolean } = {}): UpmadeChatTransport {
  if (stream) {
    return createScriptedTransport(answerWidgetPrompt, { delayMs: DELAY_MS, stream: STREAM });
  }
  return createScriptedTransport(request => {
    const answer = answerWidgetPrompt(request);
    const { text = '', toolCalls = [] } = typeof answer === 'string' ? { text: answer } : answer;
    // Waits as long as streaming the same answer takes: one chunk delay per chunk.
    const chunks = [text, ...toolCalls.map(call => JSON.stringify(call.input))]
      .map(part => Math.ceil(part.length / STREAM.chunkSize))
      .reduce((sum, count) => sum + count, 0);
    return { text, toolCalls, delayMs: DELAY_MS + chunks * STREAM.chunkDelayMs };
  });
}

/**
 * One model step. A prompt builds the timer with `create_iframe`. A prompt sent with a chip, as the titlebar's color
 * menu sends it, recolors that widget with `read_iframe` and `update_iframe`.
 */
function answerWidgetPrompt(request: UpmadeChatRequest): string | UpmadeScriptedAnswer {
  // The current turn: the newest user message and what followed it.
  const lastUser = request.messages.map(message => message.role).lastIndexOf('user');
  const turn = request.messages.slice(lastUser + 1);
  const results = turn.flatMap(message => message.parts).filter((part): part is UpmadeChatToolResultPart => part.type === 'tool-result');
  const offers = (name: string) => request.tools.some(tool => tool.name === name);
  const [prompt = '', ...extra] = texts(request.messages[lastUser]);
  const objectId = extra.find(text => text.startsWith(CHIPS_HEADER))?.match(/objectId: ([^,)\s]+)/)?.[1];

  // A real model would read why a tool failed and maybe try again. This one stops.
  const failed = results.find(result => result.isError || parse(result.output).completed === false);
  if (failed) {
    const { message, reason } = parse(failed.output);
    return `I had to stop: ${failed.name} failed (${message ?? reason ?? 'no reason given'}).`;
  }

  if (objectId) {
    return answerRecolor(prompt, objectId, results, offers);
  }

  if (!offers('create_iframe')) {
    return 'I have no tool to build widgets here.';
  }

  // 1. Look at the board, to find free space.
  if (turn.length === 0 && offers('observe_canvas')) {
    return { text: 'Let me look at the board first.', toolCalls: [{ tool: 'observe_canvas', input: {} }] };
  }

  const board = readBoard(results.find(result => result.name === 'observe_canvas')?.output);
  const { x, y } = freeSpot(board);

  // 2. When the free space is out of view, move the view there first, so the user sees the widget being built.
  const moved = results.some(result => result.name === 'set_viewport');
  if (board && !isInView({ x, y }, board.viewport) && !moved && offers('set_viewport')) {
    const center = { x: x + SIZE.width / 2, y: y + SIZE.height / 2 };
    return { text: 'Moving the view to free space.', toolCalls: [{ tool: 'set_viewport', input: center }] };
  }

  // 3. Build the timer, then bring it into view. Name, position and size come first, as a model writes them, so the
  // placeholder shows (with its name) while the code is still being written.
  if (!results.some(result => result.name === 'create_iframe')) {
    const { name, html, css, script } = POMODORO_TIMER;
    return {
      text: 'Building the timer.',
      toolCalls: [
        { tool: 'create_iframe', input: { name, x, y, ...SIZE, html, css, script } },
        ...(offers('fit_viewport') ? [{ tool: 'fit_viewport', input: {} }] : []),
      ],
    };
  }

  // A widget takes clicks once it is selected.
  return /timer|pomodoro/i.test(prompt)
    ? 'Here is your timer. Select it, then press Start.'
    : 'This demo builds a pomodoro timer, so here is one. Select it, then press Start.';
}

/** Recolors the widget of the chip: reads its code, then sends its css back with the palette swapped. */
function answerRecolor(
  prompt: string,
  objectId: string,
  results: UpmadeChatToolResultPart[],
  offers: (name: string) => boolean,
): string | UpmadeScriptedAnswer {
  const color = prompt.toLowerCase().match(COLOR_WORD)?.[1];
  if (!color) {
    return 'This demo knows red, blue, green, and purple.';
  }
  if (!offers('read_iframe') || !offers('update_iframe')) {
    return 'I have no tool to change widgets here.';
  }

  // 1. Read the widget's current code.
  const read = results.find(result => result.name === 'read_iframe');
  if (!read) {
    return { text: 'Reading its code.', toolCalls: [{ tool: 'read_iframe', input: { objectId } }] };
  }

  // 2. Send its css back with the palette swapped. With `edits`, each find must occur exactly once and two of the
  // colors occur twice, so each would need surrounding code: the whole css is simpler. The widget reloads with it,
  // so a running timer starts over.
  if (!results.some(result => result.name === 'update_iframe')) {
    const css = swapPalette(parse(read.output).css ?? '', PALETTES[color]);
    return { text: `Making it ${color}.`, toolCalls: [{ tool: 'update_iframe', input: { objectId, css } }] };
  }

  return `Done: the timer is ${color} now.`;
}

/** The css with each color of a palette replaced by the color of the same role in `colors`. */
function swapPalette(css: string, colors: string[]): string {
  return css.replace(/#[0-9a-f]{6}\b/gi, hex => {
    const role = Object.values(PALETTES)
      .map(palette => palette.indexOf(hex.toLowerCase()))
      .find(index => index >= 0);
    return role === undefined ? hex : colors[role];
  });
}

/** The board as `observe_canvas` returned it, or `null` without one. */
function readBoard(output: string | undefined): UpmadeCanvasSnapshot | null {
  try {
    return JSON.parse(output ?? '') as UpmadeCanvasSnapshot;
  } catch {
    return null;
  }
}

/** Top-left corner of the timer: right of the rightmost object and top-aligned with it, or around the origin. */
function freeSpot(board: UpmadeCanvasSnapshot | null): { x: number; y: number } {
  const rightmost = (board?.objects ?? []).reduce<UpmadeCanvasSnapshot['objects'][number] | null>(
    (found, object) => (!found || object.x + object.width > found.x + found.width ? object : found),
    null,
  );
  if (rightmost) {
    return { x: Math.round(rightmost.x + rightmost.width + GAP), y: Math.round(rightmost.y) };
  }
  return { x: -SIZE.width / 2, y: -SIZE.height / 2 };
}

/** Whether the timer at `spot` is all inside the user's view. */
function isInView(spot: { x: number; y: number }, view: UpmadeCanvasSnapshot['viewport']): boolean {
  return (
    spot.x >= view.x && spot.x + SIZE.width <= view.x + view.width && spot.y >= view.y && spot.y + SIZE.height <= view.y + view.height
  );
}

/** The text parts of a message: the prompt first, then the chips (when the prompt has any). */
function texts(message: UpmadeChatMessage | undefined): string[] {
  return message?.parts.flatMap(part => (part.type === 'text' ? [part.text] : [])) ?? [];
}

/** A tool's JSON output, or `{}` when it is not JSON. */
function parse(output: string): ToolOutput {
  try {
    return JSON.parse(output) ?? {};
  } catch {
    return {};
  }
}
