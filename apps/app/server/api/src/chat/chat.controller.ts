import { Controller, Post, Req, Res } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Request, Response } from 'express';
import type { ChatCaller } from './chat-rate-limiter';
import { ChatService } from './chat.service';

interface JwtPayload {
  sub: string;
  email: string;
}

/**
 * The chat endpoint of the editor's chat box. The client's `UpmadeChatSession` posts one model step per request
 * (`createHttpTransport('/api/chat')`); the answer streams back as newline-delimited JSON chat stream events.
 * Open to guests too, so anyone can try the agents; `ChatRateLimiter` caps the steps per signed-in user and per guest
 * IP address, so the shared model key's quota can't be used up by one caller.
 */
@Controller('chat')
export class ChatController {
  constructor(
    private readonly chat: ChatService,
    private readonly jwtService: JwtService,
  ) {}

  @Post()
  async post(@Req() req: Request, @Res() res: Response): Promise<void> {
    if (!this.chat.isConfigured) {
      res.status(503).json({
        error: {
          message:
            'The chat is not set up on this server (GEMINI_API_KEY is missing).',
        },
      });
      return;
    }
    // @Res() leaves the response to the handler: it validates the request, applies the rate limit and streams the
    // answer, and stops the model when the client goes away.
    await this.chat.handler.node(req, res, { caller: this.callerOf(req) });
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
