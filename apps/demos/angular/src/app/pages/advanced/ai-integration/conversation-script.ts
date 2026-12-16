import type { UpmadeChatMessage, UpmadeChatRequest, UpmadeScriptedAnswer } from '@upmade/angular-editor';

/** The prompt the chat box starts with. */
export const SUGGESTED_PROMPT = 'Add a note';

const WIDTH = 140;
const HEIGHT = 90;
const GAP = 20;
const COLUMNS = 3;
const NOTE_STYLE = { fillColor: '#fef3c7', strokeColor: '#f59e0b' };

/** Why a tool call failed, or `null` when it worked. Canvas tools answer with JSON like `{ completed, reason }`. */
function failure(output: string): string | null {
  try {
    const { completed, reason } = JSON.parse(output);
    return completed === true ? null : String(reason ?? 'unknown reason');
  } catch {
    return 'unreadable result';
  }
}

/** How many notes the messages added: their `create_shape` calls that worked. */
function countNotes(messages: UpmadeChatMessage[]): number {
  return messages
    .flatMap(message => message.parts)
    .filter(part => part.type === 'tool-result' && part.name === 'create_shape' && !failure(part.output)).length;
}

/** The top-left corner of note `n`: three columns around x = 0, filled row by row, so notes never overlap. */
function notePosition(n: number): { x: number; y: number } {
  const column = (n - 1) % COLUMNS;
  const row = Math.floor((n - 1) / COLUMNS);
  return { x: (column - 1) * (WIDTH + GAP) - WIDTH / 2, y: -180 + row * (HEIGHT + GAP) };
}

/**
 * The demo's script: stands in for your server and its model, so the demo works without an API key. The page passes
 * it to `createScriptedTransport()`. Each request carries the whole conversation, including one restored from
 * storage, so the script numbers each note by counting the notes added earlier in it, as a real model would. A real
 * app uses `createHttpTransport('/api/chat')` instead.
 */
export function answerConversationPrompt(request: UpmadeChatRequest): string | UpmadeScriptedAnswer {
  const lastUser = request.messages.map(message => message.role).lastIndexOf('user');
  const turn = request.messages.slice(lastUser + 1);
  const added = countNotes(request.messages.slice(0, lastUser));
  const n = added + 1;

  // The note was added (or not): say so and end the turn.
  const result = turn.flatMap(message => message.parts).find(part => part.type === 'tool-result');
  if (result) {
    const reason = failure(result.output);
    return reason ? `I could not add note ${n} (${reason}).` : `Added note ${n}.`;
  }

  const first = request.messages[lastUser]?.parts[0];
  const prompt = first?.type === 'text' ? first.text : '';
  // "How many notes?" and prompts that are not about notes get the count, which shows what the model remembers.
  if (/\bhow many\b/i.test(prompt) || !/\b(notes?|another|again)\b/i.test(prompt)) {
    return `I can only add notes, and have added ${added} so far. Try "${SUGGESTED_PROMPT}".`;
  }
  if (!request.tools.some(tool => tool.name === 'create_shape')) {
    return 'I have no tool to add notes with.';
  }
  return {
    text: `Adding note ${n}.`,
    toolCalls: [
      {
        tool: 'create_shape',
        input: { shapeType: 'rectangle', ...notePosition(n), width: WIDTH, height: HEIGHT, text: `Note ${n}`, style: NOTE_STYLE },
      },
    ],
  };
}
