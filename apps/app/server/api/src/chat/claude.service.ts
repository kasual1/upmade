import Anthropic, {
  APIConnectionError,
  APIConnectionTimeoutError,
  APIError,
  APIUserAbortError,
} from '@anthropic-ai/sdk';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  ChatMessage,
  ChatPart,
  ChatRequest,
  ChatStopReason,
  ChatStreamEvent,
} from './chat-protocol';

type ContentBlockParam = Anthropic.Beta.Messages.BetaContentBlockParam;
type MessageParam = Anthropic.Beta.Messages.BetaMessageParam;
type StreamEvent = Anthropic.Beta.Messages.BetaRawMessageStreamEvent;
type CreateParams = Anthropic.Beta.Messages.MessageCreateParamsStreaming;
type Usage = Partial<
  Record<
    | 'input_tokens'
    | 'output_tokens'
    | 'cache_creation_input_tokens'
    | 'cache_read_input_tokens',
    number | null
  >
>;

/** An error of the Claude API, with the HTTP status the chat endpoint answers with. */
export class ClaudeError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'ClaudeError';
  }
}

const DEFAULT_MODEL = 'claude-opus-5-5';

const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'] as const;
type Effort = (typeof EFFORTS)[number];

/**
 * Claude Opus 5.5's own default, set explicitly: the default differs between models, and effort is what trades
 * thinking (and with it latency and cost) against quality.
 */
const DEFAULT_EFFORT: Effort = 'medium';

/** Room for thinking plus long tool inputs (whole UIs). The answer streams, so a large limit doesn't time out. */
const MAX_TOKENS = 64_000;

/**
 * How long to wait for Claude to start answering. The SDK retries once it runs out, as it does for rate limits and
 * 5xx errors; meanwhile the chat endpoint keeps the connection open (see `ChatController`).
 */
const REQUEST_TIMEOUT_MS = 60_000;

/** When Claude's safety classifiers decline a request, the API runs it again on a model picked for the reason. */
const FALLBACK_BETA = 'server-side-fallback-2026-07-01';
/** The models that take `fallbacks: "default"` (not Claude Haiku 5.5 or Claude Mythos 5, which have no fallback). */
const FALLBACK_MODELS = new Set([
  'claude-opus-5-5',
  'claude-opus-5',
  'claude-sonnet-5-5',
  'claude-fable-5-2',
  'claude-fable-5-1',
  'claude-fable-5',
  'claude-mythos-5-2',
  'claude-mythos-5-1',
]);

/** Sets what happens to thinking blocks that no longer match the conversation (`prefix_mismatch_behavior`). */
const THINKING_BINDING_BETA = 'thinking-binding-controls-2026-08-01';
/**
 * The models whose thinking blocks are bound to the conversation. Left unset, a block that no longer matches gets a
 * 400 error on some of them and silently reaches the model on others, so these requests ask for the error.
 */
const PRESERVED_THINKING_MODELS = new Set([
  'claude-opus-5-5',
  'claude-sonnet-5-5',
  'claude-haiku-5-5',
  'claude-fable-5-2',
  'claude-fable-5-1',
  'claude-mythos-5-2',
  'claude-mythos-5-1',
]);
/** The (only stable part of the) message of the 400 for such a block. The API documents matching on it. */
const BOUND_ELSEWHERE = 'The block is bound to a different conversation';

/** What the server adds to the instructions the app sends. */
const SERVER_INSTRUCTIONS = `You work on an infinite whiteboard through the tools you are given. When the user's message \
lists objects (chips), the request is about those objects. Use the object IDs returned by earlier tool calls to refer \
to what you created. Reply in one short sentence; the canvas shows the result.`;

/** How Claude's answer goes back with the next request, in the assistant message's `providerData`. */
interface AnthropicData {
  /** Claude's content blocks, thinking included, as they go back to the API. */
  content: ContentBlockParam[];
  /** The model that wrote the answer (a fallback model may have taken over). */
  model: string;
  /** The conversation's thinking blocks stopped matching it once: its later requests drop such blocks. */
  dropBlock?: true;
}

/**
 * Talks to the Claude API (Messages API, via the official SDK) for the chat endpoint: turns an Upmade chat request
 * into a Claude request and Claude's streamed answer into Upmade chat stream events. The API key stays on the server
 * (`ANTHROPIC_API_KEY`).
 */
