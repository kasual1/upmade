import { ANSWER_BROKE_OFF, MODEL_BUSY, UpmadeChatError } from '../errors';
import type { UpmadeChatMessage, UpmadeChatPart, UpmadeChatStreamEvent, UpmadeChatToolCallPart } from '../protocol';
import type { UpmadeChatModel, UpmadeChatModelOptions } from '../types';
import { isPlainObject, isSupportedImage, newCallId, parseToolInput, toInputObject } from './shared/input';
import { createProviderModel, type ProviderSpec, type ReadContext, type StepUsage } from './shared/model';
import { ProviderError } from './shared/post';
import { parseEvent, readServerSentEvents } from './shared/sse';

const DISPLAY_NAME = 'Claude';

const DEFAULT_BASE_URL = 'https://api.anthropic.com';

const API_VERSION = '2026-10-21';

/** Room for long tool inputs (whole UIs) and thinking. The answer streams, so a large limit doesn't time out. */
const DEFAULT_MAX_TOKENS = 32_000;

/** A content block of a Claude message, as far as this adapter writes it. */
export type AnthropicBlock =
  | { type: 'text'; text: string }
  | { type: 'thinking'; thinking: string; signature: string }
  | { type: 'redacted_thinking'; data: string }
  | { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> }
  | {
      type: 'image';
      source: { type: 'base64'; media_type: string; data: string } | { type: 'url'; url: string };
    }
  | { type: 'tool_result'; tool_use_id: string; content: string; is_error?: boolean };

export interface AnthropicMessage {
  role: 'user' | 'assistant';
  content: AnthropicBlock[];
}

/** A block as Claude streams it: its start, with the deltas added. */
interface StreamBlock {
  type: string;
  id?: string;
  name?: string;
  text?: string;
  thinking?: string;
  signature?: string;
  input?: unknown;
  [key: string]: unknown;
}

interface ClaudeUsage {
  input_tokens?: number;
  output_tokens?: number;
  cache_creation_input_tokens?: number;
  cache_read_input_tokens?: number;
}

const USAGE_KEYS = [
  'input_tokens',
  'output_tokens',
  'cache_creation_input_tokens',
  'cache_read_input_tokens',
] as const satisfies readonly (keyof ClaudeUsage)[];

interface ClaudeEvent {
  type?: string;
  index?: number;
  message?: { usage?: unknown };
  content_block?: unknown;
  delta?: {
    type?: string;
    text?: string;
    partial_json?: string;
    thinking?: string;
    signature?: string;
    stop_reason?: string | null;
    stop_details?: { explanation?: string | null } | null;
  };
  usage?: unknown;
  error?: { type?: string; message?: string };
}

const spec: ProviderSpec = {
  provider: 'anthropic',
  displayName: DISPLAY_NAME,
  envKeys: ['ANTHROPIC_API_KEY'],
  request({ model, request, apiKey, options }) {
    const base = (options.baseURL ?? DEFAULT_BASE_URL).replace(/\/+$/, '');
    const tools = request.tools ?? [];
    return {
      url: `${base}/v1/messages`,
      headers: { 'x-api-key': apiKey, 'anthropic-version': API_VERSION },
      body: {
        max_tokens: options.maxTokens ?? DEFAULT_MAX_TOKENS,
        // Every step of the tool loop sends the whole conversation again: the part that was sent before is cached.
        cache_control: { type: 'ephemeral' },
        ...options.params,
        model,
        stream: true,
        ...(request.instructions?.trim() ? { system: request.instructions } : {}),
        ...(tools.length
          ? {
              // Streams each tool input while Claude writes it, so the app can show the call early.
              tools: tools.map(tool => ({
                name: tool.name,
                description: tool.description,
                input_schema: tool.inputSchema,
                eager_input_streaming: true,
              })),
            }
          : {}),
        // Depends on the model: Claude's own blocks (thinking) only go back to the model that wrote them. Another
        // endpoint (a gateway) gets image URLs as text: it could download them from inside the server's network.
        messages: toAnthropicMessages(request.messages, model, options.baseURL !== undefined),
      },
    };
  },
  read: readClaude,
};

