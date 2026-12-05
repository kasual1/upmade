import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  createChatHandler,
  gemini,
  isUpmadeChatError,
  UpmadeChatError,
  type UpmadeChatHandler,
  type UpmadeChatRetry,
} from '@upmade/server';
import { ChatRateLimiter, type ChatCaller } from './chat-rate-limiter';

const DEFAULT_MODEL = 'gemini-3-flash-preview';
// The free tier often answers 503 (overloaded) or 429 (rate limit): these are tried in turn.
const DEFAULT_FALLBACK_MODELS =
  'gemini-3.5-flash-lite,gemini-flash-lite-latest,gemini-3.1-flash-lite';

/** What the server adds to the instructions the app sends. */
const SERVER_SYSTEM = `You work on an infinite whiteboard through the tools you are given. When the user's message \
lists objects (chips), the request is about those objects. Use the object IDs returned by earlier tool calls to refer \
to what you created. Reply in one short sentence; the canvas shows the result.`;

/** What the controller knows about the caller of a chat request. */
export interface ChatContext {
  caller: ChatCaller;
}

/**
 * The chat endpoint's handler: `@upmade/server` turns each Upmade chat request into a Gemini request and streams
 * the answer back. The key stays on the server (`GEMINI_API_KEY`); `GEMINI_MODEL` and `GEMINI_FALLBACK_MODELS`
 * choose the models. Every valid request takes a step from the caller's `ChatRateLimiter` budget.
 */
@Injectable()
export class ChatService {
  private readonly logger = new Logger(ChatService.name);
  readonly isConfigured: boolean;
  readonly handler: UpmadeChatHandler<ChatContext>;

  constructor(config: ConfigService, rateLimiter: ChatRateLimiter) {
    const apiKey = config.get<string>('GEMINI_API_KEY') ?? '';
    this.isConfigured = !!apiKey;
    const model = config.get<string>('GEMINI_MODEL') || DEFAULT_MODEL;
    const fallbackModels = (
      config.get<string>('GEMINI_FALLBACK_MODELS') || DEFAULT_FALLBACK_MODELS
    )
      .split(',')
      .map((name) => name.trim())
      .filter(Boolean);

    this.handler = createChatHandler<ChatContext>({
      model: gemini(model, { apiKey, fallbackModels }),
      system: SERVER_SYSTEM,
      // nginx gives the API 60 s for the first byte; trying busy fallback models can take a while.
      stream: { commitAfterMs: 45_000 },
      // After validation, so that invalid requests don't use up a step.
      onRequest: (_request, { caller }) => {
        const retryAfter = rateLimiter.take(caller);
        if (retryAfter !== undefined) {
          const signInHint =
            caller.kind === 'guest' ? ' Sign in for more.' : '';
          throw new UpmadeChatError(
            `You have used up the chat for now. Try again in ${Math.ceil(retryAfter / 60)} min.${signInHint}`,
            429,
            { retryAfter },
          );
        }
      },
      onRetry: (retry) => this.logger.warn(describeRetry(retry)),
      onError: (error) => {
        if (isUpmadeChatError(error)) {
          // The user saw a generic message; the provider's own one is in `detail`.
          this.logger.warn(
            `Chat failed with ${error.status}: ${error.detail ?? error.message}`,
          );
        } else {
          this.logger.error('Chat failed', (error as Error)?.stack ?? error);
        }
      },
    });
  }
}

function describeRetry(retry: UpmadeChatRetry): string {
  const why = `${retry.model} is ${retry.reason === 'busy' ? 'busy' : `failing (${retry.reason})`}`;
  const status = retry.status
    ? ` (${retry.status}${retry.message ? `: ${retry.message}` : ''})`
    : '';
  const next = retry.nextModel
    ? `trying ${retry.nextModel}`
    : `trying again in ${retry.retryInMs} ms`;
  return `${why}${status}; ${next}`;
}