@Injectable()
export class ClaudeService {
  private readonly logger = new Logger(ClaudeService.name);
  private readonly client: Anthropic | undefined;
  private readonly model: string;
  private readonly effort: Effort;

  constructor(config: ConfigService) {
    const apiKey = config.get<string>('ANTHROPIC_API_KEY')?.trim();
    this.model = config.get<string>('ANTHROPIC_MODEL')?.trim() || DEFAULT_MODEL;
    const effort = config.get<string>('ANTHROPIC_EFFORT')?.trim().toLowerCase();
    if (effort && !(EFFORTS as readonly string[]).includes(effort)) {
      this.logger.warn(
        `ANTHROPIC_EFFORT "${effort}" is not one of ${EFFORTS.join(', ')}; using ${DEFAULT_EFFORT}.`,
      );
    }
    this.effort =
      effort && (EFFORTS as readonly string[]).includes(effort)
        ? (effort as Effort)
        : DEFAULT_EFFORT;
    const workspaceId = config.get<string>('ANTHROPIC_WORKSPACE_ID')?.trim();
    this.client = apiKey
      ? new Anthropic({
          apiKey,
          timeout: REQUEST_TIMEOUT_MS,
          // A key of the whole organization (rather than of one workspace) names the workspace on each request.
          ...(workspaceId
            ? { defaultHeaders: { 'anthropic-workspace-id': workspaceId } }
            : {}),
        })
      : undefined;
  }

  get isConfigured(): boolean {
    return !!this.client;
  }

  /**
   * Runs one model step: the chat stream events of Claude's answer. Fails with a `ClaudeError` that carries the
   * message (and, while nothing has been sent yet, the HTTP status) to answer with.
   */
  async *stream(
    request: ChatRequest,
    signal: AbortSignal,
  ): AsyncGenerator<ChatStreamEvent> {
    const client = this.client;
    if (!client) {
      throw new ClaudeError('The chat is not set up on this server.', 503);
    }
    const messages = toClaudeMessages(request.messages);
    let dropBlock = request.messages.some(
      (message) => anthropicData(message)?.dropBlock === true,
    );
    let events: AsyncIterator<StreamEvent>;
    for (;;) {
      try {
        const stream = await client.beta.messages.create(
          this.params(request, messages, dropBlock),
          { signal },
        );
        events = stream[Symbol.asyncIterator]();
        break;
      } catch (error) {
        // The app changed its tools or instructions, so Claude's earlier thinking no longer matches the
        // conversation. Dropping that thinking (for the rest of the conversation) lets it go on.
        if (!dropBlock && !signal.aborted && isBoundElsewhere(error)) {
          this.logger.warn(
            `Thinking blocks no longer match the conversation; dropping them: ${(error as Error).message}`,
          );
          dropBlock = true;
          continue;
        }
        throw this.toClaudeError(error, false);
      }
    }
    yield* this.read(events, dropBlock, request.mode);
  }

  private params(
    request: ChatRequest,
    messages: MessageParam[],
    dropBlock: boolean,
  ): CreateParams {
    const fallbacks = FALLBACK_MODELS.has(this.model);
    const binding = dropBlock || PRESERVED_THINKING_MODELS.has(this.model);
    const betas = [
      ...(fallbacks ? [FALLBACK_BETA] : []),
      ...(binding ? [THINKING_BINDING_BETA] : []),
    ];
    const system = [request.instructions?.trim(), SERVER_INSTRUCTIONS]
      .filter(Boolean)
      .join('\n\n');
    return {
      model: this.model,
      max_tokens: MAX_TOKENS,
      stream: true,
      ...(betas.length ? { betas } : {}),
      ...(fallbacks ? { fallbacks: 'default' } : {}),
      thinking: {
        type: 'adaptive',
        ...(binding
          ? {
              block_binding: {
                prefix_mismatch_behavior: dropBlock ? 'drop_block' : 'error',
              },
            }
          : {}),
      },
      output_config: { effort: this.effort },
      // Every step of the tool loop sends the whole conversation again: the part that was sent before is cached.
      cache_control: { type: 'ephemeral' },
      system,
      ...(request.tools.length
        ? {
            tools: request.tools.map((tool) => ({
              name: tool.name,
              description: tool.description,
              input_schema:
                tool.inputSchema as Anthropic.Beta.Messages.BetaTool.InputSchema,
              // Streams each tool input while Claude writes it, so the app can show the call early.
              eager_input_streaming: true,
            })),
          }
        : {}),
      messages,
    };
  }