/**
 * Anthropic's Claude (Messages API), e.g. `anthropic('claude-opus-5-5')`. The key comes from `apiKey` or
 * `ANTHROPIC_API_KEY`. Thinking and effort are the model's defaults; set them with `params`, e.g.
 * `{ thinking: { type: 'adaptive' }, output_config: { effort: 'high' } }`.
 */
export function anthropic(model: string, options?: UpmadeChatModelOptions): UpmadeChatModel {
  return createProviderModel(spec, model, options);
}

async function* readClaude(response: Response, context: ReadContext): AsyncGenerator<UpmadeChatStreamEvent> {
  const { model } = context;
  // Claude's own blocks, thinking included, go back unchanged with the next request (to this model only). Only
  // complete blocks count.
  const blocks: StreamBlock[] = [];
  const closed = new Set<number>();
  const inputs = new Map<number, string>();
  // The thinking since the last call goes with the next call, so that an answer the user stopped (which has no
  // finish data) can still go back with the thinking Claude needs before its calls.
  let thinking: StreamBlock[] = [];
  // A call whose input is not valid JSON waits for the stop reason: a refusal can cut it off, and then it must not run.
  let held: UpmadeChatStreamEvent | undefined;
  let stopReason: string | undefined;
  let explanation: string | undefined;
  let ended = false;
  let yielded = false;
  let usage: ClaudeUsage | undefined;
  try {
    for await (const data of readServerSentEvents(response, DISPLAY_NAME)) {
      const event = parseEvent<ClaudeEvent | null>(data, DISPLAY_NAME);
      if (!event || typeof event !== 'object') {
        continue;
      }
      const index = typeof event.index === 'number' ? event.index : 0;
      if (event.type === 'message_start') {
        usage = addUsage(usage, event.message?.usage);
      } else if (event.type === 'content_block_start' && isPlainObject(event.content_block)) {
        if (held) {
          yielded = true;
          yield held;
          held = undefined;
        }
        const block = { ...event.content_block } as StreamBlock;
        blocks[index] = block;
        if (block.type === 'tool_use') {
          block.id = typeof block.id === 'string' && block.id ? block.id : newCallId('toolu_upmade_');
          block.name = typeof block.name === 'string' ? block.name : '';
          inputs.set(index, '');
          yielded = true;
          yield { type: 'tool-call-start', id: block.id, name: block.name };
        }
      } else if (event.type === 'content_block_delta' && event.delta && blocks[index] && !closed.has(index)) {
        const block = blocks[index];
        const delta = event.delta;
        if (delta.type === 'text_delta' && typeof delta.text === 'string' && delta.text) {
          block.text = `${block.text ?? ''}${delta.text}`;
          yielded = true;
          yield { type: 'text-delta', text: delta.text };
        } else if (delta.type === 'input_json_delta' && inputs.has(index) && typeof delta.partial_json === 'string') {
          if (delta.partial_json) {
            inputs.set(index, `${inputs.get(index)}${delta.partial_json}`);
            yielded = true;
            yield { type: 'tool-call-delta', id: String(block.id), inputDelta: delta.partial_json };
          }
        } else if (delta.type === 'thinking_delta') {
          block.thinking = `${block.thinking ?? ''}${delta.thinking ?? ''}`;
        } else if (delta.type === 'signature_delta') {
          block.signature = delta.signature;
        }
      } else if (event.type === 'content_block_stop' && blocks[index] && !closed.has(index)) {
        closed.add(index);
        const block = blocks[index];
        if (block.type === 'thinking' || block.type === 'redacted_thinking') {
          thinking.push(block);
        } else if (block.type === 'tool_use') {
          const json = inputs.get(index) ?? '';
          const input = json.trim() ? parseToolInput(json) : isPlainObject(block.input) ? block.input : {};
          // Claude needs an object back; input that was cut off is answered by the tool with an error anyway.
          block.input = toInputObject(input);
          const part: UpmadeChatToolCallPart = {
            type: 'tool-call',
            id: String(block.id),
            name: String(block.name),
            input,
            ...(thinking.length
              ? { providerData: { anthropic: { blocks: thinking.map(item => ({ ...item })), model } } }
              : {}),
          };
          thinking = [];
          if (typeof input === 'string') {
            held = { type: 'part', part };
          } else {
            yielded = true;
            yield { type: 'part', part };
          }
        }
      } else if (event.type === 'message_delta') {
        usage = addUsage(usage, event.usage);
        const delta = event.delta;
        if (typeof delta?.stop_reason === 'string' && delta.stop_reason) {
          stopReason = delta.stop_reason;
        }
        const details = delta?.stop_details?.explanation;
        if (typeof details === 'string' && details.trim()) {
          explanation = details.trim();
        }
        if (held && stopReason && stopReason !== 'refusal') {
          yielded = true;
          yield held;
          held = undefined;
        }
      } else if (event.type === 'message_stop') {
        ended = true;
      } else if (event.type === 'error') {
        throw streamError(event.error, model, yielded);
      }
    }

    if (stopReason === 'refusal') {
      // A held call goes with it: the refusal may have cut it off.
      throw new UpmadeChatError(
        explanation
          ? `The model declined to answer: ${explanation}`
          : 'The model declined to answer. Try asking for something else.',
        422,
      );
    }
    if (!ended || !stopReason) {
      throw new ProviderError(ANSWER_BROKE_OFF, 502, { detail: `${DISPLAY_NAME} (${model}): the answer ended early.` });
    }
    if (held) {
      yield held;
    }
    if (usage) {
      context.onUsage(toStepUsage(usage));
    }
    yield {
      type: 'finish',
      stopReason:
        stopReason === 'tool_use'
          ? 'tool-calls'
          : stopReason === 'max_tokens' || stopReason === 'model_context_window_exceeded'
            ? 'max-tokens'
            : 'end',
      providerData: { anthropic: { content: blocks.filter((block, index) => block && closed.has(index)), model } },
    };
  } finally {
    // Refused, broken-off and stopped answers are billed too: report what Claude counted. After a finished answer,
    // this second report is dropped.
    if (usage) {
      context.onUsage(toStepUsage(usage));
    }
  }
}

