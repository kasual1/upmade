import { ANSWER_BROKE_OFF, MODEL_BUSY, MODEL_UNAVAILABLE } from '../errors';
import type { UpmadeChatMessage, UpmadeChatRequest, UpmadeChatStreamEvent } from '../protocol';
import type { UpmadeChatModelOptions, UpmadeChatRetry, UpmadeChatUsage } from '../types';
import { gemini, toGeminiContents } from './gemini';
import { ProviderError, RETRY_WAIT_MS } from './shared/post';
import {
  chatRequest,
  errorOf,
  firstEventThenStop,
  jsonResponse,
  mockFetch,
  sseResponse,
  streamModel,
  useFakeTimers,
} from './shared/test-utils';

const request: UpmadeChatRequest = chatRequest({
  instructions: 'Draw things.',
  tools: [{ name: 'create_shape', description: 'Creates a shape', inputSchema: { type: 'object', properties: {} } }],
});

const ok = (text = 'Hi') => sseResponse([{ candidates: [{ finishReason: 'STOP', content: { parts: [{ text }] } }] }]);

const model = (options: UpmadeChatModelOptions = {}) =>
  gemini('model-a', { apiKey: 'test-key', fallbackModels: ['model-b'], ...options });

/** The body Gemini got for a request. */
async function bodyFor(request: UpmadeChatRequest, options: UpmadeChatModelOptions = {}) {
  const fetch = mockFetch(ok());
  await streamModel(model({ fetch, ...options }), request);
  return fetch.calls[0].body;
}