  /** Turns Claude's stream into chat stream events. */
  private async *read(
    events: AsyncIterator<StreamEvent>,
    dropBlock: boolean,
    mode: ChatRequest['mode'],
  ): AsyncGenerator<ChatStreamEvent> {
    // Claude's blocks by stream index, as it wrote them; they go back with the next request.
    const blocks: Record<string, unknown>[] = [];
    const closed = new Set<number>();
    const inputs = new Map<number, string>();
    // A call whose input is not valid JSON waits for the stop reason: a refusal can cut it off, and then it must
    // not run.
    let held: ChatStreamEvent | undefined;
    let model = this.model;
    let stopReason: string | undefined;
    let explanation: string | undefined;
    let usage: Usage = {};
    let ended = false;
    let yielded = false;
    let calls = 0;
    // The calls the client got: it runs each one as soon as it gets it.
    let given = 0;
    // The answer ended before Claude's did.
    let cut = false;
    try {
      for (
        let next = await events.next();
        !next.done;
        next = await events.next()
      ) {
        const event = next.value;
        switch (event.type) {
          case 'message_start':
            model = event.message.model || model;
            usage = { ...usage, ...event.message.usage };
            break;
          case 'content_block_start': {
            const block = { ...event.content_block } as Record<string, unknown>;
            blocks[event.index] = block;
            if (held) {
              // Another block follows, so no refusal cut the call off: it runs (and fails on its input).
              yielded = true;
              given++;
              yield held;
              held = undefined;
            }
            if (block.type === 'fallback') {
              // Claude declined part way, and another model takes over from what it wrote.
              const to = (block.to as { model?: unknown } | undefined)?.model;
              const trigger = describeTrigger(block.trigger);
              if (given) {
                // The model that takes over doesn't learn of calls that already ran on the canvas, so the answer ends
                // with them instead: the next step sends their results with them.
                this.logger.warn(
                  `${model} declined (${trigger}) after ${given} tool calls; the answer ends there`,
                );
                stopReason = 'tool_use';
                cut = true;
                break;
              }
              model = typeof to === 'string' && to ? to : model;
              this.logger.warn(
                `${this.model} declined (${trigger}); ${model} takes over`,
              );
              break;
            }
            if (block.type === 'tool_use') {
              inputs.set(event.index, '');
              yielded = true;
              yield {
                type: 'tool-call-start',
                id: String(block.id),
                name: String(block.name),
              };
            }
            break;
          }
          case 'content_block_delta': {
            const block = blocks[event.index];
            if (!block || closed.has(event.index)) {
              break;
            }
            const delta = event.delta;
            if (delta.type === 'text_delta') {
              block.text = `${typeof block.text === 'string' ? block.text : ''}${delta.text}`;
              if (delta.text) {
                yielded = true;
                yield { type: 'text-delta', text: delta.text };
              }
            } else if (delta.type === 'input_json_delta') {
              if (inputs.has(event.index) && delta.partial_json) {
                inputs.set(
                  event.index,
                  `${inputs.get(event.index)}${delta.partial_json}`,
                );
                yielded = true;
                yield {
                  type: 'tool-call-delta',
                  id: String(block.id),
                  inputDelta: delta.partial_json,
                };
              }
            } else if (delta.type === 'thinking_delta') {
              block.thinking = `${typeof block.thinking === 'string' ? block.thinking : ''}${delta.thinking}`;
            } else if (delta.type === 'signature_delta') {
              block.signature = delta.signature;
            }
            break;
          }
          case 'content_block_stop': {
            const block = blocks[event.index];
            if (!block || closed.has(event.index)) {
              break;
            }
            closed.add(event.index);
            if (block.type === 'tool_use') {
              const json = inputs.get(event.index) ?? '';
              const input = json.trim()
                ? parseToolInput(json)
                : isPlainObject(block.input)
                  ? block.input
                  : {};
              // Claude takes the input back as an object; a call that was cut off is answered with an error anyway.
              block.input = toInputObject(input);
              calls++;
              const part: ChatStreamEvent = {
                type: 'part',
                part: {
                  type: 'tool-call',
                  id: String(block.id),
                  name: String(block.name),
                  input,
                },
              };
              if (typeof input === 'string') {
                held = part;
              } else {
                yielded = true;
                given++;
                yield part;
              }
            }
            break;
          }
          case 'message_delta':
            usage = { ...usage, ...definedUsage(event.usage) };
            if (event.delta.stop_reason) {
              stopReason = event.delta.stop_reason;
            }
            if (event.delta.stop_details?.explanation?.trim()) {
              explanation = event.delta.stop_details.explanation.trim();
            }
            if (held && stopReason && stopReason !== 'refusal') {
              yielded = true;
              given++;
              yield held;
              held = undefined;
            }
            break;
          case 'message_stop':
            ended = true;
            break;
        }
        if (cut) {
          ended = true;
          break;
        }
      }
    } catch (error) {
      throw this.toClaudeError(error, yielded);
    } finally {
      // When this answer ends first (or its reader stops), the SDK aborts the request.
      await closeIterator(events);
    }

    this.logger.debug(
      `${model} (${mode} mode): ${stopReason ?? 'no stop reason'}, ${calls} tool calls, ` +
        `${usage.input_tokens ?? 0} + ${usage.cache_read_input_tokens ?? 0} cached + ` +
        `${usage.cache_creation_input_tokens ?? 0} cache-write input tokens, ${usage.output_tokens ?? 0} output tokens`,
    );

    if (stopReason === 'refusal') {
      // A call that was held goes with it: the refusal may have cut it off.
      throw new ClaudeError(
        explanation
          ? `Claude declined to answer: ${explanation}`
          : 'Claude declined to answer. Try asking for something else.',
        422,
      );
    }
    if (!ended || !stopReason) {
      throw new ClaudeError('Claude: The answer broke off. Try again.', 502);
    }
    if (held) {
      yield held;
    }
    const data: AnthropicData = {
      content: echoContent(blocks.filter((_, index) => closed.has(index))),
      model,
      ...(dropBlock ? { dropBlock: true } : {}),
    };
    yield {
      type: 'finish',
      stopReason: toStopReason(stopReason),
      providerData: { anthropic: data },
    };
  }

