import { ANSWER_BROKE_OFF, MODEL_BUSY, UpmadeChatError } from '../errors';
import type { UpmadeChatMessage, UpmadeChatStreamEvent } from '../protocol';
import type { UpmadeChatModel, UpmadeChatModelOptions } from '../types';
import { cutOffOrEnd, isSupportedImage, newCallId, parseToolInput, toInputObject } from './shared/input';
import { createProviderModel, type ProviderSpec, type ReadContext, type StepUsage } from './shared/model';
import { ProviderError } from './shared/post';
import { parseEvent, readServerSentEvents } from './shared/sse';

const DISPLAY_NAME = 'OpenAI';

const DEFAULT_BASE_URL = 'https://api.openai.com/v1';

/** A part of a user message's content. */
export type OpenAiContentPart = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } };

export interface OpenAiToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}

/** A message of a Chat Completions request, as far as this adapter writes it. */
export type OpenAiMessage =
  | { role: 'developer' | 'system'; content: string }
  | { role: 'user'; content: string | OpenAiContentPart[] }
  | { role: 'assistant'; content: string | null; tool_calls?: OpenAiToolCall[] }
  | { role: 'tool'; tool_call_id: string; content: string };

interface OpenAiChunk {
  choices?: {
    finish_reason?: string | null;
    delta?: {
      content?: string | null;
      refusal?: string | null;
      tool_calls?: { index?: number; id?: string; function?: { name?: string; arguments?: string } }[];
    };
  }[];
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    prompt_tokens_details?: { cached_tokens?: number } | null;
  } | null;
  error?: { message?: string; type?: string | null; code?: string | number | null };
}

interface OpenAiCall {
  id: string;
  name: string;
  json: string;
  done: boolean;
}

const spec: ProviderSpec = {
  provider: 'openai',
  displayName: DISPLAY_NAME,
  envKeys: ['OPENAI_API_KEY'],
  request({ model, request, apiKey, options }) {
    const base = (options.baseURL ?? DEFAULT_BASE_URL).replace(/\/+$/, '');
    const tools = request.tools ?? [];
    const system: OpenAiMessage[] = request.instructions?.trim()
      ? // Reasoning models take their instructions as developer messages. OpenAI-compatible servers often don't
        // know that role, so another baseURL gets the classic system message.
        [{ role: options.baseURL === undefined ? 'developer' : 'system', content: request.instructions }]
      : [];
    return {
      url: `${base}/chat/completions`,
      headers: { authorization: `Bearer ${apiKey}` },
      body: {
        ...(options.maxTokens ? { max_completion_tokens: options.maxTokens } : {}),
        ...options.params,
        model,
        stream: true,
        // The usage comes in a last chunk of its own, and only when asked for.
        stream_options: { include_usage: true },
        // Another endpoint, e.g. a self-hosted server, gets image URLs as text: it would download them from inside
        // the server's network.
        messages: [...system, ...toOpenAiMessages(request.messages, options.baseURL !== undefined)],
        ...(tools.length
          ? {
              tools: tools.map(tool => ({
                type: 'function',
                function: { name: tool.name, description: tool.description, parameters: tool.inputSchema },
              })),
            }
          : {}),
      },
    };
  },
  read: readOpenAi,
};

/**
 * OpenAI's Chat Completions API (api.openai.com), e.g. `openai('gpt-5.5')`, or with `baseURL` any server that speaks
 * it. The key comes from `apiKey` or `OPENAI_API_KEY`.
 */
export function openai(model: string, options?: UpmadeChatModelOptions): UpmadeChatModel {
  return createProviderModel(spec, model, options);
}

async function* readOpenAi(response: Response, context: ReadContext): AsyncGenerator<UpmadeChatStreamEvent> {
  const { model } = context;
  // The calls being written, by their index in the answer. A call is complete once the next one starts.
  const calls = new Map<number, OpenAiCall>();
  let refusal = '';
  let finishReason: string | undefined;
  let usage: OpenAiChunk['usage'];
  let yielded = false;
  try {
    for await (const data of readServerSentEvents(response, DISPLAY_NAME)) {
      if (data === '[DONE]') {
        break;
      }
      const chunk = parseEvent<OpenAiChunk>(data, DISPLAY_NAME);
      if (chunk.error) {
        throw streamError(chunk.error, model, yielded);
      }
      // Before the choices: the usage chunk has none.
      if (chunk.usage) {
        usage = chunk.usage;
      }
      const choice = chunk.choices?.[0];
      if (!choice) {
        continue;
      }
      const delta = choice.delta ?? {};
      if (delta.content) {
        yielded = true;
        yield { type: 'text-delta', text: delta.content };
      }
      refusal += delta.refusal ?? '';
      for (const toolCall of delta.tool_calls ?? []) {
        const index = indexOf(toolCall, calls);
        let call = calls.get(index);
        if (!call) {
          yield* finishCalls(calls);
          call = {
            id: toolCall.id || newCallId('call-'),
            name: toolCall.function?.name ?? '',
            json: '',
            done: false,
          };
          calls.set(index, call);
          yielded = true;
          yield { type: 'tool-call-start', id: call.id, name: call.name };
        } else if (!call.name && toolCall.function?.name) {
          call.name = toolCall.function.name;
        }
        const json = toolCall.function?.arguments;
        if (json) {
          call.json += json;
          yielded = true;
          yield { type: 'tool-call-delta', id: call.id, inputDelta: json };
        }
      }
      finishReason = choice.finish_reason ?? finishReason;
    }
    yield* finishCalls(calls);

    if (refusal) {
      throw new UpmadeChatError(`The model declined to answer: ${refusal}`, 422);
    }
    if (finishReason === 'content_filter') {
      throw new UpmadeChatError(
        "The answer was stopped by the provider's content filter. Try asking for something else.",
        422,
      );
    }
    if (!finishReason) {
      throw new ProviderError(ANSWER_BROKE_OFF, 502, { detail: `${DISPLAY_NAME} (${model}): the answer ended early.` });
    }
    if (usage) {
      context.onUsage(toStepUsage(usage));
    }
    yield { type: 'finish', stopReason: calls.size ? 'tool-calls' : cutOffOrEnd(finishReason === 'length') };
  } finally {
    // Refused, filtered and stopped answers are billed too: report the usage that came (some servers send it with
    // every chunk). After a finished answer, this second report is dropped.
    if (usage) {
      context.onUsage(toStepUsage(usage));
    }
  }
}