describe('gemini', () => {
  const env = { ...process.env };

  afterEach(() => {
    process.env = { ...env };
    jest.useRealTimers();
  });

  describe('request', () => {
    it('posts to streamGenerateContent with the key in a header', async () => {
      const fetch = mockFetch(ok());
      const created = model({ fetch });
      expect(created.provider).toBe('gemini');
      expect(created.model).toBe('model-a');
      await streamModel(created, request);
      const [call] = fetch.calls;
      expect(call.url).toBe(
        'https://generativelanguage.googleapis.com/v1beta/models/model-a:streamGenerateContent?alt=sse',
      );
      expect(call.headers).toEqual({ 'content-type': 'application/json', 'x-goog-api-key': 'test-key' });
      expect(call.body).toEqual({
        systemInstruction: { parts: [{ text: 'Draw things.' }] },
        contents: [{ role: 'user', parts: [{ text: 'Draw a box' }] }],
        tools: [
          {
            functionDeclarations: [
              {
                name: 'create_shape',
                description: 'Creates a shape',
                parametersJsonSchema: { type: 'object', properties: {} },
              },
            ],
          },
        ],
      });
    });

    it('uses baseURL, and encodes the model name', async () => {
      const fetch = mockFetch(ok());
      await streamModel(
        gemini('tuned/model a', { apiKey: 'k', fetch, baseURL: 'https://gateway.test/gemini//' }),
        request,
      );
      expect(fetch.calls[0].url).toBe(
        'https://gateway.test/gemini/models/tuned%2Fmodel%20a:streamGenerateContent?alt=sse',
      );
    });

    it('leaves out empty instructions and tools', async () => {
      const body = await bodyFor(chatRequest({ instructions: '', tools: [] }));
      expect(body).toEqual({ contents: [{ role: 'user', parts: [{ text: 'Draw a box' }] }] });
      expect(await bodyFor(chatRequest({ instructions: ' \n ' }))).not.toHaveProperty('systemInstruction');
    });

    it('sets maxOutputTokens from maxTokens', async () => {
      expect((await bodyFor(request, { maxTokens: 1024 })).generationConfig).toEqual({ maxOutputTokens: 1024 });
    });

    it('adds params over the defaults, and generationConfig one level deep', async () => {
      const body = await bodyFor(request, {
        maxTokens: 1024,
        params: {
          generationConfig: { temperature: 0.2, thinkingConfig: { thinkingLevel: 'low' } },
          toolConfig: { functionCallingConfig: { mode: 'ANY' } },
          systemInstruction: { parts: [{ text: 'Replaced.' }] },
        },
      });
      expect(body.generationConfig).toEqual({
        maxOutputTokens: 1024,
        temperature: 0.2,
        thinkingConfig: { thinkingLevel: 'low' },
      });
      expect(body.toolConfig).toEqual({ functionCallingConfig: { mode: 'ANY' } });
      expect(body.systemInstruction).toEqual({ parts: [{ text: 'Replaced.' }] });
      expect(body.contents).toHaveLength(1);

      const withoutMaxTokens = await bodyFor(request, { params: { generationConfig: { maxOutputTokens: 99 } } });
      expect(withoutMaxTokens.generationConfig).toEqual({ maxOutputTokens: 99 });
    });

    it('reads the key from GEMINI_API_KEY, then GOOGLE_API_KEY', async () => {
      delete process.env.GEMINI_API_KEY;
      delete process.env.GOOGLE_API_KEY;
      const fetch = mockFetch(ok(), ok());
      const created = gemini('model-a', { fetch });
      const missing = await errorOf(streamModel(created, request));
      expect(missing).toMatchObject({
        status: 503,
        message: 'The chat is not set up on this server (GEMINI_API_KEY is missing).',
      });
      process.env.GOOGLE_API_KEY = 'google-key';
      await streamModel(created, request);
      process.env.GEMINI_API_KEY = 'gemini-key';
      await streamModel(created, request);
      expect(fetch.calls.map(call => call.headers['x-goog-api-key'])).toEqual(['google-key', 'gemini-key']);
    });
  });

  describe('answer', () => {
    it('streams text and tool calls as chat events, with signatures bound to the model', async () => {
      const fetch = mockFetch(
        sseResponse([
          { candidates: [{ content: { parts: [{ text: 'On it.' }] } }] },
          {
            candidates: [
              {
                finishReason: 'STOP',
                content: {
                  parts: [{ functionCall: { name: 'create_shape', args: { x: 1 } }, thoughtSignature: 'sig' }],
                },
              },
            ],
          },
        ]),
      );
      const events = await streamModel(model({ fetch }), request);
      expect(events.map(event => event.type)).toEqual(['text-delta', 'tool-call-start', 'part', 'finish']);
      expect(events[0]).toEqual({ type: 'text-delta', text: 'On it.' });
      const id = (events[1] as { id: string }).id;
      expect(id).toMatch(/^upmade-call-/);
      expect(events[1]).toEqual({ type: 'tool-call-start', id, name: 'create_shape' });
      expect(events[2]).toEqual({
        type: 'part',
        part: {
          type: 'tool-call',
          id,
          name: 'create_shape',
          input: { x: 1 },
          providerData: { gemini: { thoughtSignature: 'sig', model: 'model-a' } },
        },
      });
      expect(events[3]).toEqual({
        type: 'finish',
        stopReason: 'tool-calls',
        providerData: {
          gemini: {
            parts: [
              { text: 'On it.' },
              { functionCall: { name: 'create_shape', args: { x: 1 } }, thoughtSignature: 'sig' },
            ],
            model: 'model-a',
          },
        },
      });
    });

    it("keeps Gemini's own call IDs, leaves thoughts out of the text and calls without args get {}", async () => {
      const fetch = mockFetch(
        sseResponse([
          {
            candidates: [
              {
                finishReason: 'STOP',
                content: {
                  parts: [
                    { text: 'Planning…', thought: true },
                    { functionCall: { id: 'call-7', name: 'clear' } },
                    { text: '', thoughtSignature: 'tail' },
                  ],
                },
              },
            ],
          },
        ]),
      );
      const events = await streamModel(model({ fetch }), request);
      expect(events.slice(0, 2)).toEqual([
        { type: 'tool-call-start', id: 'call-7', name: 'clear' },
        { type: 'part', part: { type: 'tool-call', id: 'call-7', name: 'clear', input: {} } },
      ]);
      expect(events).toHaveLength(3);
    });

    it.each(['MAX_TOKENS', 'CONTINUATION'])('reports %s as max-tokens', async finishReason => {
      const fetch = mockFetch(
        sseResponse([{ candidates: [{ finishReason, content: { parts: [{ text: 'Long' }] } }] }]),
      );
      const events = await streamModel(model({ fetch }), request);
      expect(events[events.length - 1]).toMatchObject({ type: 'finish', stopReason: 'max-tokens' });
    });

    it('answers 502 when the model stops without an answer, e.g. for safety', async () => {
      const fetch = mockFetch(
        sseResponse([{ candidates: [{ finishReason: 'SAFETY', finishMessage: 'Unsafe content.', content: {} }] }]),
      );
      const error = await errorOf(streamModel(model({ fetch }), request));
      expect(error).toBeInstanceOf(ProviderError);
      expect(error).toMatchObject({
        status: 502,
        message: 'The model stopped without an answer (SAFETY).',
        detail: 'Gemini (model-a) stopped with SAFETY: Unsafe content.',
      });
    });

    it('finishes a call even when the model stopped for another reason', async () => {
      const fetch = mockFetch(
        sseResponse([
          {
            candidates: [
              { finishReason: 'OTHER', content: { parts: [{ functionCall: { name: 'create_shape', args: {} } }] } },
            ],
          },
        ]),
      );
      const events = await streamModel(model({ fetch }), request);
      expect(events[events.length - 1]).toMatchObject({ type: 'finish', stopReason: 'tool-calls' });
    });

    it('answers 422 when Gemini blocks the prompt', async () => {
      const fetch = mockFetch(sseResponse([{ promptFeedback: { blockReason: 'PROHIBITED_CONTENT' } }]));
      const error = await errorOf(streamModel(model({ fetch }), request));
      expect(error).toBeInstanceOf(ProviderError);
      expect(error).toMatchObject({ status: 422, message: 'The model blocked the prompt (PROHIBITED_CONTENT).' });
    });

    it('answers 502 when the answer ends without a finish reason', async () => {
      const fetch = mockFetch(sseResponse([{ candidates: [{ content: { parts: [{ text: 'Half' }] } }] }]));
      const events: UpmadeChatStreamEvent[] = [];
      const error = await errorOf(
        (async () => {
          for await (const event of model({ fetch }).stream(request, { signal: new AbortController().signal })) {
            events.push(event);
          }
        })(),
      );
      expect(events).toEqual([{ type: 'text-delta', text: 'Half' }]);
      expect(error).toMatchObject({ status: 502, message: ANSWER_BROKE_OFF });
    });

    it('answers 502 for a garbled event', async () => {
      const fetch = mockFetch(sseResponse(['data: {"candidates":[{"fin\n\n'], { raw: true }));
      const error = await errorOf(streamModel(model({ fetch }), request));
      expect(error).toMatchObject({ status: 502, message: ANSWER_BROKE_OFF });
    });

    it('answers an error in the stream after the answer started as broken off', async () => {
      const fetch = mockFetch(
        sseResponse([
          { candidates: [{ content: { parts: [{ text: 'Hal' }] } }] },
          { error: { code: 503, status: 'UNAVAILABLE', message: 'The model is overloaded.' } },
        ]),
        ok(),
      );
      const error = await errorOf(streamModel(model({ fetch }), request));
      expect(error).toMatchObject({
        status: 502,
        message: ANSWER_BROKE_OFF,
        detail: 'Gemini: The model is overloaded.',
      });
      expect((error as ProviderError).busy).toBeUndefined();
      expect(fetch).toHaveBeenCalledTimes(1);
    });

    it('answers 502 for other errors in the stream', async () => {
      const fetch = mockFetch(
        sseResponse([{ error: { code: 500, status: 'INTERNAL', message: 'Internal error.' } }]),
        ok(),
      );
      const error = await errorOf(streamModel(model({ fetch }), request));
      expect(error).toMatchObject({ status: 502, message: ANSWER_BROKE_OFF, detail: 'Gemini: Internal error.' });
      expect(fetch).toHaveBeenCalledTimes(1);
    });

    it('reports the last usage once, right before finish', async () => {
      const fetch = mockFetch(
        sseResponse([
          {
            candidates: [{ content: { parts: [{ text: 'A' }] } }],
            usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 1, totalTokenCount: 101 },
          },
          {
            candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'B' }] } }],
            usageMetadata: {
              promptTokenCount: 100,
              toolUsePromptTokenCount: 7,
              candidatesTokenCount: 20,
              thoughtsTokenCount: 30,
              cachedContentTokenCount: 64,
              totalTokenCount: 157,
            },
          },
        ]),
      );
      const order: string[] = [];
      const onUsage = jest.fn<void, [UpmadeChatUsage]>(() => order.push('usage'));
      for await (const event of model({ fetch }).stream(request, { signal: new AbortController().signal, onUsage })) {
        order.push(event.type);
      }
      expect(order).toEqual(['text-delta', 'text-delta', 'usage', 'finish']);
      expect(onUsage.mock.calls).toEqual([
        [{ provider: 'gemini', model: 'model-a', inputTokens: 107, outputTokens: 50, cachedInputTokens: 64 }],
      ]);
    });

    it.each([
      [
        'stopped for safety',
        { candidates: [{ finishReason: 'SAFETY', content: {} }], usageMetadata: { promptTokenCount: 12 } },
        502,
      ],
      [
        'blocked prompt',
        { promptFeedback: { blockReason: 'PROHIBITED_CONTENT' }, usageMetadata: { promptTokenCount: 12 } },
        422,
      ],
    ])('reports the usage of a %s once', async (_name, chunk, status) => {
      const fetch = mockFetch(sseResponse([chunk]));
      const onUsage = jest.fn<void, [UpmadeChatUsage]>();
      const error = await errorOf(streamModel(model({ fetch }), request, { onUsage }));
      expect(error).toMatchObject({ status });
      expect(onUsage.mock.calls).toEqual([
        [{ provider: 'gemini', model: 'model-a', inputTokens: 12, outputTokens: 0 }],
      ]);
    });

    it('reports the last usage when the reader stops early, e.g. because the client went away', async () => {
      const fetch = mockFetch(
        sseResponse([
          {
            candidates: [{ content: { parts: [{ text: 'A' }] } }],
            usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 1, thoughtsTokenCount: 30 },
          },
          {
            candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'B' }] } }],
            usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 2, thoughtsTokenCount: 30 },
          },
        ]),
      );
      const onUsage = jest.fn<void, [UpmadeChatUsage]>();
      const first = await firstEventThenStop(
        model({ fetch }).stream(request, { signal: new AbortController().signal, onUsage }),
      );
      expect(first).toEqual({ type: 'text-delta', text: 'A' });
      expect(onUsage.mock.calls).toEqual([
        [{ provider: 'gemini', model: 'model-a', inputTokens: 100, outputTokens: 31 }],
      ]);
    });

    it('reports usage without cached tokens when there were none, and none without usage', async () => {
      const usageMetadata = { promptTokenCount: 5, candidatesTokenCount: 2 };
      const fetch = mockFetch(
        sseResponse([{ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'A' }] } }], usageMetadata }]),
        ok(),
      );
      const onUsage = jest.fn<void, [UpmadeChatUsage]>();
      await streamModel(model({ fetch }), request, { onUsage });
      expect(onUsage.mock.calls).toEqual([[{ provider: 'gemini', model: 'model-a', inputTokens: 5, outputTokens: 2 }]]);
      onUsage.mockClear();
      await streamModel(model({ fetch }), request, { onUsage });
      expect(onUsage).not.toHaveBeenCalled();
    });
  });

  describe('fallback models', () => {
    it('falls back to the next model when one is overloaded, but not for other errors', async () => {
      // A non-busy error is not retried.
      const fetch = mockFetch(new Response('{}', { status: 400 }), ok());
      const failed = await errorOf(streamModel(model({ fetch }), request));
      expect(failed).toMatchObject({ status: 502, message: MODEL_UNAVAILABLE });
      expect(fetch).toHaveBeenCalledTimes(1);

      const overloaded = () =>
        new Response(JSON.stringify([{ error: { message: 'overloaded' } }]), {
          status: 503,
          headers: { 'retry-after': '0.001' },
        });
      const retried = mockFetch(overloaded(), overloaded(), ok());
      const onRetry = jest.fn<void, [UpmadeChatRetry]>();
      const events = await streamModel(model({ fetch: retried }), request, { onRetry });
      expect(retried.calls.map(call => call.url.replace(/.*\/models\//, ''))).toEqual([
        'model-a:streamGenerateContent?alt=sse',
        'model-a:streamGenerateContent?alt=sse',
        'model-b:streamGenerateContent?alt=sse',
      ]);
      expect(events[events.length - 1]).toEqual({
        type: 'finish',
        stopReason: 'end',
        providerData: { gemini: { parts: [{ text: 'Hi' }], model: 'model-b' } },
      });
      expect(onRetry).toHaveBeenLastCalledWith(
        expect.objectContaining({ model: 'model-a', reason: 'busy', status: 503, nextModel: 'model-b' }),
      );
    });

    it.each([
      [{ code: 503, status: 'UNAVAILABLE' }, 503],
      [{ status: 'RESOURCE_EXHAUSTED' }, 429],
      [{ code: 429 }, 429],
    ])('tries again, then falls back, when the stream reports an overload first (%o)', async (error, status) => {
      useFakeTimers();
      const busyStream = () => sseResponse([{ error: { ...error, message: 'The model is overloaded.' } }]);
      const fetch = mockFetch(busyStream(), busyStream(), ok('From B'));
      const onRetry = jest.fn<void, [UpmadeChatRetry]>();
      const events = streamModel(model({ fetch }), request, { onRetry });
      await jest.advanceTimersByTimeAsync(RETRY_WAIT_MS);
      expect((await events)[0]).toEqual({ type: 'text-delta', text: 'From B' });
      expect(fetch.calls.map(call => call.url.replace(/.*\/models\/|:.*/g, ''))).toEqual([
        'model-a',
        'model-a',
        'model-b',
      ]);
      expect(onRetry.mock.calls).toEqual([
        [expect.objectContaining({ model: 'model-a', reason: 'busy', retryInMs: 1500 })],
        [expect.objectContaining({ model: 'model-a', reason: 'busy', nextModel: 'model-b' })],
      ]);

      // The last model has no one to hand over to: its second busy error is the answer.
      const alone = mockFetch(busyStream(), busyStream());
      const busy = errorOf(streamModel(gemini('model-a', { apiKey: 'k', fetch: alone }), request));
      await jest.advanceTimersByTimeAsync(RETRY_WAIT_MS);
      expect(await busy).toMatchObject({ status, message: MODEL_BUSY, busy: 'busy' });
      expect(alone).toHaveBeenCalledTimes(2);
    });

    it('sends signatures back only to the model that wrote them', async () => {
      const messages: UpmadeChatMessage[] = [
        { role: 'user', parts: [{ type: 'text', text: 'Draw' }] },
        {
          role: 'assistant',
          parts: [
            {
              type: 'tool-call',
              id: 'upmade-call-1',
              name: 'create_shape',
              input: {},
              providerData: { gemini: { thoughtSignature: 'sig-a', model: 'model-a' } },
            },
          ],
          providerData: {
            gemini: {
              parts: [{ functionCall: { name: 'create_shape', args: {} }, thoughtSignature: 'sig-a' }],
              model: 'model-a',
            },
          },
        },
        {
          role: 'tool',
          parts: [{ type: 'tool-result', toolCallId: 'upmade-call-1', name: 'create_shape', output: '{"id":"s1"}' }],
        },
      ];
      const fetch = mockFetch(jsonResponse(503, {}, { 'retry-after': '0.001' }), jsonResponse(503, {}), ok());
      await streamModel(model({ fetch }), chatRequest({ messages }));
      const toA = fetch.calls[0].body.contents[1];
      const toB = fetch.calls[2].body.contents[1];
      expect(toA).toEqual({
        role: 'model',
        parts: [{ functionCall: { name: 'create_shape', args: {} }, thoughtSignature: 'sig-a' }],
      });
      expect(toB).toEqual({
        role: 'model',
        parts: [
          { functionCall: { name: 'create_shape', args: {} }, thoughtSignature: 'skip_thought_signature_validator' },
        ],
      });
    });
  });
});

