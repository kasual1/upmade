import { ANSWER_BROKE_OFF, MODEL_BUSY } from '../errors';
import type { UpmadeChatMessage, UpmadeChatPart, UpmadeChatStreamEvent } from '../protocol';
import type { UpmadeChatModel, UpmadeChatModelOptions } from '../types';
import {
  cutOffOrEnd,
  isPlainObject,
  isSupportedImage,
  newCallId,
  toInputObject,
  toResponseObject,
} from './shared/input';
import { createProviderModel, type ProviderSpec, type ReadContext, type StepUsage } from './shared/model';
import { ProviderError } from './shared/post';
import { parseEvent, readServerSentEvents } from './shared/sse';

const DISPLAY_NAME = 'Gemini';

const DEFAULT_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';

/** Gemini doesn't always name its calls, so the server does. The prefix tells these IDs apart from Gemini's own. */
const CALL_ID_PREFIX = 'upmade-call-';

/**
 * Gemini wants a thought signature on the first call of every model turn. A turn that Gemini didn't write in one
 * piece, e.g. one the user stopped or another model wrote, gets this placeholder, which skips the check.
 */
const SKIP_SIGNATURE = 'skip_thought_signature_validator';

/** A part of a Gemini `Content`, as far as this adapter reads and writes it. */
export interface GeminiPart {
  text?: string;
  thought?: boolean;
  thoughtSignature?: string;
  functionCall?: { id?: string; name: string; args?: Record<string, unknown> };
  functionResponse?: { id?: string; name: string; response?: Record<string, unknown> };
  inlineData?: { mimeType: string; data: string };
}

export interface GeminiContent {
  role: 'user' | 'model';
  parts: GeminiPart[];
}

interface GeminiUsage {
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  thoughtsTokenCount?: number;
  toolUsePromptTokenCount?: number;
  cachedContentTokenCount?: number;
}

interface GeminiChunk {
  candidates?: { finishReason?: string; finishMessage?: string; content?: { parts?: GeminiPart[] } }[];
  promptFeedback?: { blockReason?: string };
  usageMetadata?: GeminiUsage;
  error?: { code?: number; status?: string; message?: string };
}

const spec: ProviderSpec = {
  provider: 'gemini',
  displayName: DISPLAY_NAME,
  envKeys: ['GEMINI_API_KEY', 'GOOGLE_API_KEY'],
  request({ model, request, apiKey, options }) {
    const base = (options.baseURL ?? DEFAULT_BASE_URL).replace(/\/+$/, '');
    const tools = request.tools ?? [];
    const defaults: Record<string, unknown> = {
      ...(request.instructions?.trim() ? { systemInstruction: { parts: [{ text: request.instructions }] } } : {}),
      // Depends on the model: thought signatures only go back to the model that wrote them.
      contents: toGeminiContents(request.messages, model),
      ...(tools.length
        ? {
            tools: [
              {
                functionDeclarations: tools.map(tool => ({
                  name: tool.name,
                  description: tool.description,
                  parametersJsonSchema: tool.inputSchema,
                })),
              },
            ],
          }
        : {}),
      ...(options.maxTokens !== undefined ? { generationConfig: { maxOutputTokens: options.maxTokens } } : {}),
    };
    const params = options.params ?? {};
    const body: Record<string, unknown> = { ...defaults, ...params };
    // One level deeper for generationConfig, so that e.g. `{ generationConfig: { temperature } }` keeps maxTokens.
    if (isPlainObject(defaults['generationConfig']) && isPlainObject(params['generationConfig'])) {
      body['generationConfig'] = { ...defaults['generationConfig'], ...params['generationConfig'] };
    }
    return {
      url: `${base}/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`,
      headers: { 'x-goog-api-key': apiKey },
      body,
    };
  },
  read: readGemini,
};

/**
 * Google's Gemini API (generativelanguage.googleapis.com), e.g. `gemini('gemini-3-flash-preview')`. The key comes
 * from `apiKey`, `GEMINI_API_KEY` or `GOOGLE_API_KEY`.
 */
export function gemini(model: string, options?: UpmadeChatModelOptions): UpmadeChatModel {
  return createProviderModel(spec, model, options);
}