  /**
   * The error to answer with. While nothing has been streamed, a busy Claude answers 429 or 503; the status reaches
   * the client unless the answer has already started (see `ChatController`).
   */
  private toClaudeError(error: unknown, yielded: boolean): Error {
    if (error instanceof ClaudeError || error instanceof APIUserAbortError) {
      return error;
    }
    if (error instanceof APIConnectionTimeoutError) {
      return new ClaudeError('Claude did not answer in time. Try again.', 503);
    }
    if (error instanceof APIConnectionError) {
      this.logger.error('Could not reach Claude', error);
      return new ClaudeError('Could not reach Claude.', 502);
    }
    if (!(error instanceof APIError)) {
      return error instanceof Error ? error : new Error(String(error));
    }
    const message = apiErrorMessage(error);
    this.logger.warn(
      `Claude answered ${error.status ?? 'in the stream'} (${error.type ?? 'error'}): ${message}`,
    );
    const busy =
      error.status === 429 || error.type === 'rate_limit_error'
        ? 429
        : error.status === 503 ||
            error.status === 529 ||
            error.type === 'overloaded_error'
          ? 503
          : undefined;
    if (busy && !yielded) {
      return new ClaudeError(
        busy === 429
          ? 'Claude is getting too many requests right now. Try again in a minute.'
          : 'Claude is overloaded right now. Try again in a moment.',
        busy,
      );
    }
    if (error.status === 401 || error.status === 403) {
      this.logger.error(
        'Claude rejected the API key: check ANTHROPIC_API_KEY (and that its workspace can use the model).',
      );
      return new ClaudeError(
        'The chat is not set up correctly on this server.',
        502,
      );
    }
    if (error.status === undefined) {
      return new ClaudeError('Claude: The answer broke off. Try again.', 502);
    }
    // A bad request is the server's problem, not the client's: don't pass on 4xx.
    return new ClaudeError(`Claude: ${message}`, 502);
  }
}

/** Stops an iterator that may not have ended, ignoring its errors. */
async function closeIterator(iterator: AsyncIterator<unknown>): Promise<void> {
  try {
    await iterator.return?.();
  } catch {
    // It failed or ended anyway.
  }
}

/** Claude's own data of an assistant message (see `AnthropicData`), if it has any. */
function anthropicData(
  message: ChatMessage,
): Partial<AnthropicData> | undefined {
  const data = message.providerData?.['anthropic'];
  return isPlainObject(data) ? data : undefined;
}

