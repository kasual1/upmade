import { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types';
import { CHAT_TIMING, ChatController } from './chat.controller';
import { ChatRateLimiter } from './chat-rate-limiter';
import type { ChatMessage, ChatStreamEvent } from './chat-protocol';
import { ClaudeService, toClaudeMessages } from './claude.service';

const chatRequest = {
  version: 1,
  instructions: 'Draw things.',
  mode: 'user',
  messages: [{ role: 'user', parts: [{ type: 'text', text: 'Draw a box' }] }],
  tools: [
    {
      name: 'create_shape',
      description: 'Creates a shape',
      inputSchema: { type: 'object', properties: {} },
    },
  ],
};

type ClaudeEvent = { type: string; [key: string]: unknown };

/** A streamed Claude answer (server-sent events). */
function sse(...events: ClaudeEvent[]): Response {
  const body = events
    .map((event) => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`)
    .join('');
  return new Response(body, {
    status: 200,
    headers: { 'content-type': 'text/event-stream' },
  });
}

function messageStart(model = 'claude-opus-5-5'): ClaudeEvent {
  return {
    type: 'message_start',
    message: {
      id: 'msg_1',
      type: 'message',
      role: 'assistant',
      model,
      content: [],
      stop_reason: null,
      usage: { input_tokens: 10, output_tokens: 1 },
    },
  };
}

function messageEnd(stopReason: string, explanation?: string): ClaudeEvent[] {
  return [
    {
      type: 'message_delta',
      delta: {
        stop_reason: stopReason,
        stop_details: explanation
          ? { type: 'refusal', category: 'cyber', explanation }
          : null,
      },
      usage: { output_tokens: 20 },
    },
    { type: 'message_stop' },
  ];
}

function textBlock(index: number, text: string): ClaudeEvent[] {
  return [
    {
      type: 'content_block_start',
      index,
      content_block: { type: 'text', text: '', citations: null },
    },
    {
      type: 'content_block_delta',
      index,
      delta: { type: 'text_delta', text },
    },
    { type: 'content_block_stop', index },
  ];
}

function thinkingBlock(index: number, signature: string): ClaudeEvent[] {
  return [
    {
      type: 'content_block_start',
      index,
      content_block: { type: 'thinking', thinking: '', signature: '' },
    },
    {
      type: 'content_block_delta',
      index,
      delta: { type: 'thinking_delta', thinking: '' },
    },
    {
      type: 'content_block_delta',
      index,
      delta: { type: 'signature_delta', signature },
    },
    { type: 'content_block_stop', index },
  ];
}

function toolUseBlock(
  index: number,
  id: string,
  ...jsonChunks: string[]
): ClaudeEvent[] {
  return [
    {
      type: 'content_block_start',
      index,
      content_block: { type: 'tool_use', id, name: 'create_shape', input: {} },
    },
    ...jsonChunks.map((partial_json) => ({
      type: 'content_block_delta',
      index,
      delta: { type: 'input_json_delta', partial_json },
    })),
    { type: 'content_block_stop', index },
  ];
}

function fallbackBlock(index: number): ClaudeEvent[] {
  return [
    {
      type: 'content_block_start',
      index,
      content_block: {
        type: 'fallback',
        from: { model: 'claude-opus-5-5' },
        to: { model: 'claude-opus-4-8' },
        trigger: { type: 'refusal', category: 'cyber' },
      },
    },
    { type: 'content_block_stop', index },
  ];
}

const ok = () =>
  sse(messageStart(), ...textBlock(0, 'Hi'), ...messageEnd('end_turn'));

function apiError(status: number, type: string, message: string): Response {
  return new Response(
    JSON.stringify({ type: 'error', error: { type, message } }),
    {
      status,
      headers: { 'content-type': 'application/json', 'retry-after-ms': '1' },
    },
  );
}

function parseEvents(text: string): ChatStreamEvent[] {
  return text
    .split('\n')
    .filter((line) => line.trim())
    .map((line) => JSON.parse(line) as ChatStreamEvent);
}

interface SentRequest {
  model: string;
  max_tokens: number;
  stream: boolean;
  fallbacks?: unknown;
  thinking: { type: string; block_binding?: unknown };
  output_config: { effort: string };
  cache_control: unknown;
  system: string;
  tools: { name: string; eager_input_streaming?: boolean }[];
  messages: { role: string; content: Record<string, unknown>[] }[];
}

describe('ChatController', () => {
  let app: INestApplication<App>;
  let token: string;
  let fetchMock: jest.SpiedFunction<typeof fetch>;

  /** The body and headers of the request with the given index that went to Claude. */
  function sent(index = 0): { body: SentRequest; headers: Headers } {
    const [, init] = fetchMock.mock.calls[index];
    return {
      body: JSON.parse(init?.body as string) as SentRequest,
      headers: new Headers(init?.headers),
    };
  }

  async function createApp(env: Record<string, string | undefined> = {}) {
    process.env.ANTHROPIC_API_KEY = 'test-key';
    delete process.env.ANTHROPIC_MODEL;
    delete process.env.ANTHROPIC_EFFORT;
    delete process.env.ANTHROPIC_WORKSPACE_ID;
    delete process.env.CHAT_GUESTS;
    process.env.CHAT_STEPS_PER_HOUR = '2';
    process.env.CHAT_GUEST_STEPS_PER_HOUR = '1';
    for (const [key, value] of Object.entries(env)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
    // The SDK takes the global fetch when the client is created: spy on it first.
    fetchMock = jest.spyOn(globalThis, 'fetch');
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ ignoreEnvFile: true }),
        JwtModule.register({ secret: 'secret' }),
      ],
      controllers: [ChatController],
      providers: [ClaudeService, ChatRateLimiter],
    }).compile();
    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    await app.init();
    token = moduleRef
      .get(JwtService)
      .sign({ sub: 'user-1', email: 'a@example.com' });
  }

  afterEach(async () => {
    fetchMock.mockRestore();
    await app.close();
  });

  describe('with a key', () => {
    beforeEach(() => createApp());

    it('lets guests chat, with their own lower limit', async () => {
      fetchMock.mockImplementation(() => Promise.resolve(ok()));
      const res = await request(app.getHttpServer())
        .post('/chat')
        .send(chatRequest)
        .expect(200);
      expect(res.text).toContain('"stopReason":"end"');
      const limited = await request(app.getHttpServer())
        .post('/chat')
        .send(chatRequest)
        .expect(429);
      expect(limited.text).toContain('Sign in for more.');
      // A signed-in user from the same address has their own budget.
      await request(app.getHttpServer())
        .post('/chat')
        .set('Cookie', `token=${token}`)
        .send(chatRequest)
        .expect(200);
    });

    it('treats an invalid session as a guest', async () => {
      fetchMock.mockImplementation(() => Promise.resolve(ok()));
      await request(app.getHttpServer())
        .post('/chat')
        .set('Cookie', 'token=not-a-jwt')
        .send(chatRequest)
        .expect(200);
      await request(app.getHttpServer())
        .post('/chat')
        .send(chatRequest)
        .expect(429);
    });

    it('rejects malformed requests', async () => {
      await request(app.getHttpServer())
        .post('/chat')
        .set('Cookie', `token=${token}`)
        .send({ version: 2, messages: [], tools: [] })
        .expect(400);
    });

    it('streams Claude text and tool calls as NDJSON chat events', async () => {
      fetchMock.mockResolvedValueOnce(
        sse(
          messageStart(),
          ...thinkingBlock(0, 'sig-1'),
          ...textBlock(1, 'On it.'),
          ...toolUseBlock(2, 'toolu_1', '{"x":', ' 1}'),
          ...messageEnd('tool_use'),
        ),
      );

      const res = await request(app.getHttpServer())
        .post('/chat')
        .set('Cookie', `token=${token}`)
        .send(chatRequest)
        .expect(200)
        .expect('Content-Type', /application\/x-ndjson/);

      const events = parseEvents(res.text);
      expect(events.map((e) => e.type)).toEqual([
        'text-delta',
        'tool-call-start',
        'tool-call-delta',
        'tool-call-delta',
        'part',
        'finish',
      ]);
      expect(events[1]).toEqual({
        type: 'tool-call-start',
        id: 'toolu_1',
        name: 'create_shape',
      });
      expect(events[4]).toEqual({
        type: 'part',
        part: {
          type: 'tool-call',
          id: 'toolu_1',
          name: 'create_shape',
          input: { x: 1 },
        },
      });
      // Claude's blocks go back unchanged with the next request, thinking included.
      expect(events[5]).toEqual({
        type: 'finish',
        stopReason: 'tool-calls',
        providerData: {
          anthropic: {
            model: 'claude-opus-5-5',
            content: [
              { type: 'thinking', thinking: '', signature: 'sig-1' },
              { type: 'text', text: 'On it.' },
              {
                type: 'tool_use',
                id: 'toolu_1',
                name: 'create_shape',
                input: { x: 1 },
              },
            ],
          },
        },
      });

      const [url] = fetchMock.mock.calls[0];
      expect(url).toBe('https://api.anthropic.com/v1/messages');
      const { body, headers } = sent();
      expect(headers.get('authorization')).toBe('Bearer test-key');
      expect(headers.get('anthropic-beta')).toBe(
        'server-side-fallback-2026-07-01,thinking-binding-controls-2026-08-01',
      );
      expect(headers.get('anthropic-workspace-id')).toBeNull();
      expect(body).toMatchObject({
        model: 'claude-opus-5-5',
        max_tokens: 64000,
        stream: true,
        fallbacks: 'default',
        // Thinking that no longer matches the conversation always fails the request, so it can be dropped.
        thinking: {
          type: 'adaptive',
          block_binding: { prefix_mismatch_behavior: 'error' },
        },
        output_config: { effort: 'medium' },
        cache_control: { type: 'ephemeral' },
        messages: [
          { role: 'user', content: [{ type: 'text', text: 'Draw a box' }] },
        ],
      });
      expect(body.system).toMatch(
        /^Draw things\.\n\nYou work on an infinite whiteboard/,
      );
      expect(body.tools).toEqual([
        {
          name: 'create_shape',
          description: 'Creates a shape',
          input_schema: { type: 'object', properties: {} },
          eager_input_streaming: true,
        },
      ]);
    });

    it('sends the earlier answer back as Claude wrote it', async () => {
      fetchMock.mockResolvedValueOnce(ok());
      const content = [
        { type: 'thinking', thinking: '', signature: 'sig-1' },
        {
          type: 'tool_use',
          id: 'toolu_1',
          name: 'create_shape',
          input: { x: 1 },
        },
      ];
      await request(app.getHttpServer())
        .post('/chat')
        .set('Cookie', `token=${token}`)
        .send({
          ...chatRequest,
          messages: [
            ...chatRequest.messages,
            {
              role: 'assistant',
              parts: [
                {
                  type: 'tool-call',
                  id: 'toolu_1',
                  name: 'create_shape',
                  input: { x: 1 },
                },
              ],
              providerData: {
                anthropic: { content, model: 'claude-opus-5-5' },
              },
            },
            {
              role: 'tool',
              parts: [
                {
                  type: 'tool-result',
                  toolCallId: 'toolu_1',
                  name: 'create_shape',
                  output: '{"id":"shape-1"}',
                },
              ],
            },
          ],
        })
        .expect(200);
      expect(sent().body.messages).toEqual([
        { role: 'user', content: [{ type: 'text', text: 'Draw a box' }] },
        { role: 'assistant', content },
        {
          role: 'user',
          content: [
            {
              type: 'tool_result',
              tool_use_id: 'toolu_1',
              content: '{"id":"shape-1"}',
            },
          ],
        },
      ]);
    });

    it('answers 503 when Claude stays overloaded, after the SDK tried again', async () => {
      fetchMock.mockImplementation(() =>
        Promise.resolve(apiError(529, 'overloaded_error', 'Overloaded')),
      );
      const res = await request(app.getHttpServer())
        .post('/chat')
        .set('Cookie', `token=${token}`)
        .send(chatRequest)
        .expect(503);
      expect(res.text).toContain('Claude is overloaded');
      expect(fetchMock).toHaveBeenCalledTimes(3);
    });

    it('answers 503 when the stream starts with an overload', async () => {
      fetchMock.mockResolvedValueOnce(
        sse({
          type: 'error',
          error: { type: 'overloaded_error', message: 'Overloaded' },
        }),
      );
      await request(app.getHttpServer())
        .post('/chat')
        .set('Cookie', `token=${token}`)
        .send(chatRequest)
        .expect(503);
    });

    it('answers 502 to a request Claude rejects, without retrying', async () => {
      fetchMock.mockResolvedValueOnce(
        apiError(400, 'invalid_request_error', 'prompt is too long'),
      );
      const res = await request(app.getHttpServer())
        .post('/chat')
        .set('Cookie', `token=${token}`)
        .send(chatRequest)
        .expect(502);
      expect(res.text).toContain('Claude: prompt is too long');
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('hides a rejected API key from the client', async () => {
      fetchMock.mockResolvedValueOnce(
        apiError(401, 'authentication_error', 'invalid x-api-key'),
      );
      const res = await request(app.getHttpServer())
        .post('/chat')
        .set('Cookie', `token=${token}`)
        .send(chatRequest)
        .expect(502);
      expect(res.text).toContain('not set up correctly');
      expect(res.text).not.toContain('x-api-key');
    });

    it('ends the answer with an error when Claude declines', async () => {
      fetchMock.mockResolvedValueOnce(
        sse(
          messageStart(),
          ...textBlock(0, 'Sure'),
          ...toolUseBlock(1, 'toolu_1', '{"x":'),
          ...messageEnd('refusal', 'This looks like a cyber attack.'),
        ),
      );
      const res = await request(app.getHttpServer())
        .post('/chat')
        .set('Cookie', `token=${token}`)
        .send(chatRequest)
        .expect(200);
      const events = parseEvents(res.text);
      // The call that the refusal cut off never runs.
      expect(events.some((e) => e.type === 'part')).toBe(false);
      expect(events[events.length - 1]).toEqual({
        type: 'error',
        message: 'Claude declined to answer: This looks like a cyber attack.',
      });
    });

    it('passes on a call that was cut off by the token limit, as text', async () => {
      fetchMock.mockResolvedValueOnce(
        sse(
          messageStart(),
          ...toolUseBlock(0, 'toolu_1', '{"x":'),
          ...messageEnd('max_tokens'),
        ),
      );
      const res = await request(app.getHttpServer())
        .post('/chat')
        .set('Cookie', `token=${token}`)
        .send(chatRequest)
        .expect(200);
      const events = parseEvents(res.text);
      expect(events.find((e) => e.type === 'part')).toEqual({
        type: 'part',
        part: {
          type: 'tool-call',
          id: 'toolu_1',
          name: 'create_shape',
          input: '{"x":',
        },
      });
      expect(events[events.length - 1]).toMatchObject({
        type: 'finish',
        stopReason: 'max-tokens',
        providerData: {
          anthropic: {
            content: [
              {
                type: 'tool_use',
                id: 'toolu_1',
                name: 'create_shape',
                input: {},
              },
            ],
          },
        },
      });
    });

    it('drops the declined part of an answer that a fallback model took over', async () => {
      fetchMock.mockResolvedValueOnce(
        sse(
          messageStart(),
          ...thinkingBlock(0, 'sig-a'),
          ...textBlock(1, 'Let me'),
          ...fallbackBlock(2),
          ...thinkingBlock(3, 'sig-b'),
          ...textBlock(4, ' draw it.'),
          ...toolUseBlock(5, 'toolu_1', '{"x":1}'),
          ...messageEnd('tool_use'),
        ),
      );
      const res = await request(app.getHttpServer())
        .post('/chat')
        .set('Cookie', `token=${token}`)
        .send(chatRequest)
        .expect(200);
      const events = parseEvents(res.text);
      expect(
        events.filter((e) => e.type === 'text-delta').map((e) => e.text),
      ).toEqual(['Let me', ' draw it.']);
      expect(events[events.length - 1]).toEqual({
        type: 'finish',
        stopReason: 'tool-calls',
        providerData: {
          anthropic: {
            model: 'claude-opus-4-8',
            content: [
              { type: 'text', text: 'Let me' },
              {
                type: 'fallback',
                from: { model: 'claude-opus-5-5' },
                to: { model: 'claude-opus-4-8' },
                trigger: { type: 'refusal', category: 'cyber' },
              },
              { type: 'thinking', thinking: '', signature: 'sig-b' },
              { type: 'text', text: ' draw it.' },
              {
                type: 'tool_use',
                id: 'toolu_1',
                name: 'create_shape',
                input: { x: 1 },
              },
            ],
          },
        },
      });
    });

    it('ends the answer with the calls that ran when a fallback model would take over', async () => {
      fetchMock.mockResolvedValueOnce(
        sse(
          messageStart(),
          ...thinkingBlock(0, 'sig-a'),
          ...toolUseBlock(1, 'toolu_1', '{"x":1}'),
          ...fallbackBlock(2),
          ...textBlock(3, 'Something else.'),
          ...messageEnd('end_turn'),
        ),
      );
      const res = await request(app.getHttpServer())
        .post('/chat')
        .set('Cookie', `token=${token}`)
        .send(chatRequest)
        .expect(200);
      const events = parseEvents(res.text);
      expect(events.map((e) => e.type)).toEqual([
        'tool-call-start',
        'tool-call-delta',
        'part',
        'finish',
      ]);
      // The call goes back with its result next time, so the model that answers then knows it ran.
      expect(events[3]).toEqual({
        type: 'finish',
        stopReason: 'tool-calls',
        providerData: {
          anthropic: {
            model: 'claude-opus-5-5',
            content: [
              { type: 'thinking', thinking: '', signature: 'sig-a' },
              {
                type: 'tool_use',
                id: 'toolu_1',
                name: 'create_shape',
                input: { x: 1 },
              },
            ],
          },
        },
      });
      // The rest of Claude's answer is not read.
      expect(fetchMock.mock.calls[0][1]?.signal?.aborted).toBe(true);
    });

    it('answers a refusal before any output with its own status', async () => {
      fetchMock.mockResolvedValueOnce(
        sse(
          messageStart(),
          ...messageEnd('refusal', 'This looks like a cyber attack.'),
        ),
      );
      const res = await request(app.getHttpServer())
        .post('/chat')
        .set('Cookie', `token=${token}`)
        .send(chatRequest)
        .expect(422);
      expect(res.text).toContain(
        'Claude declined to answer: This looks like a cyber attack.',
      );
    });

    describe('when Claude is slow to answer', () => {
      const timing = { ...CHAT_TIMING };
      beforeEach(() => {
        CHAT_TIMING.commitAfterMs = 20;
        CHAT_TIMING.heartbeatMs = 20;
      });
      afterEach(() => Object.assign(CHAT_TIMING, timing));

      it('starts the answer and keeps it open, then sends the error in it', async () => {
        fetchMock.mockImplementation(
          () =>
            new Promise((resolve) =>
              setTimeout(
                () => resolve(apiError(529, 'overloaded_error', 'Overloaded')),
                50,
              ),
            ),
        );
        const res = await request(app.getHttpServer())
          .post('/chat')
          .set('Cookie', `token=${token}`)
          .send(chatRequest)
          .expect(200)
          .expect('Content-Type', /application\/x-ndjson/);
        // Blank lines while waiting (the client skips them).
        expect(res.text).toMatch(/^\n\n/);
        expect(parseEvents(res.text)).toEqual([
          {
            type: 'error',
            message: 'Claude is overloaded right now. Try again in a moment.',
          },
        ]);
        expect(fetchMock).toHaveBeenCalledTimes(3);
      });
    });

    it('drops thinking that no longer matches the conversation, from then on', async () => {
      fetchMock
        .mockResolvedValueOnce(
          apiError(
            400,
            'invalid_request_error',
            'messages.1.content.0: Invalid `signature` in `thinking` block. The block is bound to a different conversation. Remove the block, or set `thinking.block_binding.prefix_mismatch_behavior` to "drop_block".',
          ),
        )
        .mockResolvedValueOnce(ok());
      const res = await request(app.getHttpServer())
        .post('/chat')
        .set('Cookie', `token=${token}`)
        .send(chatRequest)
        .expect(200);
      expect(fetchMock).toHaveBeenCalledTimes(2);
      const retry = sent(1);
      expect(retry.headers.get('anthropic-beta')).toBe(
        'server-side-fallback-2026-07-01,thinking-binding-controls-2026-08-01',
      );
      expect(retry.body.thinking).toEqual({
        type: 'adaptive',
        block_binding: { prefix_mismatch_behavior: 'drop_block' },
      });
      const finish = parseEvents(res.text).pop();
      expect(finish).toMatchObject({
        type: 'finish',
        providerData: { anthropic: { dropBlock: true } },
      });

      // The next step of that conversation drops such blocks right away.
      fetchMock.mockReset();
      fetchMock.mockResolvedValueOnce(ok());
      await request(app.getHttpServer())
        .post('/chat')
        .set('Cookie', `token=${token}`)
        .send({
          ...chatRequest,
          messages: [
            ...chatRequest.messages,
            {
              role: 'assistant',
              parts: [{ type: 'text', text: 'Hi' }],
              providerData: (
                finish as { providerData: Record<string, unknown> }
              ).providerData,
            },
            { role: 'user', parts: [{ type: 'text', text: 'Again' }] },
          ],
        })
        .expect(200);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(sent().body.thinking).toEqual({
        type: 'adaptive',
        block_binding: { prefix_mismatch_behavior: 'drop_block' },
      });
    });

    it('limits the steps per user', async () => {
      fetchMock.mockImplementation(() => Promise.resolve(ok()));
      for (let i = 0; i < 2; i++) {
        await request(app.getHttpServer())
          .post('/chat')
          .set('Cookie', `token=${token}`)
          .send(chatRequest)
          .expect(200);
      }
      await request(app.getHttpServer())
        .post('/chat')
        .set('Cookie', `token=${token}`)
        .send(chatRequest)
        .expect(429)
        .expect('Retry-After', /\d+/);
    });
  });

  it('uses the configured model, effort and workspace', async () => {
    await createApp({
      ANTHROPIC_MODEL: 'claude-haiku-5-5',
      ANTHROPIC_EFFORT: 'LOW',
      ANTHROPIC_WORKSPACE_ID: 'wrkspc_1',
    });
    fetchMock.mockResolvedValueOnce(
      sse(
        messageStart('claude-haiku-5-5'),
        ...textBlock(0, 'Hi'),
        ...messageEnd('end_turn'),
      ),
    );
    await request(app.getHttpServer())
      .post('/chat')
      .set('Cookie', `token=${token}`)
      .send(chatRequest)
      .expect(200);
    const { body, headers } = sent();
    expect(body.model).toBe('claude-haiku-5-5');
    expect(body.output_config).toEqual({ effort: 'low' });
    // Claude Haiku 5.5 has no server-side fallback.
    expect(body.fallbacks).toBeUndefined();
    expect(headers.get('anthropic-beta')).toBe(
      'thinking-binding-controls-2026-08-01',
    );
    expect(headers.get('anthropic-workspace-id')).toBe('wrkspc_1');
  });

  it('leaves thinking alone on a model that does not bind it', async () => {
    await createApp({ ANTHROPIC_MODEL: 'claude-opus-5' });
    fetchMock.mockResolvedValueOnce(ok());
    await request(app.getHttpServer())
      .post('/chat')
      .set('Cookie', `token=${token}`)
      .send(chatRequest)
      .expect(200);
    const { body, headers } = sent();
    expect(body.fallbacks).toBe('default');
    expect(body.thinking).toEqual({ type: 'adaptive' });
    expect(headers.get('anthropic-beta')).toBe(
      'server-side-fallback-2026-07-01',
    );
  });

  it('keeps the chat to signed-in users when guests are turned off', async () => {
    await createApp({ CHAT_GUESTS: 'false' });
    fetchMock.mockImplementation(() => Promise.resolve(ok()));
    const res = await request(app.getHttpServer())
      .post('/chat')
      .send(chatRequest)
      .expect(401);
    expect(res.text).toContain('Sign in to use the chat.');
    await request(app.getHttpServer())
      .post('/chat')
      .set('Cookie', `token=${token}`)
      .send(chatRequest)
      .expect(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('answers 503 without a key', async () => {
    await createApp({ ANTHROPIC_API_KEY: '' });
    const res = await request(app.getHttpServer())
      .post('/chat')
      .set('Cookie', `token=${token}`)
      .send(chatRequest)
      .expect(503);
    expect(res.text).toContain('ANTHROPIC_API_KEY is missing');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('toClaudeMessages', () => {
  it('merges tool results and the next prompt into one user turn', () => {
    const messages = toClaudeMessages([
      { role: 'user', parts: [{ type: 'text', text: 'Draw' }] },
      {
        role: 'assistant',
        parts: [
          {
            type: 'tool-call',
            id: 'upmade-call-1',
            name: 'draw',
            input: '{"a":1}',
          },
        ],
      },
      {
        role: 'tool',
        parts: [
          {
            type: 'tool-result',
            toolCallId: 'upmade-call-1',
            name: 'draw',
            output: '"done"',
          },
        ],
      },
      { role: 'user', parts: [{ type: 'text', text: 'Again' }] },
    ]);
    expect(messages).toEqual([
      { role: 'user', content: [{ type: 'text', text: 'Draw' }] },
      {
        role: 'assistant',
        content: [
          {
            type: 'tool_use',
            id: 'upmade-call-1',
            name: 'draw',
            input: { a: 1 },
          },
        ],
      },
      {
        role: 'user',
        content: [
          {
            type: 'tool_result',
            tool_use_id: 'upmade-call-1',
            content: '"done"',
          },
          { type: 'text', text: 'Again' },
        ],
      },
    ]);
  });

  it('answers calls without a result and turns results without a call into text', () => {
    const messages = toClaudeMessages([
      { role: 'user', parts: [{ type: 'text', text: 'Draw' }] },
      {
        role: 'assistant',
        parts: [
          { type: 'tool-call', id: 'call.1', name: 'draw', input: {} },
          { type: 'tool-call', id: 'call-2', name: 'draw', input: {} },
        ],
      },
      {
        role: 'tool',
        parts: [
          {
            type: 'tool-result',
            toolCallId: 'other',
            name: 'draw',
            output: 'ok',
          },
          {
            type: 'tool-result',
            toolCallId: 'call.1',
            name: 'draw',
            output: 'ok',
            isError: true,
          },
        ],
      },
    ]);
    expect(messages[1].content).toEqual([
      { type: 'tool_use', id: 'call_1', name: 'draw', input: {} },
      { type: 'tool_use', id: 'call-2', name: 'draw', input: {} },
    ]);
    expect(messages[2].content).toEqual([
      {
        type: 'tool_result',
        tool_use_id: 'call_1',
        content: 'ok',
        is_error: true,
      },
      {
        type: 'tool_result',
        tool_use_id: 'call-2',
        content: 'The call did not run.',
        is_error: true,
      },
      {
        type: 'text',
        text: 'A tool call that is no longer part of the conversation (other) had this result: ok',
      },
    ]);
  });

  it('only lets blocks that Claude writes come back from the client', () => {
    const assistant: ChatMessage = {
      role: 'assistant',
      parts: [{ type: 'text', text: 'Hi' }],
      providerData: {
        anthropic: {
          content: [
            {
              type: 'document',
              source: { type: 'url', url: 'https://example.com/x.pdf' },
            },
            { type: 'text', text: 'Hi', citations: null, extra: 1 },
            { type: 'thinking', thinking: '' },
          ],
        },
      },
    };
    expect(
      toClaudeMessages([
        { role: 'user', parts: [{ type: 'text', text: 'Hello' }] },
        assistant,
      ])[1],
    ).toEqual({ role: 'assistant', content: [{ type: 'text', text: 'Hi' }] });
  });

  it('sends supported images as data and links as text', () => {
    const [message] = toClaudeMessages([
      {
        role: 'user',
        parts: [
          { type: 'image', mediaType: 'image/PNG', data: 'AAAA' },
          {
            type: 'image',
            mediaType: 'image/png',
            url: 'https://example.com/a.png',
          },
          { type: 'image', mediaType: 'image/tiff', data: 'AAAA' },
        ],
      },
    ]);
    expect(message.content).toEqual([
      {
        type: 'image',
        source: { type: 'base64', media_type: 'image/png', data: 'AAAA' },
      },
      { type: 'text', text: 'Image: https://example.com/a.png' },
    ]);
  });
});
