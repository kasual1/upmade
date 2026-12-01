import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import type {
  ChatMessage,
  ChatPart,
  ChatRequest,
  ChatStopReason,
  ChatStreamEvent,
} from './chat-protocol';

interface GeminiPart {
  text?: string;
  thought?: boolean;
  thoughtSignature?: string;
  functionCall?: { id?: string; name: string; args?: Record<string, unknown> };
  [key: string]: unknown;
}

interface GeminiChunk {
  candidates?: {
    finishReason?: string;
    finishMessage?: string;
    content?: { parts?: GeminiPart[] };
  }[];
  promptFeedback?: { blockReason?: string };
  error?: { message?: string };
}

/** An error of the Gemini API, with the HTTP status the chat endpoint answers with. */
export class GeminiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'GeminiError';
  }
}

/** Gemini doesn't always name its calls, so the server does. The prefix tells these IDs apart from Gemini's own. */
const GEMINI_CALL_ID_PREFIX = 'upmade-call-';

/**
 * Gemini wants a thought signature on the first call of every model turn. A turn that Gemini didn't write in one
 * piece, e.g. one the user stopped, gets this placeholder, which skips the check.
 */
const GEMINI_SKIP_SIGNATURE = 'skip_thought_signature_validator';

/** Tries per model before moving on to the next fallback model. */
const ATTEMPTS = 2;

/** How long to wait for a model to start answering. */
const HEADERS_TIMEOUT_MS = 20_000;

const DEFAULT_MODEL = 'gemini-3-flash-preview';
// The free tier often answers 503 (overloaded) or 429 (rate limit): these are tried in turn.
const DEFAULT_FALLBACK_MODELS =
  'gemini-3.5-flash-lite,gemini-flash-lite-latest,gemini-3.1-flash-lite';

/** What the server adds to the instructions the app sends. */
const SERVER_SYSTEM = `You work on an infinite whiteboard through the tools you are given. When the user's message \
lists objects (chips), the request is about those objects. Use the object IDs returned by earlier tool calls to refer \
to what you created. Reply in one short sentence; the canvas shows the result.`;

/**
 * Talks to the Gemini API (generativelanguage.googleapis.com) for the chat endpoint: turns an Upmade chat request
 * into a Gemini request and Gemini's streamed answer into Upmade chat stream events. The API key stays on the
 * server (`GEMINI_API_KEY`).
 */
@Injectable()
export class GeminiService {
  private readonly logger = new Logger(GeminiService.name);
  private readonly apiKey: string;
  private readonly models: string[];

  constructor(config: ConfigService) {
    this.apiKey = config.get<string>('GEMINI_API_KEY') ?? '';
    const model = config.get<string>('GEMINI_MODEL') || DEFAULT_MODEL;
    const fallbacks = (
      config.get<string>('GEMINI_FALLBACK_MODELS') || DEFAULT_FALLBACK_MODELS
    )
      .split(',')
      .map((name) => name.trim())
      .filter(Boolean);
    this.models = [...new Set([model, ...fallbacks])];
  }

  get isConfigured(): boolean {
    return !!this.apiKey;
  }