/**
 * Anthropic has no tool role: tool results are sent as user content. The Messages API wants the roles to take turns,
 * so messages of the same role are joined, e.g. the tool results and the next prompt in one user turn. Each
 * assistant message goes back as Claude wrote it (its `providerData`), so its thinking stays valid; one that Claude
 * didn't finish, e.g. because the user stopped it, is built from its parts.
 */
export function toClaudeMessages(messages: ChatMessage[]): MessageParam[] {
  const result: { role: 'user' | 'assistant'; content: ContentBlockParam[] }[] =
    [];
  for (const message of messages) {
    const role = message.role === 'assistant' ? 'assistant' : 'user';
    const content =
      (role === 'assistant' && reusableContent(message)) ||
      message.parts.flatMap(toClaudeBlocks);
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
  return pairToolResults(result);
}

/**
 * Claude wants a result for each call of an assistant message, right at the start of the next message, and no
 * result without its call. A call without a result (an answer that ended early) gets an error result; a result
 * without its call (a call of a model that declined before another one took over) becomes text, so that Claude
 * still knows what happened on the canvas.
 */
function pairToolResults(
  messages: { role: 'user' | 'assistant'; content: ContentBlockParam[] }[],
): MessageParam[] {
  return messages.map((message, index) => {
    if (message.role !== 'user') {
      return message;
    }
    const previous = index > 0 ? messages[index - 1] : undefined;
    const calls = (previous?.content ?? []).filter(
      (block): block is Anthropic.Beta.Messages.BetaToolUseBlockParam =>
        block.type === 'tool_use',
    );
    const ids = new Set(calls.map((call) => call.id));
    const results: Anthropic.Beta.Messages.BetaToolResultBlockParam[] = [];
    const rest: ContentBlockParam[] = [];
    for (const block of message.content) {
      if (block.type !== 'tool_result') {
        rest.push(block);
      } else if (
        ids.has(block.tool_use_id) &&
        !results.some((result) => result.tool_use_id === block.tool_use_id)
      ) {
        results.push(block);
      } else {
        rest.push({
          type: 'text',
          text: `A tool call that is no longer part of the conversation (${block.tool_use_id}) had this result: ${
            typeof block.content === 'string' ? block.content : '(no text)'
          }`,
        });
      }
    }
    for (const call of calls) {
      if (!results.some((result) => result.tool_use_id === call.id)) {
        results.push({
          type: 'tool_result',
          tool_use_id: call.id,
          content: 'The call did not run.',
          is_error: true,
        });
      }
    }
    return { role: 'user', content: [...results, ...rest] };
  });
}

/**
 * Claude's own blocks of an earlier answer. They come back from the client, so only blocks and fields that Claude
 * writes pass.
 */
function reusableContent(
  message: ChatMessage,
): ContentBlockParam[] | undefined {
  const content = anthropicData(message)?.content;
  if (!Array.isArray(content)) {
    return undefined;
  }
  const blocks = echoContent(content);
  return blocks.length ? blocks : undefined;
}

/**
 * The blocks of an answer as they go back to Claude. After a fallback, the thinking and calls of the model that
 * declined (before the last fallback block) are left out; its text and the fallback blocks stay where they were.
 */
function echoContent(content: unknown[]): ContentBlockParam[] {
  const blocks = content.map(cleanBlock);
  const boundary = blocks.findLastIndex((block) => block?.type === 'fallback');
  return blocks.filter(
    (block, index): block is ContentBlockParam =>
      !!block &&
      (index >= boundary || block.type === 'text' || block.type === 'fallback'),
  );
}

/** A block with only the fields Claude wrote; none when it isn't a valid block of a type that goes back. */
function cleanBlock(block: unknown): ContentBlockParam | undefined {
  if (!isPlainObject(block)) {
    return undefined;
  }
  switch (block.type) {
    case 'text':
      // Claude rejects empty text blocks.
      return typeof block.text === 'string' && block.text
        ? { type: 'text', text: block.text }
        : undefined;
    case 'thinking':
      // The thinking text is empty unless the request asks to see it: the signature carries it.
      return typeof block.thinking === 'string' &&
        typeof block.signature === 'string'
        ? {
            type: 'thinking',
            thinking: block.thinking,
            signature: block.signature,
          }
        : undefined;
    case 'redacted_thinking':
      return typeof block.data === 'string'
        ? { type: 'redacted_thinking', data: block.data }
        : undefined;
    case 'tool_use':
      return typeof block.id === 'string' &&
        typeof block.name === 'string' &&
        isPlainObject(block.input)
        ? {
            type: 'tool_use',
            id: block.id,
            name: block.name,
            input: block.input,
          }
        : undefined;
    case 'fallback':
      return isModelInfo(block.from) && isModelInfo(block.to)
        ? {
            type: 'fallback',
            from: { model: block.from.model },
            to: { model: block.to.model },
            ...(block.trigger !== undefined ? { trigger: block.trigger } : {}),
          }
        : undefined;
    default:
      return undefined;
  }
}

function isModelInfo(value: unknown): value is { model: string } {
  return isPlainObject(value) && typeof value.model === 'string';
}

/** The blocks of a part, for a message that Claude didn't send in one piece or that the app wrote. */
function toClaudeBlocks(part: ChatPart): ContentBlockParam[] {
  switch (part?.type) {
    case 'text':
      return typeof part.text === 'string' && part.text
        ? [{ type: 'text', text: part.text }]
        : [];
    case 'image': {
      const mediaType = String(part.mediaType).toLowerCase();
      if (
        typeof part.data === 'string' &&
        part.data &&
        IMAGE_TYPES.has(mediaType)
      ) {
        return [
          {
            type: 'image',
            source: {
              type: 'base64',
              media_type:
                mediaType as Anthropic.Beta.Messages.BetaBase64ImageSource['media_type'],
              data: part.data,
            },
          },
        ];
      }
      // Claude would have to download the image, which fails for the app's own (or private) URLs.
      return typeof part.url === 'string' && part.url
        ? [{ type: 'text', text: `Image: ${part.url}` }]
        : [];
    }
    case 'tool-call':
      return [
        {
          type: 'tool_use',
          id: toolUseId(part.id),
          name: part.name,
          input: toInputObject(part.input),
        },
      ];
    case 'tool-result':
      return [
        {
          type: 'tool_result',
          tool_use_id: toolUseId(part.toolCallId),
          content: typeof part.output === 'string' ? part.output : '',
          ...(part.isError === true ? { is_error: true } : {}),
        },
      ];
    default:
      return [];
  }
}

const IMAGE_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
]);

