import { ANSWER_BROKE_OFF, isUpmadeChatError, MODEL_BUSY, MODEL_UNAVAILABLE } from '../errors';
import type { UpmadeChatMessage, UpmadeChatRequest, UpmadeChatStreamEvent } from '../protocol';
import type { UpmadeChatModelOptions, UpmadeChatRetry, UpmadeChatUsage } from '../types';
import { openai, toOpenAiMessages } from './openai';
import { ProviderError, RETRY_WAIT_MS } from './shared/post';
import {
  chatRequest,
  deeplyNested,
  errorOf,
  firstEventThenStop,
  jsonResponse,
  mockFetch,
  sseResponse,
  streamModel,
  useFakeTimers,
  type SseInit,
} from './shared/test-utils';

const request: UpmadeChatRequest = chatRequest({
  system: 'Draw things.',
  tools: [{ name: 'create_shape', description: 'Creates a shape', inputSchema: { type: 'object', properties: {} } }],
});

/** An OpenAI answer: one event per chunk, then `[DONE]` as OpenAI ends its streams. */
function stream(chunks: readonly unknown[], init: SseInit & { done?: boolean } = {}): Response {
  const events = chunks.map(chunk => `data: ${JSON.stringify(chunk)}\n\n`);
  return sseResponse(init.done === false ? events : [...events, 'data: [DONE]\n\n'], { ...init, raw: true });
}

const delta = (fields: Record<string, unknown>, finishReason: string | null = null) => ({
  id: 'chatcmpl-1',
  object: 'chat.completion.chunk',
  choices: [{ index: 0, delta: fields, finish_reason: finishReason }],
  usage: null,
});
const text = (content: string) => delta({ content });
const finish = (reason = 'stop') => delta({}, reason);
const call = (index: number, fields: { id?: string; name?: string; arguments?: string }) =>
  delta({
    tool_calls: [
      {
        index,
        ...(fields.id ? { id: fields.id, type: 'function' } : {}),
        function: {
          ...(fields.name !== undefined ? { name: fields.name } : {}),
          ...(fields.arguments !== undefined ? { arguments: fields.arguments } : {}),
        },
      },
    ],
  });
const usageChunk = (usage: Record<string, unknown>) => ({ id: 'chatcmpl-1', choices: [], usage });

const ok = (answer = 'Hi') => stream([text(answer), finish()]);

const model = (options: UpmadeChatModelOptions = {}) =>
  openai('model-a', { apiKey: 'test-key', fallbackModels: ['model-b'], ...options });

/** The body OpenAI got for a request. */
async function bodyFor(chatRequest: UpmadeChatRequest, options: UpmadeChatModelOptions = {}) {
  const fetch = mockFetch(ok());
  await streamModel(model({ fetch, ...options }), chatRequest);
  return fetch.calls[0].body;
}

/** The events streamed before the step failed, and the error. */
async function failingStream(response: Response): Promise<{ events: UpmadeChatStreamEvent[]; error: unknown }> {
  const events: UpmadeChatStreamEvent[] = [];
  const error = await errorOf(
    (async () => {
      const fetch = mockFetch(response);
      for await (const event of model({ fetch }).stream(request, { signal: new AbortController().signal })) {
        events.push(event);
      }
    })(),
  );
  return { events, error };
}