  /** Streams one model step. Errors before the first event carry the HTTP status to answer with. */
  async *stream(
    request: ChatRequest,
    signal: AbortSignal,
  ): AsyncGenerator<ChatStreamEvent> {
    if (!this.apiKey) {
      throw new GeminiError('The chat is not set up on this server.', 503);
    }
    const system = [request.system, SERVER_SYSTEM].filter(Boolean).join('\n\n');
    // The body depends on the model: thought signatures only go back to the model that wrote them.
    const bodyFor = (model: string) => ({
      systemInstruction: { parts: [{ text: system }] },
      contents: toGeminiContents(request.messages, model),
      tools: [
        {
          functionDeclarations: request.tools.map((tool) => ({
            name: tool.name,
            description: tool.description,
            parametersJsonSchema: tool.inputSchema,
          })),
        },
      ],
    });

    // A busy model (503 "overloaded", a hang, or 429 on the free tier) is tried again once, then the next one.
    let response: Response | undefined;
    let usedModel = this.models[0];
    for (const [index, model] of this.models.entries()) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`;
      try {
        response = await this.post(url, bodyFor(model), signal);
        usedModel = model;
        break;
      } catch (error) {
        const status = (error as GeminiError).status;
        const busy = status === 503 || status === 429;
        if (!busy || index === this.models.length - 1) throw error;
        this.logger.warn(
          `${model} is busy (${(error as Error).message}); trying ${this.models[index + 1]}`,
        );
      }
    }

    // Gemini's own parts, thought signatures included, go back unchanged with the next request.
    const parts: GeminiPart[] = [];
    let calls = 0;
    let finishReason: string | undefined;
    let finishMessage: string | undefined;
    for await (const data of readServerSentEvents(response!)) {
      const chunk = parseEvent<GeminiChunk>(data);
      if (chunk.error) {
        throw new GeminiError(
          `Gemini: ${chunk.error.message ?? 'The answer broke off.'}`,
          502,
        );
      }
      if (chunk.promptFeedback?.blockReason) {
        throw new GeminiError(
          `Gemini blocked the prompt (${chunk.promptFeedback.blockReason}).`,
          422,
        );
      }
      const candidate = chunk.candidates?.[0];
      for (const part of candidate?.content?.parts ?? []) {
        parts.push(part);
        if (part.functionCall) {
          // Gemini writes each call in one piece, so it can run as soon as it arrives.
          const id =
            part.functionCall.id ?? `${GEMINI_CALL_ID_PREFIX}${randomUUID()}`;
          const providerData = part.thoughtSignature
            ? {
                gemini: {
                  thoughtSignature: part.thoughtSignature,
                  model: usedModel,
                },
              }
            : undefined;
          calls++;
          yield { type: 'tool-call-start', id, name: part.functionCall.name };
          yield {
            type: 'part',
            part: {
              type: 'tool-call',
              id,
              name: part.functionCall.name,
              input: part.functionCall.args ?? {},
              providerData,
            },
          };
        } else if (part.text && !part.thought) {
          yield { type: 'text-delta', text: part.text };
        }
      }
      finishReason = candidate?.finishReason ?? finishReason;
      finishMessage = candidate?.finishMessage ?? finishMessage;
    }

    this.logger.debug(
      `${usedModel} (${request.mode} mode): ${finishReason ?? 'no finish'}, ${calls} tool calls`,
    );

    if (!finishReason) {
      throw new GeminiError('Gemini: The answer broke off. Try again.', 502);
    }
    const cutOff =
      finishReason === 'MAX_TOKENS' || finishReason === 'CONTINUATION';
    if (!calls && finishReason !== 'STOP' && !cutOff) {
      throw new GeminiError(
        `Gemini stopped without an answer (${finishMessage || finishReason}).`,
        502,
      );
    }
    const stopReason: ChatStopReason = calls
      ? 'tool-calls'
      : cutOff
        ? 'max-tokens'
        : 'end';
    yield {
      type: 'finish',
      stopReason,
      providerData: { gemini: { parts, model: usedModel } },
    };
  }

  /** Posts JSON to Gemini. Rate limits, server and connection errors are tried again. */
  private async post(
    url: string,
    body: unknown,
    signal: AbortSignal,
  ): Promise<Response> {
    for (let attempt = 1; ; attempt++) {
      let response: Response;
      // Overloaded models sometimes hang instead of answering 503: give up on them after a while, so the next model
      // gets its turn. The timer only covers the wait for the answer to start, not its streaming.
      const timeout = new AbortController();
      const timer = setTimeout(() => timeout.abort(), HEADERS_TIMEOUT_MS);
      try {
        response = await fetch(url, {
          method: 'POST',
          signal: AbortSignal.any([signal, timeout.signal]),
          headers: {
            'content-type': 'application/json',
            'x-goog-api-key': this.apiKey,
          },
          body: JSON.stringify(body),
        });
      } catch (error) {
        if (signal.aborted) {
          throw error;
        }
        if (timeout.signal.aborted) {
          throw new GeminiError(
            `Gemini did not answer within ${HEADERS_TIMEOUT_MS / 1000}s.`,
            503,
          );
        }
        if (attempt < ATTEMPTS) {
          await wait(500 * 2 ** attempt, signal);
          continue;
        }
        this.logger.error('Could not reach Gemini', error as Error);
        throw new GeminiError('Could not reach Gemini.', 502);
      } finally {
        clearTimeout(timer);
      }
      if (response.ok) {
        return response;
      }
      if (
        (response.status === 429 || response.status >= 500) &&
        attempt < ATTEMPTS
      ) {
        await response.body?.cancel().catch(() => undefined);
        await wait(
          Number(response.headers.get('retry-after')) * 1000 || 1500,
          signal,
        );
        continue;
      }
      const json = (await response.json().catch(() => undefined)) as
        | { error?: { message?: string } }
        | { error?: { message?: string } }[]
        | undefined;
      // Gemini wraps its error in an array.
      const message =
        (Array.isArray(json) ? json[0] : json)?.error?.message ||
        response.statusText ||
        'The request failed.';
      this.logger.warn(`Gemini answered ${response.status}: ${message}`);
      // A bad key or a bad request is the server's problem, not the client's: don't pass on 400/401/403.
      const status =
        response.status === 429 || response.status === 503
          ? response.status
          : 502;
      throw new GeminiError(`Gemini: ${message}`, status);
    }
  }
}

/** Gemini calls the assistant "model" and takes tool results as user content. */
export function toGeminiContents(
  messages: ChatMessage[],
  model: string,
): { role: string; parts: unknown[] }[] {
  const contents: { role: string; parts: unknown[] }[] = [];
  for (const message of messages) {
    const gemini = message.providerData?.['gemini'] as
      | { parts?: unknown[]; model?: string }
      | undefined;
    // Gemini's own parts go back unchanged, but only to the model that wrote them (signatures are per model).
    const original = gemini?.model === model ? gemini.parts : undefined;
    const role = message.role === 'assistant' ? 'model' : 'user';
    const parts =
      message.role === 'assistant' && original?.length
        ? original
        : toGeminiParts(message, model);
    if (!parts.length) {
      continue;
    }
    // Gemini expects the roles to take turns, e.g. the tool results and the next prompt in one user turn.
    const last = contents[contents.length - 1];
    if (last?.role === role) {
      last.parts.push(...parts);
    } else {
      contents.push({ role, parts: [...parts] });
    }
  }
  return contents;
}

function toGeminiParts(message: ChatMessage, model: string): GeminiPart[] {
  const parts = message.parts.flatMap((part) => toGeminiPart(part, model));
  const firstCall = parts.find((part) => part.functionCall);
  if (
    message.role === 'assistant' &&
    firstCall &&
    !firstCall.thoughtSignature
  ) {
    firstCall.thoughtSignature = GEMINI_SKIP_SIGNATURE;
  }
  return parts;
}

function toGeminiPart(part: ChatPart, model: string): GeminiPart[] {
  switch (part?.type) {
    case 'text':
      return part.text ? [{ text: part.text }] : [];
    case 'image':
      return part.data
        ? [{ inlineData: { mimeType: part.mediaType, data: part.data } }]
        : part.url
          ? [{ text: `Image: ${part.url}` }]
          : [];
    case 'tool-call': {
      const gemini = part.providerData?.['gemini'] as
        | { thoughtSignature?: string; model?: string }
        | undefined;
      const signature =
        gemini?.model === model ? gemini.thoughtSignature : undefined;
      return [
        {
          functionCall: {
            ...geminiCallId(part.id),
            name: part.name,
            args: toInputObject(part.input),
          },
          ...(signature ? { thoughtSignature: signature } : {}),
        },
      ];
    }
    case 'tool-result': {
      const response = toResponseObject(part.output);
      return [
        {
          functionResponse: {
            ...geminiCallId(part.toolCallId),
            name: part.name,
            response: part.isError ? { error: response } : response,
          },
        },
      ];
    }
    default:
      return [];
  }
}

/** The ID of a call as Gemini knows it: none when the server made it up. */
function geminiCallId(id: string): { id?: string } {
  return typeof id !== 'string' || id.startsWith(GEMINI_CALL_ID_PREFIX)
    ? {}
    : { id };
}

/** Gemini takes a tool result as an object. */
function toResponseObject(output: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(output);
    return value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : { result: value };
  } catch {
    return { result: output };
  }
}

/** Gemini takes the input of an earlier call as an object, also when it was cut off. */
function toInputObject(input: unknown): Record<string, unknown> {
  let value = input;
  if (typeof input === 'string') {
    try {
      value = input.trim() ? JSON.parse(input) : {};
    } catch {
      value = {};
    }
  }
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(done, Math.min(ms, 10_000));
    signal.addEventListener('abort', abort, { once: true });
    function done() {
      signal.removeEventListener('abort', abort);
      resolve();
    }
    function abort() {
      clearTimeout(timer);
      reject(signal.reason as Error);
    }
  });
}

/** Yields the data of each event of a server-sent events stream. */
async function* readServerSentEvents(
  response: Response,
): AsyncGenerator<string> {
  if (!response.body) {
    throw new GeminiError('Gemini: The answer was empty.', 502);
  }
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      const text = `${buffer}${value ?? ''}`;
      const pendingCr = !done && text.endsWith('\r');
      buffer =
        (pendingCr ? text.slice(0, -1) : text).replace(/\r\n?/g, '\n') +
        (pendingCr ? '\r' : '');
      for (
        let end = buffer.indexOf('\n\n');
        end >= 0;
        end = buffer.indexOf('\n\n')
      ) {
        const event = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        const data = event
          .split('\n')
          .filter((line) => line.startsWith('data:'))
          .map((line) => line.slice(5).replace(/^ /, ''))
          .join('\n');
        if (data) {
          yield data;
        }
      }
      if (done) {
        if (buffer.trim().startsWith('data:')) {
          yield buffer.trim().slice(5).replace(/^ /, '');
        }
        return;
      }
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}

function parseEvent<T>(data: string): T {
  try {
    return JSON.parse(data) as T;
  } catch {
    throw new GeminiError('Gemini: The answer broke off. Try again.', 502);
  }
}