/**
 * An error Claude sends in the stream. Before anything was streamed, an overload or a rate limit lets the next
 * fallback model take over; later, the answer broke off.
 */
function streamError(error: ClaudeEvent['error'], model: string, yielded: boolean): ProviderError {
  const type = typeof error?.type === 'string' ? error.type : 'error';
  const message = typeof error?.message === 'string' && error.message ? error.message : 'The answer broke off.';
  const limited = type === 'rate_limit_error';
  if ((limited || type === 'overloaded_error') && !yielded) {
    return new ProviderError(MODEL_BUSY, limited ? 429 : 503, {
      busy: 'busy',
      detail: `${DISPLAY_NAME} (${model}) reported ${type}: ${message}`,
    });
  }
  return new ProviderError(ANSWER_BROKE_OFF, 502, { detail: `${DISPLAY_NAME}: ${message}` });
}

/** Claude's counts are cumulative: later ones (message_delta) replace earlier ones (message_start). */
function addUsage(usage: ClaudeUsage | undefined, next: unknown): ClaudeUsage | undefined {
  if (!isPlainObject(next)) {
    return usage;
  }
  let merged: ClaudeUsage | undefined;
  for (const key of USAGE_KEYS) {
    const value = next[key];
    if (typeof value === 'number' && Number.isFinite(value)) {
      merged ??= { ...usage };
      merged[key] = value;
    }
  }
  return merged ?? usage;
}

/** Claude counts cache writes and reads apart from the other input tokens; the step's input is all three. */
function toStepUsage(usage: ClaudeUsage): StepUsage {
  return {
    inputTokens:
      (usage.input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0),
    outputTokens: usage.output_tokens ?? 0,
    ...(usage.cache_read_input_tokens !== undefined ? { cachedInputTokens: usage.cache_read_input_tokens } : {}),
  };
}

/**
 * Anthropic has no tool role: tool results are sent as user content. The Messages API wants the roles to take turns,
 * so messages of the same role are joined, e.g. the tool results and the next prompt in one user turn. With
 * `imageUrlsAsText`, image URLs go as text, so that a gateway doesn't download them.
 */
export function toAnthropicMessages(
  messages: UpmadeChatMessage[],
  model: string,
  imageUrlsAsText = false,
): AnthropicMessage[] {
  const result: AnthropicMessage[] = [];
  for (const message of messages) {
    const role = message.role === 'assistant' ? 'assistant' : 'user';
    const content =
      (message.role === 'assistant' && reusableContent(message, model)) ||
      toAnthropicContent(message, model, imageUrlsAsText);
    if (!content.length) {
      continue;
    }
    const last = result[result.length - 1];
    if (last?.role === role) {
      last.content.push(...content);
    } else {
      result.push({ role, content: [...content] });
    }
  }
  return result;
}