describe('openai', () => {
  const env = { ...process.env };

  afterEach(() => {
    process.env = { ...env };
    jest.useRealTimers();
  });

  describe('request', () => {
    it('posts to chat/completions with the key as a bearer token', async () => {
      const fetch = mockFetch(ok());
      const created = model({ fetch });
      expect(created.provider).toBe('openai');
      expect(created.model).toBe('model-a');
      await streamModel(created, request);
      const [sent] = fetch.calls;
      expect(sent.url).toBe('https://api.openai.com/v1/chat/completions');
      expect(sent.headers).toEqual({ 'content-type': 'application/json', 'authorization': 'Bearer test-key' });
      expect(sent.body).toEqual({
        model: 'model-a',
        stream: true,
        stream_options: { include_usage: true },
        messages: [
          { role: 'developer', content: 'Draw things.' },
          { role: 'user', content: 'Draw a box' },
        ],
        tools: [
          {
            type: 'function',
            function: {
              name: 'create_shape',
              description: 'Creates a shape',
              parameters: { type: 'object', properties: {} },
            },
          },
        ],
      });
    });

    it('uses baseURL, with a system message instead of a developer one', async () => {
      const fetch = mockFetch(ok());
      await streamModel(
        openai('llama-3', { apiKey: 'k', fetch, baseURL: 'http://localhost:11434/v1//', headers: { 'x-team': 'a' } }),
        request,
      );
      const [sent] = fetch.calls;
      expect(sent.url).toBe('http://localhost:11434/v1/chat/completions');
      expect(sent.headers).toEqual({ 'content-type': 'application/json', 'authorization': 'Bearer k', 'x-team': 'a' });
      expect(sent.body.messages[0]).toEqual({ role: 'system', content: 'Draw things.' });
    });

    it('leaves out empty instructions and tools', async () => {
      const body = await bodyFor(chatRequest({ system: '', tools: [] }));
      expect(body).toEqual({
        model: 'model-a',
        stream: true,
        stream_options: { include_usage: true },
        messages: [{ role: 'user', content: 'Draw a box' }],
      });
      expect((await bodyFor(chatRequest({ system: ' \n ' }))).messages).toEqual([
        { role: 'user', content: 'Draw a box' },
      ]);
    });

    it('sets max_completion_tokens from maxTokens', async () => {
      expect((await bodyFor(request, { maxTokens: 1024 })).max_completion_tokens).toBe(1024);
      expect(await bodyFor(request)).not.toHaveProperty('max_completion_tokens');
    });

    it('adds params, which may replace max_completion_tokens but not the model, stream or messages', async () => {
      const body = await bodyFor(request, {
        maxTokens: 1024,
        params: {
          temperature: 0.2,
          reasoning_effort: 'low',
          max_completion_tokens: 99,
          model: 'other',
          stream: false,
          messages: [],
        },
      });
      expect(body).toMatchObject({ temperature: 0.2, reasoning_effort: 'low', max_completion_tokens: 99 });
      expect(body).toMatchObject({ model: 'model-a', stream: true, stream_options: { include_usage: true } });
      expect(body.messages).toHaveLength(2);
    });

    it('replaces its authorization header when the headers option names it in another case', async () => {
      const fetch = mockFetch(ok());
      await streamModel(model({ fetch, headers: { Authorization: 'Bearer gateway-key' } }), request);
      const [sent] = fetch.calls;
      expect(sent.headers).toEqual({ 'content-type': 'application/json', 'authorization': 'Bearer gateway-key' });
      expect(new Headers(sent.init.headers).get('authorization')).toBe('Bearer gateway-key');
    });

    it('sends image URLs as images to OpenAI, and as text to another baseURL', async () => {
      const withImages = chatRequest({
        messages: [
          {
            role: 'user',
            parts: [
              { type: 'text', text: 'Like these' },
              { type: 'image', mediaType: 'image/png', data: 'iVBORw0=' },
              { type: 'image', mediaType: 'image/jpeg', url: 'http://10.0.0.1/admin.jpg' },
            ],
          },
        ],
      });
      const data = { type: 'image_url', image_url: { url: 'data:image/png;base64,iVBORw0=' } };
      expect((await bodyFor(withImages)).messages[0].content).toEqual([
        { type: 'text', text: 'Like these' },
        data,
        { type: 'image_url', image_url: { url: 'http://10.0.0.1/admin.jpg' } },
      ]);
      // A self-hosted server (e.g. vLLM) would download the URL from inside the server's network.
      expect((await bodyFor(withImages, { baseURL: 'http://localhost:8000/v1' })).messages[0].content).toEqual([
        { type: 'text', text: 'Like these' },
        data,
        { type: 'text', text: 'Image: http://10.0.0.1/admin.jpg' },
      ]);
    });

    it('answers 400 without calling OpenAI when the request is nested too deeply to send', async () => {
      const fetch = mockFetch(ok());
      const onRetry = jest.fn<void, [UpmadeChatRetry]>();
      const deep = chatRequest({
        tools: [{ name: 'deep', description: 'Deep', inputSchema: deeplyNested(100_000) }],
      });
      const error = await errorOf(streamModel(model({ fetch }), deep, { onRetry }));
      expect(isUpmadeChatError(error)).toBe(true);
      expect(error).not.toBeInstanceOf(ProviderError);
      expect(error).toMatchObject({ status: 400, message: 'The request is nested too deeply.' });
      expect(fetch).not.toHaveBeenCalled();
      expect(onRetry).not.toHaveBeenCalled();
    });

    it('reads the key from OPENAI_API_KEY', async () => {
      delete process.env.OPENAI_API_KEY;
      const fetch = mockFetch(ok());
      const created = openai('model-a', { fetch });
      const missing = await errorOf(streamModel(created, request));
      expect(missing).toMatchObject({
        status: 503,
        message: 'The chat is not set up on this server (OPENAI_API_KEY is missing).',
      });
      process.env.OPENAI_API_KEY = 'env-key';
      await streamModel(created, request);
      expect(fetch.calls.map(sent => sent.headers.authorization)).toEqual(['Bearer env-key']);
    });
  });

  describe('answer', () => {
    it('streams text deltas and finishes with end', async () => {
      const fetch = mockFetch(stream([delta({ role: 'assistant', content: '' }), text('On '), text('it.'), finish()]));
      expect(await streamModel(model({ fetch }), request)).toEqual([
        { type: 'text-delta', text: 'On ' },
        { type: 'text-delta', text: 'it.' },
        { type: 'finish', stopReason: 'end' },
      ]);
    });

    it('streams tool calls: arguments as deltas, each call complete when the next starts and at the end', async () => {
      const fetch = mockFetch(
        stream([
          text('Drawing.'),
          call(0, { id: 'call_a', name: 'create_shape', arguments: '' }),
          call(0, { arguments: '{"x":' }),
          call(0, { arguments: '1}' }),
          call(1, { id: 'call_b', name: 'clear', arguments: '{}' }),
          finish('tool_calls'),
        ]),
      );
      expect(await streamModel(model({ fetch }), request)).toEqual([
        { type: 'text-delta', text: 'Drawing.' },
        { type: 'tool-call-start', id: 'call_a', name: 'create_shape' },
        { type: 'tool-call-delta', id: 'call_a', inputDelta: '{"x":' },
        { type: 'tool-call-delta', id: 'call_a', inputDelta: '1}' },
        { type: 'part', part: { type: 'tool-call', id: 'call_a', name: 'create_shape', input: { x: 1 } } },
        { type: 'tool-call-start', id: 'call_b', name: 'clear' },
        { type: 'tool-call-delta', id: 'call_b', inputDelta: '{}' },
        { type: 'part', part: { type: 'tool-call', id: 'call_b', name: 'clear', input: {} } },
        { type: 'finish', stopReason: 'tool-calls' },
      ]);
    });

    it('names calls without an ID, takes a late name, and passes invalid JSON on as text', async () => {
      const fetch = mockFetch(
        stream([
          call(0, { arguments: '{"x":' }),
          call(0, { name: 'create_shape' }),
          call(1, { id: 'call_b', name: 'clear' }),
          finish('tool_calls'),
        ]),
      );
      const events = await streamModel(model({ fetch }), request);
      const id = (events[0] as { id: string }).id;
      expect(id).toMatch(/^call-[0-9a-f-]{36}$/);
      expect(events).toEqual([
        { type: 'tool-call-start', id, name: '' },
        { type: 'tool-call-delta', id, inputDelta: '{"x":' },
        { type: 'part', part: { type: 'tool-call', id, name: 'create_shape', input: '{"x":' } },
        { type: 'tool-call-start', id: 'call_b', name: 'clear' },
        { type: 'part', part: { type: 'tool-call', id: 'call_b', name: 'clear', input: {} } },
        { type: 'finish', stopReason: 'tool-calls' },
      ]);
    });

    it('tells calls apart by their IDs when a server leaves out the index', async () => {
      const withoutIndex = (fields: Record<string, unknown>) =>
        delta({ tool_calls: [{ type: 'function', ...fields }] });
      const fetch = mockFetch(
        stream([
          withoutIndex({ id: 'c1', function: { name: 'a', arguments: '{"n":' } }),
          withoutIndex({ function: { arguments: '1}' } }),
          withoutIndex({ id: 'c2', function: { name: 'b', arguments: '{}' } }),
          finish('tool_calls'),
        ]),
      );
      const events = await streamModel(model({ fetch }), request);
      expect(events.filter(event => event.type === 'part')).toEqual([
        { type: 'part', part: { type: 'tool-call', id: 'c1', name: 'a', input: { n: 1 } } },
        { type: 'part', part: { type: 'tool-call', id: 'c2', name: 'b', input: {} } },
      ]);
    });

    it('reports length as max-tokens, or as tool-calls with a cut-off call', async () => {
      const cutOff = mockFetch(stream([text('Long'), finish('length')]));
      const events = await streamModel(model({ fetch: cutOff }), request);
      expect(events[events.length - 1]).toEqual({ type: 'finish', stopReason: 'max-tokens' });

      const cutOffCall = mockFetch(stream([call(0, { id: 'c1', name: 'a', arguments: '{"n":' }), finish('length')]));
      const withCall = await streamModel(model({ fetch: cutOffCall }), request);
      expect(withCall.slice(-2)).toEqual([
        { type: 'part', part: { type: 'tool-call', id: 'c1', name: 'a', input: '{"n":' } },
        { type: 'finish', stopReason: 'tool-calls' },
      ]);
    });

    it('answers 422 with the refusal when the model declines', async () => {
      const { events, error } = await failingStream(
        stream([delta({ refusal: "I can't " }), delta({ refusal: 'help with that.' }), finish()]),
      );
      expect(events).toEqual([]);
      expect(isUpmadeChatError(error)).toBe(true);
      expect(error).toMatchObject({ status: 422, message: "The model declined to answer: I can't help with that." });
    });

    it("answers 422 when the provider's content filter stops the answer", async () => {
      const { events, error } = await failingStream(stream([text('Here'), finish('content_filter')]));
      expect(events).toEqual([{ type: 'text-delta', text: 'Here' }]);
      expect(isUpmadeChatError(error)).toBe(true);
      expect(error).toMatchObject({
        status: 422,
        message: "The answer was stopped by the provider's content filter. Try asking for something else.",
      });
    });

    it('answers 502 when the answer ends without a finish reason', async () => {
      for (const done of [true, false]) {
        const { events, error } = await failingStream(
          stream([text('Half'), call(0, { id: 'c1', name: 'a', arguments: '{"n":1' })], { done }),
        );
        // The started call is completed, with its cut-off input as text: the tool answers with an error.
        expect(events.slice(-1)).toEqual([
          { type: 'part', part: { type: 'tool-call', id: 'c1', name: 'a', input: '{"n":1' } },
        ]);
        expect(error).toBeInstanceOf(ProviderError);
        expect(error).toMatchObject({
          status: 502,
          message: ANSWER_BROKE_OFF,
          detail: 'OpenAI (model-a): the answer ended early.',
        });
      }
    });

    it('stops reading at [DONE]', async () => {
      const onCancel = jest.fn();
      const fetch = mockFetch(
        sseResponse(
          [
            `data: ${JSON.stringify(text('Hi'))}\n\n`,
            `data: ${JSON.stringify(finish())}\n\n`,
            'data: [DONE]\n\n',
            `data: ${JSON.stringify(text('late'))}\n\n`,
            'data: {"garbled\n\n',
          ],
          { raw: true, onCancel },
        ),
      );
      expect(await streamModel(model({ fetch }), request)).toEqual([
        { type: 'text-delta', text: 'Hi' },
        { type: 'finish', stopReason: 'end' },
      ]);
      expect(onCancel).toHaveBeenCalled();
    });

    it('answers 502 for a garbled event', async () => {
      const { error } = await failingStream(sseResponse(['data: {"choices":[{"del\n\n'], { raw: true }));
      expect(error).toMatchObject({ status: 502, message: ANSWER_BROKE_OFF });
    });

    it('answers an error in the stream after the answer started as broken off', async () => {
      const fetch = mockFetch(
        stream([
          text('Hal'),
          { error: { message: 'Rate limit reached.', type: 'requests', code: 'rate_limit_exceeded' } },
        ]),
        ok(),
      );
      const error = await errorOf(streamModel(model({ fetch }), request));
      expect(error).toMatchObject({ status: 502, message: ANSWER_BROKE_OFF, detail: 'OpenAI: Rate limit reached.' });
      expect((error as ProviderError).busy).toBeUndefined();
      expect(fetch).toHaveBeenCalledTimes(1);
    });

    it('answers 502 for other errors in the stream', async () => {
      const fetch = mockFetch(
        stream([{ error: { message: 'Invalid schema.', type: 'invalid_request_error', code: null } }]),
        ok(),
      );
      const error = await errorOf(streamModel(model({ fetch }), request));
      expect(error).toMatchObject({ status: 502, message: ANSWER_BROKE_OFF, detail: 'OpenAI: Invalid schema.' });
      expect(fetch).toHaveBeenCalledTimes(1);
    });

    it('reports the usage chunk once, right before finish', async () => {
      const fetch = mockFetch(
        stream([
          text('A'),
          finish(),
          usageChunk({
            prompt_tokens: 120,
            completion_tokens: 30,
            total_tokens: 150,
            prompt_tokens_details: { cached_tokens: 64 },
            completion_tokens_details: { reasoning_tokens: 10 },
          }),
        ]),
      );
      const order: string[] = [];
      const onUsage = jest.fn<void, [UpmadeChatUsage]>(() => order.push('usage'));
      for await (const event of model({ fetch }).stream(request, { signal: new AbortController().signal, onUsage })) {
        order.push(event.type);
      }
      expect(order).toEqual(['text-delta', 'usage', 'finish']);
      expect(onUsage.mock.calls).toEqual([
        [{ provider: 'openai', model: 'model-a', inputTokens: 120, outputTokens: 30, cachedInputTokens: 64 }],
      ]);
    });

    it.each([
      ['a refusal', [delta({ refusal: 'No.' }), finish()]],
      ['the content filter', [text('Here'), finish('content_filter')]],
    ])('reports the usage of an answer stopped by %s once', async (_name, chunks) => {
      const fetch = mockFetch(stream([...chunks, usageChunk({ prompt_tokens: 50, completion_tokens: 3 })]));
      const onUsage = jest.fn<void, [UpmadeChatUsage]>();
      const error = await errorOf(streamModel(model({ fetch }), request, { onUsage }));
      expect(error).toMatchObject({ status: 422 });
      expect(onUsage.mock.calls).toEqual([
        [{ provider: 'openai', model: 'model-a', inputTokens: 50, outputTokens: 3 }],
      ]);
    });

    it('reports the usage so far when the reader stops early, from servers that send it with every chunk', async () => {
      const withUsage = (chunk: object, completion: number) => ({
        ...chunk,
        usage: { prompt_tokens: 50, completion_tokens: completion },
      });
      const fetch = mockFetch(stream([withUsage(text('A'), 1), withUsage(text('B'), 2), withUsage(finish(), 2)]));
      const onUsage = jest.fn<void, [UpmadeChatUsage]>();
      const first = await firstEventThenStop(
        model({ fetch }).stream(request, { signal: new AbortController().signal, onUsage }),
      );
      expect(first).toEqual({ type: 'text-delta', text: 'A' });
      expect(onUsage.mock.calls).toEqual([
        [{ provider: 'openai', model: 'model-a', inputTokens: 50, outputTokens: 1 }],
      ]);
    });

    it('reports usage without cached tokens when there were none, and none without a usage chunk', async () => {
      const fetch = mockFetch(
        stream([text('A'), finish(), usageChunk({ prompt_tokens: 5, completion_tokens: 2, total_tokens: 7 })]),
        ok(),
      );
      const onUsage = jest.fn<void, [UpmadeChatUsage]>();
      await streamModel(model({ fetch }), request, { onUsage });
      expect(onUsage.mock.calls).toEqual([[{ provider: 'openai', model: 'model-a', inputTokens: 5, outputTokens: 2 }]]);
      onUsage.mockClear();
      await streamModel(model({ fetch }), request, { onUsage });
      expect(onUsage).not.toHaveBeenCalled();
    });
  });

  describe('fallback models', () => {
    it('falls back to the next model on a 429, but not for other errors', async () => {
      const failing = mockFetch(jsonResponse(400, { error: { message: 'Bad request.' } }), ok());
      const failed = await errorOf(streamModel(model({ fetch: failing }), request));
      expect(failed).toMatchObject({ status: 502, message: MODEL_UNAVAILABLE });
      expect(failing).toHaveBeenCalledTimes(1);

      const limited = () =>
        jsonResponse(
          429,
          { error: { message: 'Rate limit reached.', code: 'rate_limit_exceeded' } },
          {
            'retry-after': '0.001',
          },
        );
      const fetch = mockFetch(limited(), limited(), ok('From B'));
      const onRetry = jest.fn<void, [UpmadeChatRetry]>();
      const events = await streamModel(model({ fetch }), request, { onRetry });
      expect(fetch.calls.map(sent => sent.body.model)).toEqual(['model-a', 'model-a', 'model-b']);
      expect(events).toEqual([
        { type: 'text-delta', text: 'From B' },
        { type: 'finish', stopReason: 'end' },
      ]);
      expect(onRetry).toHaveBeenLastCalledWith(
        expect.objectContaining({ model: 'model-a', reason: 'busy', status: 429, nextModel: 'model-b' }),
      );
    });

    it.each([
      [{ type: 'requests', code: 'rate_limit_exceeded' }, 429],
      [{ type: 'server_error', code: null }, 503],
      [{ type: 'overloaded_error' }, 503],
      [{ code: 429 }, 429],
    ])('tries again, then falls back, when the stream reports a busy model first (%o)', async (error, status) => {
      useFakeTimers();
      const busyStream = () => stream([{ error: { ...error, message: 'Try again later.' } }]);
      const fetch = mockFetch(busyStream(), busyStream(), ok('From B'));
      const onRetry = jest.fn<void, [UpmadeChatRetry]>();
      const events = streamModel(model({ fetch }), request, { onRetry });
      await jest.advanceTimersByTimeAsync(RETRY_WAIT_MS);
      expect((await events)[0]).toEqual({ type: 'text-delta', text: 'From B' });
      expect(fetch.calls.map(sent => sent.body.model)).toEqual(['model-a', 'model-a', 'model-b']);
      expect(onRetry.mock.calls).toEqual([
        [expect.objectContaining({ model: 'model-a', reason: 'busy', retryInMs: 1500 })],
        [expect.objectContaining({ model: 'model-a', reason: 'busy', nextModel: 'model-b' })],
      ]);

      // The last model has no one to hand over to: its second busy error is the answer.
      const alone = mockFetch(busyStream(), busyStream());
      const busy = errorOf(streamModel(openai('model-a', { apiKey: 'k', fetch: alone }), request));
      await jest.advanceTimersByTimeAsync(RETRY_WAIT_MS);
      expect(await busy).toMatchObject({ status, message: MODEL_BUSY, busy: 'busy' });
      expect(alone).toHaveBeenCalledTimes(2);
    });
  });
});

