import {
  createScriptedTransport,
  type HTMLUpmadeEditorElement,
  type UpmadeAgent,
  type UpmadeChatRequest,
  type UpmadeChatSession,
  type UpmadeChatTransport,
  type UpmadeScriptedAnswer,
} from '@upmade/react-editor';
import { wait } from './stage';

/** Pause between typed prompt characters, in milliseconds. */
const TYPING_DELAY = 16;

/** Pause between the last typed character and sending the prompt. */
const SEND_DELAY = 300;

/** Pause between adding an agent and typing its prompt, so one can see who the prompt goes to. */
const AGENT_ADDED_DELAY = 600;

/** How often the chat box is checked while a prompt waits for its agent. */
const AGENT_CHECK_INTERVAL = 50;

/** One step of a scripted answer: what the model answers to the request, e.g. with the ID of an object it created before. */
export type AnswerStep = string | UpmadeScriptedAnswer | ((request: UpmadeChatRequest) => string | UpmadeScriptedAnswer);

/** What the scripts read from a tool's JSON result. */
export interface ToolOutput {
  completed?: boolean;
  reason?: string;
  message?: string;
  objectIds?: string[];
  /** Of `observe_canvas`, in world units. */
  viewport?: { x: number; y: number; width: number; height: number; scale: number };
}

/** The index of the newest prompt in the conversation. */
const promptIndex = (request: UpmadeChatRequest) => request.messages.map(message => message.role).lastIndexOf('user');

/**
 * A transport that stands in for a server and its model: it answers each prompt with that prompt's steps, streamed like
 * a model writes them, and always the same. Only the model's choice of tool calls is scripted.
 * The tools run for real, as they would with `createHttpTransport('/api/chat')`.
 */
export function createPromptTransport(answers: Record<string, AnswerStep[]>): UpmadeChatTransport {
  return createScriptedTransport(
    request => {
      const index = promptIndex(request);
      const prompt = request.messages[index]?.parts.find(part => part.type === 'text')?.text ?? '';
      const steps = answers[prompt];
      if (!steps) {
        return 'This canvas plays a script, so I only answer its own prompts.';
      }
      const answered = request.messages.slice(index).filter(message => message.role === 'assistant').length;
      const step = steps[answered] ?? 'Done.';
      return typeof step === 'function' ? step(request) : step;
    },
    { delayMs: 300, stream: { chunkSize: 40, chunkDelayMs: 12 } },
  );
}

/** The results of a tool since the newest prompt, in the order of its calls. */
export function resultsOf(request: UpmadeChatRequest, tool: string): ToolOutput[] {
  return request.messages
    .slice(promptIndex(request))
    .flatMap(message => message.parts)
    .flatMap(part => (part.type === 'tool-result' && part.name === tool ? [parseOutput(part.output)] : []));
}

/** The ID of the object that the call at `index` of a tool created since the newest prompt. */
export function createdId(request: UpmadeChatRequest, tool: string, index = 0): string {
  const id = resultsOf(request, tool)[index]?.objectIds?.[0];
  if (!id) {
    throw new Error(`${tool} created no object.`);
  }
  return id;
}

function parseOutput(output: string): ToolOutput {
  try {
    return (JSON.parse(output) as ToolOutput | null) ?? {};
  } catch {
    return {};
  }
}

/** A prompt that was sent: who answers it and how far the answer is. */
export interface SentPrompt {
  /** The agent that works on it, or `null` when the prompt works as the user. */
  agent: UpmadeAgent | null;
  /** Resolves once a call of the tool is done. */
  toolDone(tool: string): Promise<void>;
  /** Resolves once the answer is complete. Rejects when the prompt or one of its tool calls failed. */
  done: Promise<void>;
}

const findChatBox = (editor: HTMLUpmadeEditorElement) => editor.querySelector('upmade-chat-box');

type ChatBox = NonNullable<ReturnType<typeof findChatBox>>;

/**
 * Waits until the chat box is free and addresses its prompts to the agent of this item of the editor's
 * `chatBoxAgentItems`, and returns the agent. The scene never adds an agent itself: it waits until the person at the
 * screen has added it with "Add agent" above the chat box, in any order. It looks again and again, since that person may
 * also pick, message or remove agents meanwhile.
 */