/**
 * Claude's own blocks of an earlier answer, which go back unchanged, but only to the model that wrote them (thinking
 * signatures are per model). They come back from the client, so only known blocks and fields pass.
 */
function reusableContent(message: UpmadeChatMessage, model: string): AnthropicBlock[] | undefined {
  const data = message.providerData?.['anthropic'];
  if (!isPlainObject(data) || data['model'] !== model || !Array.isArray(data['content'])) {
    return undefined;
  }
  const content = data['content'].map(cleanBlock).filter((block): block is AnthropicBlock => block !== undefined);
  return content.length ? content : undefined;
}

/** A block with only the fields Claude wrote and this adapter knows; none when it isn't a valid block of such type. */
function cleanBlock(block: unknown): AnthropicBlock | undefined {
  if (!isPlainObject(block)) {
    return undefined;
  }
  switch (block['type']) {
    case 'text':
      // Claude rejects empty text blocks.
      return typeof block['text'] === 'string' && block['text'] ? { type: 'text', text: block['text'] } : undefined;
    case 'thinking':
      return typeof block['thinking'] === 'string' && typeof block['signature'] === 'string'
        ? { type: 'thinking', thinking: block['thinking'], signature: block['signature'] }
        : undefined;
    case 'redacted_thinking':
      return typeof block['data'] === 'string' ? { type: 'redacted_thinking', data: block['data'] } : undefined;
    case 'tool_use':
      return typeof block['id'] === 'string' && typeof block['name'] === 'string' && isPlainObject(block['input'])
        ? { type: 'tool_use', id: block['id'], name: block['name'], input: block['input'] }
        : undefined;
    default:
      return undefined;
  }
}

/** The blocks of a message that Claude didn't send in one piece, e.g. an answer the user stopped. */
function toAnthropicContent(message: UpmadeChatMessage, model: string, imageUrlsAsText: boolean): AnthropicBlock[] {
  const content: AnthropicBlock[] = [];
  // Claude expects a turn with thinking to start with it: the thinking of the first call that has some leads.
  let lead: AnthropicBlock[] | undefined;
  for (const part of message.parts) {
    if (part.type === 'tool-call') {
      const thinking = message.role === 'assistant' ? callThinking(part, model) : [];
      if (thinking.length && !lead) {
        lead = thinking;
      } else {
        content.push(...thinking);
      }
      content.push({ type: 'tool_use', id: part.id, name: part.name, input: toInputObject(part.input) });
    } else {
      content.push(...toAnthropicBlocks(part, imageUrlsAsText));
    }
  }
  return lead ? [...lead, ...content] : content;
}

/** The thinking Claude wrote before a call, for the model that wrote it. Only thinking blocks pass. */
function callThinking(part: UpmadeChatToolCallPart, model: string): AnthropicBlock[] {
  const data = part.providerData?.['anthropic'];
  if (!isPlainObject(data) || data['model'] !== model || !Array.isArray(data['blocks'])) {
    return [];
  }
  return data['blocks']
    .map(cleanBlock)
    .filter((block): block is AnthropicBlock => block?.type === 'thinking' || block?.type === 'redacted_thinking');
}

function toAnthropicBlocks(part: UpmadeChatPart, imageUrlsAsText: boolean): AnthropicBlock[] {
  switch (part.type) {
    case 'text':
      return typeof part.text === 'string' && part.text ? [{ type: 'text', text: part.text }] : [];
    case 'image':
      if (!isSupportedImage(part)) {
        return [];
      }
      if (!part.data && imageUrlsAsText) {
        return [{ type: 'text', text: `Image: ${part.url}` }];
      }
      return [
        {
          type: 'image',
          source: part.data
            ? { type: 'base64', media_type: part.mediaType.toLowerCase(), data: part.data }
            : { type: 'url', url: String(part.url) },
        },
      ];
    case 'tool-result':
      return [
        {
          type: 'tool_result',
          tool_use_id: part.toolCallId,
          content: part.output,
          ...(part.isError === true ? { is_error: true } : {}),
        },
      ];
    default:
      return [];
  }
}