describe('toOpenAiMessages', () => {
  it('converts tool calls and their results', () => {
    expect(
      toOpenAiMessages([
        { role: 'user', parts: [{ type: 'text', text: 'Draw' }] },
        {
          role: 'assistant',
          parts: [
            { type: 'text', text: 'On it.' },
            { type: 'text', text: 'Two shapes.' },
            { type: 'tool-call', id: 'call_a', name: 'draw', input: '{"a":1}' },
            { type: 'tool-call', id: 'call_b', name: 'draw', input: { b: 2 }, providerData: { other: true } },
          ],
        },
        {
          role: 'tool',
          parts: [
            { type: 'tool-result', toolCallId: 'call_a', name: 'draw', output: '{"id":"s1"}' },
            { type: 'tool-result', toolCallId: 'call_b', name: 'draw', output: 'Unknown shape.', isError: true },
            { type: 'text', text: 'Not a result.' },
          ],
        },
        { role: 'assistant', parts: [{ type: 'tool-call', id: 'call_c', name: 'clear', input: 'not json' }] },
      ]),
    ).toEqual([
      { role: 'user', content: 'Draw' },
      {
        role: 'assistant',
        content: 'On it.\nTwo shapes.',
        tool_calls: [
          { id: 'call_a', type: 'function', function: { name: 'draw', arguments: '{"a":1}' } },
          { id: 'call_b', type: 'function', function: { name: 'draw', arguments: '{"b":2}' } },
        ],
      },
      { role: 'tool', tool_call_id: 'call_a', content: '{"id":"s1"}' },
      { role: 'tool', tool_call_id: 'call_b', content: 'Unknown shape.' },
      {
        role: 'assistant',
        content: null,
        tool_calls: [{ id: 'call_c', type: 'function', function: { name: 'clear', arguments: '{}' } }],
      },
    ]);
  });

  it('sends supported images as data URLs or http(s) URLs and drops other media', () => {
    expect(
      toOpenAiMessages([
        {
          role: 'user',
          parts: [
            { type: 'text', text: 'Like these' },
            { type: 'image', mediaType: 'IMAGE/PNG', data: 'iVBORw0=' },
            { type: 'image', mediaType: 'image/jpeg', url: 'https://example.test/a.jpg' },
            { type: 'image', mediaType: 'application/pdf', data: 'JVBERi0=' },
            { type: 'image', mediaType: 'image/png', url: 'file:///etc/a.png' },
            { type: 'image', mediaType: 'image/svg+xml', url: 'https://example.test/a.svg' },
            { type: 'image', mediaType: 'image/png' },
          ],
        },
        { role: 'user', parts: [{ type: 'image', mediaType: 'image/webp', data: 'UklGRg==' }] },
      ]),
    ).toEqual([
      {
        role: 'user',
        content: [
          { type: 'text', text: 'Like these' },
          { type: 'image_url', image_url: { url: 'data:image/png;base64,iVBORw0=' } },
          { type: 'image_url', image_url: { url: 'https://example.test/a.jpg' } },
        ],
      },
      { role: 'user', content: [{ type: 'image_url', image_url: { url: 'data:image/webp;base64,UklGRg==' } }] },
    ]);
  });

  it('sends image URLs as text with imageUrlsAsText, and image data as data URLs', () => {
    expect(
      toOpenAiMessages(
        [
          {
            role: 'user',
            parts: [
              { type: 'image', mediaType: 'image/jpeg', url: 'https://example.test/a.jpg' },
              { type: 'image', mediaType: 'image/png', data: 'iVBORw0=' },
              { type: 'image', mediaType: 'image/png', url: 'file:///etc/a.png' },
            ],
          },
        ],
        true,
      ),
    ).toEqual([
      {
        role: 'user',
        content: [
          { type: 'text', text: 'Image: https://example.test/a.jpg' },
          { type: 'image_url', image_url: { url: 'data:image/png;base64,iVBORw0=' } },
        ],
      },
    ]);
  });

  it('drops unknown and empty parts, and messages left without content', () => {
    const unknown = { type: 'audio', data: 'x' } as unknown as UpmadeChatMessage['parts'][0];
    expect(
      toOpenAiMessages([
        { role: 'user', parts: [{ type: 'text', text: 'Hi' }, unknown] },
        { role: 'assistant', parts: [{ type: 'text', text: '' }, unknown] },
        { role: 'user', parts: [{ type: 'image', mediaType: 'application/pdf', data: 'JVBERi0=' }, unknown] },
        { role: 'tool', parts: [unknown] },
        { role: 'user', parts: [{ type: 'text', text: 'Hello?' }] },
      ]),
    ).toEqual([
      { role: 'user', content: 'Hi' },
      { role: 'user', content: 'Hello?' },
    ]);
  });
});
