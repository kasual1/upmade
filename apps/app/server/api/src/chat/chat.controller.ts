import {
  BadRequestException,
  Body,
  Controller,
  HttpException,
  HttpStatus,
  Logger,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { Request, Response } from 'express';
import { ChatRateLimiter, type ChatCaller } from './chat-rate-limiter';
import {
  validateChatRequest,
  type ChatRequest,
  type ChatStreamEvent,
} from './chat-protocol';
import { ClaudeError, ClaudeService } from './claude.service';

/** The answer's timing (tests shorten it). nginx gives up on a quiet upstream after 60 s by default. */
export const CHAT_TIMING = {
  /**
   * How long to wait for the answer's first event before sending the status and headers anyway. Errors before then
   * get their own HTTP status; later ones go into the stream.
   */
  commitAfterMs: 25_000,
  /** How long the answer may be quiet before the server sends a blank line, which the client skips. */
  heartbeatMs: 15_000,
};

interface JwtPayload {
  sub: string;
  email: string;
}

/**
 * The chat endpoint of the editor's chat box. The client's `UpmadeChatSession` posts one model step per request
 * (`createHttpTransport('/api/chat')`); the answer streams back as newline-delimited JSON chat stream events.
 * Open to guests too, so anyone can try the agents; `ChatRateLimiter` caps the steps per signed-in user and per guest
 * IP address, so the shared Claude API key can't be used up by one caller. `CHAT_GUESTS=false` keeps the chat to
 * signed-in users.
 */
@Controller('chat')
export class ChatController {
  private readonly logger = new Logger(ChatController.name);
  private readonly guests: boolean;

  constructor(
    private readonly claude: ClaudeService,
    private readonly rateLimiter: ChatRateLimiter,
    private readonly jwtService: JwtService,
    config: ConfigService,
  ) {
    this.guests = !/^(false|0|no|off)$/i.test(
      config.get<string>('CHAT_GUESTS')?.trim() ?? '',
    );
  }

  @Post()
  async chat(
    @Req() req: Request,
    @Res() res: Response,
    @Body() body: unknown,
  ): Promise<void> {
    const invalid = validateChatRequest(body);
    if (invalid) {
      throw new BadRequestException(invalid);
    }
    if (!this.claude.isConfigured) {
      throw new HttpException(
        'The chat is not set up on this server (ANTHROPIC_API_KEY is missing).',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
    const caller = this.callerOf(req);
    if (caller.kind === 'guest' && !this.guests) {
      throw new HttpException(
        'Sign in to use the chat.',
        HttpStatus.UNAUTHORIZED,
      );
    }
    const retryAfter = this.rateLimiter.take(caller);
    if (retryAfter !== undefined) {
      res.setHeader('Retry-After', String(retryAfter));
      const signInHint = caller.kind === 'guest' ? ' Sign in for more.' : '';
      throw new HttpException(
        `You have used up the chat for now. Try again in ${Math.ceil(retryAfter / 60)} min.${signInHint}`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    // The user stopped the answer or left: stop talking to the model.
    const abort = new AbortController();
    res.on('close', () => {
      if (!res.writableFinished) {
        abort.abort();
      }
    });

    const events = this.claude.stream(body as ChatRequest, abort.signal);
    let next = events.next();
    let first: IteratorResult<ChatStreamEvent> | 'quiet';
    try {
      // Wait a while for the model to start answering, so that errors before that get a proper status.
      first = await within(next, CHAT_TIMING.commitAfterMs);
    } catch (error) {
      if (abort.signal.aborted) {
        return;
      }
      if (!(error instanceof ClaudeError)) {
        this.logger.error('Chat failed', error as Error);
      }
      throw toHttpException(error);
    }

    res.status(200);
    res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    // Lets nginx pass the events on as they come instead of buffering the answer.
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    try {
      // Claude can think (or the API retry) for a while before anything comes: a blank line every so often keeps
      // proxies from closing the quiet connection.
      let result: IteratorResult<ChatStreamEvent>;
      if (first === 'quiet') {
        // Sends the status and headers now.
        res.write('\n');
        result = await withHeartbeat(next, CHAT_TIMING.heartbeatMs, () =>
          res.write('\n'),
        );
      } else {
        result = first;
      }
      while (!result.done) {
        res.write(`${JSON.stringify(result.value)}\n`);
        next = events.next();
        result = await withHeartbeat(next, CHAT_TIMING.heartbeatMs, () =>
          res.write('\n'),
        );
      }
    } catch (error) {
      if (!abort.signal.aborted) {
        // The answer has started: the error goes into the stream.
        const message =
          error instanceof ClaudeError
            ? error.message
            : 'The model failed to answer.';
        if (!(error instanceof ClaudeError)) {
          this.logger.error('Chat stream failed', error as Error);
        }
        res.write(`${JSON.stringify({ type: 'error', message })}\n`);
      }
    } finally {
      res.end();
    }
  }

  /** The signed-in user of the request's session cookie, else a guest identified by IP address. */
  private callerOf(req: Request): ChatCaller {
    const token = (req.cookies as Record<string, string> | undefined)?.[
      'token'
    ];
    if (token) {
      try {
        const payload = this.jwtService.verify<JwtPayload>(token);
        if (payload?.sub) {
          return { kind: 'user', id: payload.sub };
        }
      } catch {
        // An expired or invalid session: chat as a guest.
      }
    }
    // Behind nginx, req.ip is the client's address (see `trust proxy` in main.ts).
    return { kind: 'guest', ip: req.ip ?? req.socket.remoteAddress ?? '' };
  }
}

/** Waits for `promise` at most `ms`: its result, or `'quiet'` when the time runs out first. */
async function within<T>(
  promise: Promise<T>,
  ms: number,
): Promise<T | 'quiet'> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const quiet = new Promise<'quiet'>((resolve) => {
    timer = setTimeout(() => resolve('quiet'), ms);
  });
  try {
    return await Promise.race([promise, quiet]);
  } finally {
    clearTimeout(timer);
  }
}

/** Waits for `promise`, calling `beat` each time `ms` pass without it settling. */
async function withHeartbeat<T>(
  promise: Promise<T>,
  ms: number,
  beat: () => void,
): Promise<T> {
  for (;;) {
    const result = await within(promise, ms);
    if (result !== 'quiet') {
      return result;
    }
    beat();
  }
}

function toHttpException(error: unknown): HttpException {
  if (error instanceof ClaudeError) {
    return new HttpException(error.message, error.status);
  }
  return new HttpException(
    'The model failed to answer.',
    HttpStatus.BAD_GATEWAY,
  );
}