async function* readGemini(response: Response, context: ReadContext): AsyncGenerator<UpmadeChatStreamEvent> {
  const { model } = context;
  // Gemini's own parts, thought signatures included, go back unchanged with the next request (to this model only).
  const parts: GeminiPart[] = [];
  let calls = 0;
  let yielded = false;
  let finishReason: string | undefined;
  let finishMessage: string | undefined;
  // Each chunk carries the usage so far: the last one counts.
  let usage: GeminiUsage | undefined;
  try {
    for await (const data of readServerSentEvents(response, DISPLAY_NAME)) {
      const chunk = parseEvent<GeminiChunk>(data, DISPLAY_NAME);
      // First: a chunk that blocks the prompt carries its usage too.
      if (chunk.usageMetadata) {
        usage = chunk.usageMetadata;
      }
      if (chunk.error) {
        throw streamError(chunk.error, model, yielded);
      }
      if (chunk.promptFeedback?.blockReason) {
        throw new ProviderError(`The model blocked the prompt (${chunk.promptFeedback.blockReason}).`, 422);
      }
      const candidate = chunk.candidates?.[0];
      for (const part of candidate?.content?.parts ?? []) {
        parts.push(part);
        if (part.functionCall) {
          // Gemini writes each call in one piece, so it can run as soon as it arrives. Its signature stays with it, so
          // that the call can go back with it even when the rest of the answer is lost (e.g. the user stopped it).
          const id =
            typeof part.functionCall.id === 'string' && part.functionCall.id
              ? part.functionCall.id
              : newCallId(CALL_ID_PREFIX);
          calls++;
          yielded = true;
          yield { type: 'tool-call-start', id, name: part.functionCall.name };
          yield {
            type: 'part',
            part: {
              type: 'tool-call',
              id,
              name: part.functionCall.name,
              input: part.functionCall.args ?? {},
              ...(part.thoughtSignature
                ? { providerData: { gemini: { thoughtSignature: part.thoughtSignature, model } } }
                : {}),
            },
          };
        } else if (part.text && !part.thought) {
          yielded = true;
          yield { type: 'text-delta', text: part.text };
        }
      }
      finishReason = candidate?.finishReason ?? finishReason;
      finishMessage = candidate?.finishMessage ?? finishMessage;
    }

    if (!finishReason) {
      throw new ProviderError(ANSWER_BROKE_OFF, 502, { detail: `${DISPLAY_NAME} (${model}): the answer ended early.` });
    }
    const cutOff = finishReason === 'MAX_TOKENS' || finishReason === 'CONTINUATION';
    if (!calls && finishReason !== 'STOP' && !cutOff) {
      throw new ProviderError(`The model stopped without an answer (${finishReason}).`, 502, {
        detail: `${DISPLAY_NAME} (${model}) stopped with ${finishReason}${finishMessage ? `: ${finishMessage}` : ''}`,
      });
    }
    if (usage) {
      context.onUsage(toStepUsage(usage));
    }
    yield {
      type: 'finish',
      stopReason: calls ? 'tool-calls' : cutOffOrEnd(cutOff),
      providerData: { gemini: { parts, model } },
    };
  } finally {
    // Blocked, refused and stopped answers are billed too: report the last usage. After a finished answer, this
    // second report is dropped.
    if (usage) {
      context.onUsage(toStepUsage(usage));
    }
  }
}

/** Gemini counts tool-use prompts and thoughts apart; the step's input and output include them. */
function toStepUsage(usage: GeminiUsage): StepUsage {
  return {
    inputTokens: (usage.promptTokenCount ?? 0) + (usage.toolUsePromptTokenCount ?? 0),
    outputTokens: (usage.candidatesTokenCount ?? 0) + (usage.thoughtsTokenCount ?? 0),
    ...(usage.cachedContentTokenCount !== undefined ? { cachedInputTokens: usage.cachedContentTokenCount } : {}),
  };
}

/**
 * An error Gemini sends in the stream. Before anything was streamed, an overload lets the next fallback model take
 * over; later, the answer broke off.
 */
function streamError(error: NonNullable<GeminiChunk['error']>, model: string, yielded: boolean): ProviderError {
  const message = error.message ?? 'The answer broke off.';
  const limited = error.code === 429 || error.status === 'RESOURCE_EXHAUSTED';
  const busy = limited || error.code === 503 || error.status === 'UNAVAILABLE';
  if (busy && !yielded) {
    return new ProviderError(MODEL_BUSY, limited ? 429 : 503, {
      busy: 'busy',
      providerStatus: typeof error.code === 'number' ? error.code : undefined,
      detail: `${DISPLAY_NAME} (${model}) reported ${error.status ?? error.code}: ${message}`,
    });
  }
  return new ProviderError(ANSWER_BROKE_OFF, 502, { detail: `${DISPLAY_NAME}: ${message}` });
}