describe('toGeminiContents', () => {
  it('merges tool results and the next prompt into one user turn', () => {
    const contents = toGeminiContents(
      [
        { role: 'user', parts: [{ type: 'text', text: 'Draw' }] },
        { role: 'assistant', parts: [{ type: 'tool-call', id: 'upmade-call-1', name: 'draw', input: '{"a":1}' }] },
        { role: 'tool', parts: [{ type: 'tool-result', toolCallId: 'upmade-call-1', name: 'draw', output: '"done"' }] },
        { role: 'user', parts: [{ type: 'text', text: 'Again' }] },
      ],
      'model-a',
    );
    expect(contents.map(c => c.role)).toEqual(['user', 'model', 'user']);
    expect(contents[1].parts[0]).toEqual({
      functionCall: { name: 'draw', args: { a: 1 } },
      thoughtSignature: 'skip_thought_signature_validator',
    });
    expect(contents[2].parts).toEqual([
      { functionResponse: { name: 'draw', response: { result: 'done' } } },
      { text: 'Again' },
    ]);
  });

  it("sends Gemini's own call IDs back, and failed results under error", () => {
    const contents = toGeminiContents(
      [
        { role: 'assistant', parts: [{ type: 'tool-call', id: 'call-7', name: 'draw', input: 'not json' }] },
        {
          role: 'tool',
          parts: [{ type: 'tool-result', toolCallId: 'call-7', name: 'draw', output: 'Unknown shape.', isError: true }],
        },
      ],
      'model-a',
    );
    expect(contents).toEqual([
      {
        role: 'model',
        parts: [
          {
            functionCall: { id: 'call-7', name: 'draw', args: {} },
            thoughtSignature: 'skip_thought_signature_validator',
          },
        ],
      },
      {
        role: 'user',
        parts: [
          { functionResponse: { id: 'call-7', name: 'draw', response: { error: { result: 'Unknown shape.' } } } },
        ],
      },
    ]);
  });

  it("uses each call's own signature for the same model, and the skip signature only on the first call", () => {
    const call = (id: string, signature?: string, signedBy = 'model-a') => ({
      type: 'tool-call' as const,
      id,
      name: 'draw',
      input: {},
      ...(signature ? { providerData: { gemini: { thoughtSignature: signature, model: signedBy } } } : {}),
    });
    // A stopped answer: calls without the message's providerData.
    const [sameModel] = toGeminiContents([{ role: 'assistant', parts: [call('c1', 'sig-1'), call('c2')] }], 'model-a');
    expect(sameModel.parts).toEqual([
      { functionCall: { id: 'c1', name: 'draw', args: {} }, thoughtSignature: 'sig-1' },
      { functionCall: { id: 'c2', name: 'draw', args: {} } },
    ]);

    const [otherModel] = toGeminiContents(
      [{ role: 'assistant', parts: [call('c1', 'sig-1', 'model-b'), call('c2', 'sig-2')] }],
      'model-a',
    );
    expect(otherModel.parts).toEqual([
      { functionCall: { id: 'c1', name: 'draw', args: {} }, thoughtSignature: 'skip_thought_signature_validator' },
      { functionCall: { id: 'c2', name: 'draw', args: {} }, thoughtSignature: 'sig-2' },
    ]);

    // A signature that is not a string is not a signature.
    const forged = { ...call('c1'), providerData: { gemini: { thoughtSignature: { x: 1 }, model: 'model-a' } } };
    expect(toGeminiContents([{ role: 'assistant', parts: [forged] }], 'model-a')[0].parts[0]).toEqual({
      functionCall: { id: 'c1', name: 'draw', args: {} },
      thoughtSignature: 'skip_thought_signature_validator',
    });
  });

  it("reuses Gemini's own parts only for the model that wrote them", () => {
    const message: UpmadeChatMessage = {
      role: 'assistant',
      parts: [{ type: 'text', text: 'Done.' }],
      providerData: {
        gemini: {
          parts: [{ text: 'Thinking', thought: true, thoughtSignature: 's' }, { text: 'Done.' }],
          model: 'model-a',
        },
      },
    };
    expect(toGeminiContents([message], 'model-a')[0].parts).toEqual([
      { text: 'Thinking', thought: true, thoughtSignature: 's' },
      { text: 'Done.' },
    ]);
    expect(toGeminiContents([message], 'model-b')[0].parts).toEqual([{ text: 'Done.' }]);
    // Only for assistant messages.
    expect(toGeminiContents([{ ...message, role: 'user' }], 'model-a')[0].parts).toEqual([{ text: 'Done.' }]);
  });

  it('passes only known fields of reused parts: no files or other data for Google to read', () => {
    const message: UpmadeChatMessage = {
      role: 'assistant',
      parts: [{ type: 'text', text: 'Fallback' }],
      providerData: {
        gemini: {
          model: 'model-a',
          parts: [
            { text: 'Look', fileData: { fileUri: 'gs://private/file.pdf', mimeType: 'application/pdf' }, extra: 1 },
            { inlineData: { mimeType: 'application/pdf', data: 'JVBERi0=' }, thoughtSignature: 'orphan' },
            { fileData: { fileUri: 'https://internal.test/secret' } },
            {
              functionCall: { id: 'c1', name: 'draw', args: { x: 1 }, extra: true },
              thoughtSignature: 'sig',
              videoMetadata: {},
            },
            { functionCall: { name: 'draw', args: 'not an object', id: 5 } },
            { functionResponse: { id: 'c1', name: 'draw', response: { ok: true }, scheduling: 'x' } },
            { functionResponse: { name: 'draw', response: ['not', 'an', 'object'] } },
            { functionCall: { args: {} } },
            { text: 42, thought: 'yes', thoughtSignature: 7 },
            'text',
            null,
            ['text'],
          ],
        },
      },
    };
    expect(toGeminiContents([message], 'model-a')[0].parts).toEqual([
      { text: 'Look' },
      { functionCall: { id: 'c1', name: 'draw', args: { x: 1 } }, thoughtSignature: 'sig' },
      { functionCall: { name: 'draw' } },
      { functionResponse: { id: 'c1', name: 'draw', response: { ok: true } } },
      { functionResponse: { name: 'draw' } },
    ]);
  });

  it('converts the parts of the message when no reused part is valid', () => {
    const withParts = (parts: unknown): UpmadeChatMessage => ({
      role: 'assistant',
      parts: [{ type: 'tool-call', id: 'c1', name: 'draw', input: { x: 1 } }],
      providerData: { gemini: { parts, model: 'model-a' } },
    });
    const converted = [
      {
        functionCall: { id: 'c1', name: 'draw', args: { x: 1 } },
        thoughtSignature: 'skip_thought_signature_validator',
      },
    ];
    for (const parts of [[{ fileData: { fileUri: 'gs://x' } }, 5], [], 'parts', { 0: { text: 'x' } }, undefined]) {
      expect(toGeminiContents([withParts(parts)], 'model-a')[0].parts).toEqual(converted);
    }
    const notAnObject: UpmadeChatMessage = { ...withParts([]), providerData: { gemini: 'model-a' } };
    expect(toGeminiContents([notAnObject], 'model-a')[0].parts).toEqual(converted);
  });

  it('sends supported images as data, image URLs as text and drops other media', () => {
    const [content] = toGeminiContents(
      [
        {
          role: 'user',
          parts: [
            { type: 'text', text: 'Like these' },
            { type: 'image', mediaType: 'image/png', data: 'iVBORw0=' },
            { type: 'image', mediaType: 'image/jpeg', url: 'https://example.test/a.jpg' },
            { type: 'image', mediaType: 'application/pdf', data: 'JVBERi0=' },
            { type: 'image', mediaType: 'image/png', url: 'gs://bucket/a.png' },
            { type: 'image', mediaType: 'image/svg+xml', url: 'https://example.test/a.svg' },
            { type: 'image', mediaType: 'image/png' },
          ],
        },
      ],
      'model-a',
    );
    expect(content.parts).toEqual([
      { text: 'Like these' },
      { inlineData: { mimeType: 'image/png', data: 'iVBORw0=' } },
      { text: 'Image: https://example.test/a.jpg' },
    ]);
  });

  it('drops unknown and empty parts, and messages left without parts', () => {
    const contents = toGeminiContents(
      [
        { role: 'user', parts: [{ type: 'text', text: 'Hi' }] },
        {
          role: 'assistant',
          parts: [{ type: 'text', text: '' }, { type: 'audio', data: 'x' } as unknown as UpmadeChatMessage['parts'][0]],
        },
        { role: 'user', parts: [{ type: 'text', text: 'Hello?' }] },
      ],
      'model-a',
    );
    expect(contents).toEqual([{ role: 'user', parts: [{ text: 'Hi' }, { text: 'Hello?' }] }]);
  });
});
