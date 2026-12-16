import { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { UpmadeChatStreamEvent } from '@upmade/server';
import { ChatController } from './chat.controller';
import { ChatRateLimiter } from './chat-rate-limiter';
import { ChatService } from './chat.service';

const chatRequest = {
  version: 1,
  system: 'Draw things.',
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

function sse(...chunks: unknown[]): Response {
  const body = chunks.map((c) => `data: ${JSON.stringify(c)}\r\n\r\n`).join('');
  return new Response(body, {
    status: 200,
    headers: { 'content-type': 'text/event-stream' },
  });
}

describe('ChatController', () => {
  let app: INestApplication<App>;
  let token: string;
  let fetchMock: jest.SpiedFunction<typeof fetch>;

  beforeEach(async () => {
    process.env.GEMINI_API_KEY = 'test-key';
    process.env.GEMINI_MODEL = 'model-a';
    process.env.GEMINI_FALLBACK_MODELS = 'model-b';
    process.env.CHAT_STEPS_PER_HOUR = '2';
    process.env.CHAT_GUEST_STEPS_PER_HOUR = '1';
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ ignoreEnvFile: true }),
        JwtModule.register({ secret: 'secret' }),
      ],
      controllers: [ChatController],
      providers: [ChatService, ChatRateLimiter],
    }).compile();
    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    await app.init();
    token = moduleRef
      .get(JwtService)
      .sign({ sub: 'user-1', email: 'a@example.com' });
    fetchMock = jest.spyOn(globalThis, 'fetch');
  });

  afterEach(async () => {
    fetchMock.mockRestore();
    await app.close();
  });

  const ok = () =>
    sse({
      candidates: [
        { finishReason: 'STOP', content: { parts: [{ text: 'Hi' }] } },
      ],
    });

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
    const res = await request(app.getHttpServer())
      .post('/chat')
      .set('Cookie', `token=${token}`)
      .send({ version: 2, messages: [], tools: [] })
      .expect(400);
    // The shape createHttpTransport() reads the message from.
    expect(res.body).toEqual({
      error: { message: 'Unsupported chat protocol version (expected 1).' },
    });
  });

  it('does not count invalid requests against the limit', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(ok()));
    await request(app.getHttpServer())
      .post('/chat')
      .send({ version: 2, messages: [], tools: [] })
      .expect(400);
    // The guest's only step is still there.
    await request(app.getHttpServer())
      .post('/chat')
      .send(chatRequest)
      .expect(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('streams Gemini text and tool calls as NDJSON chat events', async () => {
    fetchMock.mockResolvedValueOnce(
      sse(
        { candidates: [{ content: { parts: [{ text: 'On it.' }] } }] },
        {
          candidates: [
            {
              finishReason: 'STOP',
              content: {
                parts: [
                  {
                    functionCall: { name: 'create_shape', args: { x: 1 } },
                    thoughtSignature: 'sig',
                  },
                ],
              },
            },
          ],
        },
      ),
    );

    const res = await request(app.getHttpServer())
      .post('/chat')
      .set('Cookie', `token=${token}`)
      .send(chatRequest)
      .expect(200)
      .expect('Content-Type', /application\/x-ndjson/);

    const events = res.text
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line) as UpmadeChatStreamEvent);
    expect(events.map((e) => e.type)).toEqual([
      'text-delta',
      'tool-call-start',
      'part',
      'finish',
    ]);
    expect(events[2]).toMatchObject({ type: 'part' });
    expect((events[2] as { part: unknown }).part).toMatchObject({
      type: 'tool-call',
      name: 'create_shape',
      input: { x: 1 },
      providerData: { gemini: { thoughtSignature: 'sig', model: 'model-a' } },
    });
    expect(events[3]).toMatchObject({ stopReason: 'tool-calls' });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url as string).toContain('/models/model-a:streamGenerateContent');
    expect((init?.headers as Record<string, string>)['x-goog-api-key']).toBe(
      'test-key',
    );
    const body = JSON.parse(init?.body as string) as {
      systemInstruction: { parts: { text: string }[] };
      tools: { functionDeclarations: { name: string }[] }[];
    };
    expect(body.systemInstruction.parts[0].text).toContain('Draw things.');
    expect(body.tools[0].functionDeclarations[0].name).toBe('create_shape');
  });

  it('falls back to the next model when one is overloaded', async () => {
    fetchMock
      .mockResolvedValueOnce(new Response('{}', { status: 400 }))
      .mockResolvedValueOnce(
        sse({
          candidates: [
            { finishReason: 'STOP', content: { parts: [{ text: 'Hi' }] } },
          ],
        }),
      );
    // A non-busy error is not retried.
    await request(app.getHttpServer())
      .post('/chat')
      .set('Cookie', `token=${token}`)
      .send(chatRequest)
      .expect(502);

    fetchMock.mockReset();
    const overloaded = () =>
      new Response(JSON.stringify([{ error: { message: 'overloaded' } }]), {
        status: 503,
        headers: { 'retry-after': '0.001' },
      });
    fetchMock
      .mockResolvedValueOnce(overloaded())
      .mockResolvedValueOnce(overloaded())
      .mockResolvedValueOnce(
        sse({
          candidates: [
            { finishReason: 'STOP', content: { parts: [{ text: 'Hi' }] } },
          ],
        }),
      );
    const res = await request(app.getHttpServer())
      .post('/chat')
      .set('Cookie', `token=${token}`)
      .send(chatRequest)
      .expect(200);
    expect(fetchMock.mock.calls[2][0] as string).toContain('/models/model-b:');
    expect(res.text).toContain('"stopReason":"end"');
  });

  it('answers 503 when GEMINI_API_KEY is missing', async () => {
    delete process.env.GEMINI_API_KEY;
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ ignoreEnvFile: true }),
        JwtModule.register({ secret: 'secret' }),
      ],
      controllers: [ChatController],
      providers: [ChatService, ChatRateLimiter],
    }).compile();
    const unconfigured =
      moduleRef.createNestApplication<INestApplication<App>>();
    await unconfigured.init();
    try {
      const res = await request(unconfigured.getHttpServer())
        .post('/chat')
        .send(chatRequest)
        .expect(503);
      expect(res.body).toEqual({
        error: {
          message:
            'The chat is not set up on this server (GEMINI_API_KEY is missing).',
        },
      });
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      await unconfigured.close();
    }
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
