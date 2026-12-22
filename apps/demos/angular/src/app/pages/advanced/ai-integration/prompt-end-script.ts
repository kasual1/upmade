import type { UpmadeChatMessage, UpmadeChatRequest, UpmadeScriptedAnswer } from '@upmade/angular-editor';

/** The prompt the chat box starts with. */
export const SUGGESTED_PROMPT = 'Add six notes, one by one';

const NUMBER_WORDS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const MAX_NOTES = 12;
const COLUMNS = 3;
const WIDTH = 160;
const HEIGHT = 100;
const GAP = 20;
const NOTE_STYLE = { fillColor: '#fef3c7', strokeColor: '#f59e0b' };

/** What the script reads from a tool result. Canvas tools answer with JSON like `{ completed, reason }`. */
type ToolOutput = { completed?: unknown; reason?: unknown };

/** The text the user typed: the first part of their message. Chips come after it. */
function promptOf(message: UpmadeChatMessage): string {
  const first = message.parts[0];
  return first?.type === 'text' ? first.text : '';
}

/** Whether a prompt asks to go on with the one before, e.g. after the step limit. */
function isContinue(prompt: string): boolean {
  return /^\s*(please\s+)?(continue|go on|keep going|carry on)\b/i.test(prompt);
}

/** How many notes a prompt asks for, or `null` when it asks for something else. */
function notesAskedFor(prompt: string): number | null {
  const words: string[] = prompt.toLowerCase().replace(/one (by one|at a time)/g, '').match(/\w+/g) ?? [];
  if (!words.includes('note') && !words.includes('notes')) {
    return null;
  }
  for (const word of words) {
    const count = /^\d+$/.test(word) ? Number(word) : NUMBER_WORDS.indexOf(word) + 1;
    if (count > 0) {
      return Math.min(count, MAX_NOTES);
    }
  }
  return words.includes('notes') ? 6 : 1;
}

/** What the `create_shape` calls among the messages returned; `{}` for a result that is not JSON. */
function noteResults(messages: UpmadeChatMessage[]): ToolOutput[] {
  return messages
    .flatMap(message => message.parts)
    .flatMap(part => (part.type === 'tool-result' && part.name === 'create_shape' ? [parse(part.output)] : []));
}

function parse(output: string): ToolOutput {
  try {
    const value = JSON.parse(output);
    return typeof value === 'object' && value !== null ? value : {};
  } catch {
    return {};
  }
}

/** How many notes the messages added. */
function countAdded(messages: UpmadeChatMessage[]): number {
  return noteResults(messages).filter(result => result.completed === true).length;
}

/** The top-left corner of a note: three columns around the center, so notes never overlap. */
function notePosition(index: number): { x: number; y: number } {
  return { x: -260 + (index % COLUMNS) * (WIDTH + GAP), y: -110 + Math.floor(index / COLUMNS) * (HEIGHT + GAP) };
}

/**
 * The demo's script: stands in for your server and its model, so the demo works without an API key. The page passes
 * it to `createScriptedTransport()`. Like a model, it answers one step at a time: each answer adds one note, and once
 * all notes are there, a text answer ends the prompt. That answer is a step too. "continue" goes on with the prompt
 * before it, counting the notes that prompt already added. A real app uses `createHttpTransport('/api/chat')` instead.
 */
export function answerNotesPrompt(request: UpmadeChatRequest): string | UpmadeScriptedAnswer {
  const { messages } = request;
  // The task is the last prompt that is not a "continue".
  const task = messages.map(message => message.role === 'user' && !isContinue(promptOf(message))).lastIndexOf(true);
  if (task === -1) {
    return `There is nothing to continue yet. Try "${SUGGESTED_PROMPT}".`;
  }
  const count = notesAskedFor(promptOf(messages[task]));
  if (count === null || !request.tools.some(tool => tool.name === 'create_shape')) {
    return `I only add notes here, one per answer. Try "${SUGGESTED_PROMPT}".`;
  }
  // Also counts the notes of earlier prompts that ended early, so "continue" picks up where they stopped.
  const added = countAdded(messages.slice(task + 1));

  // A note that could not be added ends this prompt with an explanation instead of a retry.
  const lastUser = messages.map(message => message.role).lastIndexOf('user');
  const failed = noteResults(messages.slice(lastUser + 1)).find(result => result.completed !== true);
  if (failed) {
    return `I could not add note ${added + 1}${typeof failed.reason === 'string' ? ` (${failed.reason})` : ''}.`;
  }
  if (added >= count) {
    return `Done: added ${count} ${count === 1 ? 'note' : 'notes'}.`;
  }
  return {
    text: `Adding note ${added + 1} of ${count}.`,
    toolCalls: [
      {
        tool: 'create_shape',
        input: {
          shapeType: 'rectangle',
          ...notePosition(countAdded(messages)),
          width: WIDTH,
          height: HEIGHT,
          text: `Note ${added + 1}`,
          style: NOTE_STYLE,
        },
      },
    ],
  };
}
