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
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { JwtAuthGuard } from '../auth/jwt.guard';
import { ChatRateLimiter } from './chat-rate-limiter';
import { validateChatRequest, type ChatRequest } from './chat-protocol';
import { GeminiError, GeminiService } from './gemini.service';

interface JwtPayload {
  sub: string;
  email: string;
}

/**
 * The chat endpoint of the editor's chat box. The client's `UpmadeChatSession` posts one model step per request
 * (`createHttpTransport('/api/chat')`); the answer streams back as newline-delimited JSON chat stream events.
 * Signed-in users only, so the shared model key can't be used by anyone on the internet.
 */
@Controller('chat')
@UseGuards(JwtAuthGuard)
export class ChatController {
  private readonly logger = new Logger(ChatController.name);

  constructor(
    private readonly gemini: GeminiService,
    private readonly rateLimiter: ChatRateLimiter,
  ) {}

  @Post()
  async chat(
    @Req() req: Request & { user: JwtPayload },
    @Res() res: Response,
    @Body() body: unknown,
  ): Promise<void> {
    const invalid = validateChatRequest(body);
    if (invalid) {
      throw new BadRequestException(invalid);
    }
    if (!this.gemini.isConfigured) {
      throw new HttpException(
        'The chat is not set up on this server (GEMINI_API_KEY is missing).',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
    const retryAfter = this.rateLimiter.take(req.user.sub);
    if (retryAfter !== undefined) {
      res.setHeader('Retry-After', String(retryAfter));
      throw new HttpException(
        `You have used up the chat for now. Try again in ${Math.ceil(retryAfter / 60)} min.`,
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

    const events = this.gemini.stream(body as ChatRequest, abort.signal);
    let first: IteratorResult<unknown>;
    try {
      // Wait for the model to start answering, so that errors before that get a proper status.
      first = await events.next();
    } catch (error) {
      if (abort.signal.aborted) {
        return;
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
      if (!first.done) {
        res.write(`${JSON.stringify(first.value)}\n`);
      }
      for await (const event of events) {
        res.write(`${JSON.stringify(event)}\n`);
      }
    } catch (error) {
      if (!abort.signal.aborted) {
        // The answer has started: the error goes into the stream.
        const message =
          error instanceof GeminiError
            ? error.message
            : 'The model failed to answer.';
        if (!(error instanceof GeminiError)) {
          this.logger.error('Chat stream failed', error as Error);
        }
        res.write(`${JSON.stringify({ type: 'error', message })}\n`);
      }
    } finally {
      res.end();
    }
  }
}

function toHttpException(error: unknown): HttpException {
  if (error instanceof GeminiError) {
    return new HttpException(error.message, error.status);
  }
  return new HttpException(
    'The model failed to answer.',
    HttpStatus.BAD_GATEWAY,
  );
}