/** Gemini calls the assistant "model" and takes tool results as user content. */
export function toGeminiContents(messages: UpmadeChatMessage[], model: string): GeminiContent[] {
  const contents: GeminiContent[] = [];
  for (const message of messages) {
    const role = message.role === 'assistant' ? 'model' : 'user';
    const parts = (message.role === 'assistant' && reusableParts(message, model)) || toGeminiParts(message, model);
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

/**
 * Gemini's own parts of an earlier answer, which go back unchanged, but only to the model that wrote them (signatures
 * are per model). They come back from the client, so only known fields pass: no files or URLs for Google to read.
 */
function reusableParts(message: UpmadeChatMessage, model: string): GeminiPart[] | undefined {
  const data = message.providerData?.['gemini'];
  if (!isPlainObject(data) || data['model'] !== model || !Array.isArray(data['parts'])) {
    return undefined;
  }
  const parts = data['parts'].map(cleanPart).filter((part): part is GeminiPart => part !== undefined);
  return parts.length ? parts : undefined;
}

/** A part with only the fields Gemini wrote and this adapter knows; none when nothing useful is left. */
function cleanPart(part: unknown): GeminiPart | undefined {
  if (!isPlainObject(part)) {
    return undefined;
  }
  const clean: GeminiPart = {};
  if (typeof part['text'] === 'string') {
    clean.text = part['text'];
  }
  if (typeof part['thought'] === 'boolean') {
    clean.thought = part['thought'];
  }
  if (typeof part['thoughtSignature'] === 'string') {
    clean.thoughtSignature = part['thoughtSignature'];
  }
  const call = part['functionCall'];
  if (isPlainObject(call) && typeof call['name'] === 'string') {
    clean.functionCall = {
      ...(typeof call['id'] === 'string' ? { id: call['id'] } : {}),
      name: call['name'],
      ...(isPlainObject(call['args']) ? { args: call['args'] } : {}),
    };
  }
  const result = part['functionResponse'];
  if (isPlainObject(result) && typeof result['name'] === 'string') {
    clean.functionResponse = {
      ...(typeof result['id'] === 'string' ? { id: result['id'] } : {}),
      name: result['name'],
      ...(isPlainObject(result['response']) ? { response: result['response'] } : {}),
    };
  }
  // A part needs content: a signature or a thought flag alone (e.g. left from a dropped file) is no part to Gemini.
  return clean.text !== undefined || clean.functionCall || clean.functionResponse ? clean : undefined;
}

/** The parts of a message that Gemini didn't send in one piece. */
function toGeminiParts(message: UpmadeChatMessage, model: string): GeminiPart[] {
  const parts = message.parts.flatMap(part => toGeminiPart(part, model));
  const firstCall = parts.find(part => part.functionCall);
  if (message.role === 'assistant' && firstCall && !firstCall.thoughtSignature) {
    firstCall.thoughtSignature = SKIP_SIGNATURE;
  }
  return parts;
}

function toGeminiPart(part: UpmadeChatPart, model: string): GeminiPart[] {
  switch (part.type) {
    case 'text':
      return part.text ? [{ text: part.text }] : [];
    case 'image':
      if (!isSupportedImage(part)) {
        return [];
      }
      // A URL goes as text: fileData would make Google fetch whatever the client names.
      return part.data
        ? [{ inlineData: { mimeType: part.mediaType.toLowerCase(), data: part.data } }]
        : [{ text: `Image: ${part.url}` }];
    case 'tool-call': {
      const gemini = part.providerData?.['gemini'];
      const signature =
        isPlainObject(gemini) && gemini['model'] === model && typeof gemini['thoughtSignature'] === 'string'
          ? gemini['thoughtSignature']
          : undefined;
      return [
        {
          functionCall: { ...geminiCallId(part.id), name: part.name, args: toInputObject(part.input) },
          ...(signature ? { thoughtSignature: signature } : {}),
        },
      ];
    }
    case 'tool-result': {
      // Gemini takes the details of a failed call under "error".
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
  return typeof id !== 'string' || !id || id.startsWith(CALL_ID_PREFIX) ? {} : { id };
}