/** OpenAI's counts as the model loop takes them; `prompt_tokens` includes the cached ones. */
function toStepUsage(usage: NonNullable<OpenAiChunk['usage']>): StepUsage {
  const cached = usage.prompt_tokens_details?.cached_tokens;
  return {
    inputTokens: usage.prompt_tokens ?? 0,
    outputTokens: usage.completion_tokens ?? 0,
    ...(typeof cached === 'number' ? { cachedInputTokens: cached } : {}),
  };
}

/**
 * The index of a call delta. Some OpenAI-compatible servers leave it out and send each call in one piece: then a new
 * ID starts the next call, and a delta without one continues the last.
 */
function indexOf(toolCall: { index?: number; id?: string }, calls: Map<number, OpenAiCall>): number {
  if (typeof toolCall.index === 'number') {
    return toolCall.index;
  }
  const last = [...calls.entries()].pop();
  return !last || (toolCall.id && toolCall.id !== last[1].id) ? calls.size : last[0];
}

/** Completes the calls written so far, with their input parsed, or as raw text when it is not valid JSON. */
function* finishCalls(calls: Map<number, OpenAiCall>): Generator<UpmadeChatStreamEvent> {
  for (const call of calls.values()) {
    if (!call.done) {
      call.done = true;
      yield {
        type: 'part',
        part: { type: 'tool-call', id: call.id, name: call.name, input: parseToolInput(call.json) },
      };
    }
  }
}

/**
 * An error OpenAI sends in the stream. Before anything was streamed, a rate limit or an overload lets the next
 * fallback model take over; later, the answer broke off.
 */
function streamError(error: NonNullable<OpenAiChunk['error']>, model: string, yielded: boolean): ProviderError {
  const message = typeof error.message === 'string' && error.message ? error.message : 'The answer broke off.';
  const kind = [error.code, error.type]
    .filter(value => value !== undefined && value !== null && value !== '')
    .join(' ');
  const limited = error.code === 429 || /rate_limit/i.test(kind);
  const busy = limited || error.code === 503 || error.code === 529 || /overloaded|server_error/i.test(kind);
  if (busy && !yielded) {
    return new ProviderError(MODEL_BUSY, limited ? 429 : 503, {
      busy: 'busy',
      providerStatus: typeof error.code === 'number' ? error.code : undefined,
      detail: `${DISPLAY_NAME} (${model}) reported ${kind}: ${message}`,
    });
  }
  return new ProviderError(ANSWER_BROKE_OFF, 502, { detail: `${DISPLAY_NAME}: ${message}` });
}

/**
 * OpenAI has a message per tool result, and takes the input of a tool call as JSON text. With `imageUrlsAsText`,
 * image URLs go as text, so that the server doesn't download them.
 */
export function toOpenAiMessages(messages: UpmadeChatMessage[], imageUrlsAsText = false): OpenAiMessage[] {
  return messages.flatMap((message): OpenAiMessage[] => {
    if (message.role === 'tool') {
      return message.parts.flatMap((part): OpenAiMessage[] =>
        part.type === 'tool-result' ? [{ role: 'tool', tool_call_id: part.toolCallId, content: part.output }] : [],
      );
    }
    const text = message.parts.flatMap(part => (part.type === 'text' && part.text ? [part.text] : [])).join('\n');
    if (message.role === 'assistant') {
      const toolCalls = message.parts.flatMap((part): OpenAiToolCall[] =>
        part.type === 'tool-call'
          ? [
              {
                id: part.id,
                type: 'function',
                function: { name: part.name, arguments: JSON.stringify(toInputObject(part.input)) },
              },
            ]
          : [],
      );
      return text || toolCalls.length
        ? [{ role: 'assistant', content: text || null, ...(toolCalls.length ? { tool_calls: toolCalls } : {}) }]
        : [];
    }
    // Only common image types, as data or an http(s) URL: other media and URLs are dropped.
    const images = message.parts.flatMap((part): OpenAiContentPart[] => {
      if (part.type !== 'image' || !isSupportedImage(part)) {
        return [];
      }
      if (!part.data && imageUrlsAsText) {
        return [{ type: 'text', text: `Image: ${part.url}` }];
      }
      const url = part.data ? `data:${part.mediaType.toLowerCase()};base64,${part.data}` : String(part.url);
      return [{ type: 'image_url', image_url: { url } }];
    });
    if (!images.length) {
      return text ? [{ role: 'user', content: text }] : [];
    }
    return [{ role: 'user', content: [...(text ? [{ type: 'text' as const, text }] : []), ...images] }];
  });
}