/** Claude's call IDs are made of letters, digits, `_` and `-`; IDs of other models (or the app) are made to fit. */
function toolUseId(id: unknown): string {
  const text = typeof id === 'string' ? id : '';
  return text.replace(/[^a-zA-Z0-9_-]/g, '_') || 'call';
}

/** The input of a tool call: an object, or the raw text when it is not valid JSON, e.g. because it was cut off. */
function parseToolInput(json: string): unknown {
  try {
    return JSON.parse(json);
  } catch {
    return json;
  }
}

/** Claude takes the input of an earlier call as an object, also when it was cut off. */
function toInputObject(input: unknown): Record<string, unknown> {
  const value =
    typeof input === 'string'
      ? input.trim()
        ? parseToolInput(input)
        : {}
      : input;
  return isPlainObject(value) ? value : {};
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toStopReason(stopReason: string): ChatStopReason {
  switch (stopReason) {
    case 'tool_use':
      return 'tool-calls';
    case 'max_tokens':
    case 'model_context_window_exceeded':
      return 'max-tokens';
    case 'end_turn':
    case 'stop_sequence':
      return 'end';
    default:
      return 'other';
  }
}

/** Claude's counts are cumulative: later ones replace earlier ones, but `message_delta` leaves some out. */
function definedUsage(usage: Usage | null | undefined): Usage {
  return Object.fromEntries(
    Object.entries(usage ?? {}).filter(
      ([, value]) => typeof value === 'number',
    ),
  );
}

function describeTrigger(trigger: unknown): string {
  const category = isPlainObject(trigger) ? trigger.category : undefined;
  return typeof category === 'string' && category
    ? `${category} refusal`
    : 'refusal';
}

/** The API's own message of an error, without the status the SDK puts in front. */
function apiErrorMessage(error: unknown): string {
  if (!(error instanceof Error)) {
    return String(error);
  }
  const body =
    error instanceof APIError && isPlainObject(error.error)
      ? error.error.error
      : undefined;
  const message = isPlainObject(body) ? body.message : undefined;
  return typeof message === 'string' && message ? message : error.message;
}

/** Whether a request failed because a thinking block no longer matches what came before it. */
function isBoundElsewhere(error: unknown): boolean {
  return (
    error instanceof APIError &&
    error.status === 400 &&
    apiErrorMessage(error).includes(BOUND_ELSEWHERE)
  );
}