async function addressAgent(editor: HTMLUpmadeEditorElement, chatBox: ChatBox, itemId: string, signal: AbortSignal): Promise<UpmadeAgent> {
  const id = `upmade-chat-box-agent-${itemId}`;
  const isReady = () => chatBox.agent?.agentId === id && !chatBox.loading;
  for (;;) {
    if (isReady()) {
      const agent = await editor.getAgent(id);
      if (agent && isReady()) {
        return agent;
      }
    } else if (chatBox.agent?.agentId !== id && chatBox.agents.some(agent => agent.id === id && !agent.isLeaving)) {
      // The editor applies each value once, so it is cleared first. The agent is there, so this only selects it.
      editor.chatBoxAgentId = undefined;
      editor.chatBoxAgentId = itemId;
    }
    await wait(AGENT_CHECK_INTERVAL, signal);
  }
}

/** Types a text into the chat box as a person would. Keys pressed meanwhile don't get into it. */
async function type(chatBox: ChatBox, text: string, signal: AbortSignal): Promise<void> {
  const ignoreKey = (event: KeyboardEvent) => {
    event.preventDefault();
    event.stopPropagation();
  };
  chatBox.addEventListener('keydown', ignoreKey, { capture: true });
  try {
    for (let length = 1; length <= text.length; length++) {
      chatBox.value = text.slice(0, length);
      await wait(TYPING_DELAY, signal);
    }
    await wait(SEND_DELAY, signal);
  } finally {
    chatBox.removeEventListener('keydown', ignoreKey, { capture: true });
  }
}

/**
 * Types a prompt into the chat box as a person would and presses Enter, so the editor sends it to its `chatSession`.
 * With `agentId`, the `id` of one of the editor's `chatBoxAgentItems`, it first waits until that agent was added with "Add
 * agent" (see `addressAgent`). The prompt then goes to the agent, which comes out of the chat box and works in its own
 * session (`forAgent()`), next to the others. Resolves once the prompt is sent.
 */
export async function sendPrompt(
  editor: HTMLUpmadeEditorElement,
  session: UpmadeChatSession,
  prompt: string,
  signal: AbortSignal,
  agentId?: string,
): Promise<SentPrompt> {
  const chatBox = findChatBox(editor);
  const textarea = chatBox?.shadowRoot?.querySelector('textarea');
  if (!chatBox || !textarea) {
    throw new Error('The editor shows no chat box.');
  }
  if (agentId) {
    await addressAgent(editor, chatBox, agentId, signal);
    await wait(AGENT_ADDED_DELAY, signal);
  }
  textarea.focus();
  await type(chatBox, prompt, signal);

  // Another agent may have been picked while the prompt was typed. The prompt is followed before it is sent, so no event
  // of it is missed.
  const sent = follow(agentId ? session.forAgent(await addressAgent(editor, chatBox, agentId, signal)) : session);
  textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, composed: true }));
  textarea.blur();
  return sent;
}

function follow(session: UpmadeChatSession): SentPrompt {
  const finished = new Set<string>();
  const waiting = new Map<string, () => void>();
  let failure: string | null = null;

  const done = new Promise<void>((resolve, reject) => {
    const unsubscribe = [
      session.on('tool-call', ({ name, state, result }) => {
        if (state !== 'done') {
          return;
        }
        const output = parseOutput(result?.output ?? '');
        if (result?.isError || output.completed === false) {
          failure ??= `${name} failed: ${output.message ?? output.reason ?? result?.output}`;
        }
        finished.add(name);
        waiting.get(name)?.();
      }),
      session.on('end', ({ status, error }) => {
        unsubscribe.forEach(off => off());
        if (status !== 'completed') {
          reject(error ?? new Error(`The prompt ended early: ${status}${failure ? ` (${failure})` : ''}.`));
        } else if (failure) {
          reject(new Error(failure));
        } else {
          resolve();
        }
      }),
    ];
  });
  // The scene may be waiting for something else when the prompt fails, or be gone already.
  done.catch(() => undefined);

  return {
    agent: session.agent,
    done,
    toolDone: tool =>
      Promise.race([
        finished.has(tool) ? Promise.resolve() : new Promise<void>(resolve => waiting.set(tool, resolve)),
        // A prompt that ends without the call must not leave the scene waiting.
        done,
      ]),
  };
}
