import { ANSWER_BROKE_OFF, MODEL_BUSY, MODEL_UNAVAILABLE, UpmadeChatError } from '../errors';
import type { UpmadeChatMessage, UpmadeChatPart, UpmadeChatRequest, UpmadeChatStreamEvent } from '../protocol';
import type { UpmadeChatModel, UpmadeChatModelOptions, UpmadeChatRetry, UpmadeChatUsage } from '../types';
import { anthropic, toAnthropicMessages } from './anthropic';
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

// Claude's stream events.
const messageStart = (usage: Record<string, number> = { input_tokens: 10, output_tokens: 1 }) => ({
  type: 'message_start',
  message: { id: 'msg_1', type: 'message', role: 'assistant', content: [], stop_reason: null, usage },
});
const textBlock = (index: number, ...texts: string[]) => [
  { type: 'content_block_start', index, content_block: { type: 'text', text: '' } },
  ...texts.map(text => ({ type: 'content_block_delta', index, delta: { type: 'text_delta', text } })),
  { type: 'content_block_stop', index },
];
const thinkingBlock = (index: number, thinking: string, signature: string) => [
  { type: 'content_block_start', index, content_block: { type: 'thinking', thinking: '', signature: '' } },
  { type: 'content_block_delta', index, delta: { type: 'thinking_delta', thinking } },
  { type: 'content_block_delta', index, delta: { type: 'signature_delta', signature } },
  { type: 'content_block_stop', index },
];
const redactedBlock = (index: number, data: string) => [
  { type: 'content_block_start', index, content_block: { type: 'redacted_thinking', data } },
  { type: 'content_block_stop', index },
];
const toolBlock = (index: number, id: string, name: string, ...json: string[]) => [
  { type: 'content_block_start', index, content_block: { type: 'tool_use', id, name, input: {} } },
  ...json.map(partial_json => ({
    type: 'content_block_delta',
    index,
    delta: { type: 'input_json_delta', partial_json },
  })),
  { type: 'content_block_stop', index },
];
const messageEnd = (
  stopReason = 'end_turn',
  usage: Record<string, number> = { output_tokens: 5 },
  details?: unknown,
) => [
  {
    type: 'message_delta',
    delta: {
      stop_reason: stopReason,
      stop_sequence: null,
      ...(details !== undefined ? { stop_details: details } : {}),
    },
    usage,
  },
  { type: 'message_stop' },
];
const errorEvent = (type: string, message: string) => ({ type: 'error', error: { type, message } });

/** Claude's streamed answer, from events and lists of events. */
const claude = (...events: unknown[]) => sseResponse(events.flat());
const ok = (text = 'Hi') => claude(messageStart(), textBlock(0, text), messageEnd());

const thinking = (text: string, signature: string) => ({ type: 'thinking', thinking: text, signature });

const model = (options: UpmadeChatModelOptions = {}) =>
  anthropic('model-a', { apiKey: 'test-key', fallbackModels: ['model-b'], ...options });

/** The body Claude got for a request. */
async function bodyFor(request: UpmadeChatRequest, options: UpmadeChatModelOptions = {}) {
  const fetch = mockFetch(ok());
  await streamModel(model({ fetch, ...options }), request);
  return fetch.calls[0].body;
}

/** The events a step streamed before it failed, and the error. */
async function streamUntilError(chatModel: UpmadeChatModel, stepRequest: UpmadeChatRequest = request) {
  const events: UpmadeChatStreamEvent[] = [];
  const error = await errorOf(
    (async () => {
      for await (const event of chatModel.stream(stepRequest, { signal: new AbortController().signal })) {
        events.push(event);
      }
    })(),
  );
  return { events, error };
}

describe('anthropic', () => {
  const env = { ...process.env };

  afterEach(() => {
    process.env = { ...env };
    jest.useRealTimers();
  });

  describe('request', () => {
    it('posts to /v1/messages with the key and the API version, without the browser header', async () => {
      const fetch = mockFetch(ok());
      const created = model({ fetch });
      expect(created.provider).toBe('anthropic');
      expect(created.model).toBe('model-a');
      await streamModel(created, request);
      const [call] = fetch.calls;
      expect(call.url).toBe('https://api.anthropic.com/v1/messages');
      expect(call.headers).toEqual({
        'content-type': 'application/json',
        'x-api-key': 'test-key',
        'anthropic-version': '2026-10-21',
      });
      expect(call.body).toEqual({
        max_tokens: 32000,
        cache_control: { type: 'ephemeral' },
        model: 'model-a',
        stream: true,
        system: 'Draw things.',
        tools: [
          {
            name: 'create_shape',
            description: 'Creates a shape',
            input_schema: { type: 'object', properties: {} },
            eager_input_streaming: true,
          },
        ],
        messages: [{ role: 'user', content: [{ type: 'text', text: 'Draw a box' }] }],
      });
    });

    it('uses baseURL without its trailing slashes', async () => {
      const fetch = mockFetch(ok());
      await streamModel(
        anthropic('model-a', { apiKey: 'k', fetch, baseURL: 'https://gateway.test/anthropic//' }),
        request,
      );
      expect(fetch.calls[0].url).toBe('https://gateway.test/anthropic/v1/messages');
    });

    it('leaves out empty instructions and tools', async () => {
      expect(await bodyFor(chatRequest({ instructions: '', tools: [] }))).toEqual({
        max_tokens: 32000,
        cache_control: { type: 'ephemeral' },
        model: 'model-a',
        stream: true,
        messages: [{ role: 'user', content: [{ type: 'text', text: 'Draw a box' }] }],
      });
      expect(await bodyFor(chatRequest({ instructions: ' \n ' }))).not.toHaveProperty('system');
    });

    it('sets max_tokens from maxTokens', async () => {
      expect((await bodyFor(request, { maxTokens: 1024 })).max_tokens).toBe(1024);
    });

    it('adds params over the defaults, but not over the model, the stream or the conversation', async () => {
      const body = await bodyFor(request, {
        maxTokens: 1024,
        params: {
          max_tokens: 64000,
          cache_control: { type: 'ephemeral', ttl: '1h' },
          thinking: { type: 'adaptive', display: 'summarized' },
          output_config: { effort: 'high' },
          model: 'other-model',
          stream: false,
          messages: [],
        },
      });
      expect(body).toMatchObject({
        max_tokens: 64000,
        cache_control: { type: 'ephemeral', ttl: '1h' },
        thinking: { type: 'adaptive', display: 'summarized' },
        output_config: { effort: 'high' },
        model: 'model-a',
        stream: true,
        messages: [{ role: 'user', content: [{ type: 'text', text: 'Draw a box' }] }],
      });
    });

    it('sends extra headers, which can also replace the API version', async () => {
      const fetch = mockFetch(ok());
      await streamModel(
        model({
          fetch,
          headers: { 'anthropic-beta': 'thinking-binding-controls-2026-08-01', 'anthropic-version': '2027-01-01' },
        }),
        request,
      );
      expect(fetch.calls[0].headers).toEqual({
        'content-type': 'application/json',
        'x-api-key': 'test-key',
        'anthropic-version': '2027-01-01',
        'anthropic-beta': 'thinking-binding-controls-2026-08-01',
      });
    });

    it('replaces its own headers when the headers option names them in another case', async () => {
      const fetch = mockFetch(ok());
      await streamModel(
        model({ fetch, headers: { 'Anthropic-Version': '2027-01-01', 'X-Api-Key': 'gateway-key' } }),
        request,
      );
      const [call] = fetch.calls;
      expect(call.headers).toEqual({
        'content-type': 'application/json',
        'x-api-key': 'gateway-key',
        'anthropic-version': '2027-01-01',
      });
      const sent = new Headers(call.init.headers);
      expect(sent.get('anthropic-version')).toBe('2027-01-01');
      expect(sent.get('x-api-key')).toBe('gateway-key');
    });

    it('sends image URLs as images to Anthropic, and as text to another baseURL', async () => {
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
      const data = { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'iVBORw0=' } };
      expect((await bodyFor(withImages)).messages[0].content).toEqual([
        { type: 'text', text: 'Like these' },
        data,
        { type: 'image', source: { type: 'url', url: 'http://10.0.0.1/admin.jpg' } },
      ]);
      // A gateway could download the URL from inside the server's network.
      expect((await bodyFor(withImages, { baseURL: 'https://gateway.test' })).messages[0].content).toEqual([
        { type: 'text', text: 'Like these' },
        data,
        { type: 'text', text: 'Image: http://10.0.0.1/admin.jpg' },
      ]);
    });

    it('reads the key from ANTHROPIC_API_KEY', async () => {
      delete process.env.ANTHROPIC_API_KEY;
      const fetch = mockFetch(ok());
      const created = anthropic('model-a', { fetch });
      const missing = await errorOf(streamModel(created, request));
      expect(missing).toMatchObject({
        status: 503,
        message: 'The chat is not set up on this server (ANTHROPIC_API_KEY is missing).',
      });
      process.env.ANTHROPIC_API_KEY = 'env-key';
      await streamModel(created, request);
      expect(fetch.calls.map(call => call.headers['x-api-key'])).toEqual(['env-key']);
    });
  });

  describe('answer', () => {
    it('streams text and tool calls as chat events, the thinking before a call with it', async () => {
      const fetch = mockFetch(
        claude(
          messageStart(),
          { type: 'ping' },
          thinkingBlock(0, 'Plan', 'sig-1'),
          textBlock(1, 'On ', 'it.'),
          toolBlock(2, 'toolu_1', 'create_shape', '{"x":', ' 1}'),
          messageEnd('tool_use'),
        ),
      );
      const events = await streamModel(model({ fetch }), request);
      expect(events).toEqual([
        { type: 'text-delta', text: 'On ' },
        { type: 'text-delta', text: 'it.' },
        { type: 'tool-call-start', id: 'toolu_1', name: 'create_shape' },
        { type: 'tool-call-delta', id: 'toolu_1', inputDelta: '{"x":' },
        { type: 'tool-call-delta', id: 'toolu_1', inputDelta: ' 1}' },
        {
          type: 'part',
          part: {
            type: 'tool-call',
            id: 'toolu_1',
            name: 'create_shape',
            input: { x: 1 },
            providerData: { anthropic: { blocks: [thinking('Plan', 'sig-1')], model: 'model-a' } },
          },
        },
        {
          type: 'finish',
          stopReason: 'tool-calls',
          providerData: {
            anthropic: {
              content: [
                thinking('Plan', 'sig-1'),
                { type: 'text', text: 'On it.' },
                { type: 'tool_use', id: 'toolu_1', name: 'create_shape', input: { x: 1 } },
              ],
              model: 'model-a',
            },
          },
        },
      ]);
    });

    it('reads event lines and CRLF line endings', async () => {
      const events = [messageStart(), textBlock(0, 'Hi'), messageEnd()].flat() as { type: string }[];
      const raw = events.map(event => `event: ${event.type}\r\ndata: ${JSON.stringify(event)}\r\n\r\n`);
      const fetch = mockFetch(sseResponse(raw, { raw: true }));
      expect(await streamModel(model({ fetch }), request)).toEqual([
        { type: 'text-delta', text: 'Hi' },
        {
          type: 'finish',
          stopReason: 'end',
          providerData: { anthropic: { content: [{ type: 'text', text: 'Hi' }], model: 'model-a' } },
        },
      ]);
    });

    it('gives calls without input {}, and each call only the thinking since the call before', async () => {
      const fetch = mockFetch(
        claude(
          messageStart(),
          redactedBlock(0, 'opaque'),
          toolBlock(1, 'toolu_1', 'clear'),
          toolBlock(2, 'toolu_2', 'clear', '{}'),
          thinkingBlock(3, '', 'sig-3'),
          toolBlock(4, 'toolu_3', 'clear'),
          messageEnd('tool_use'),
        ),
      );
      const parts = (await streamModel(model({ fetch }), request)).flatMap(event =>
        event.type === 'part' ? [event.part] : [],
      );
      expect(parts).toEqual([
        {
          type: 'tool-call',
          id: 'toolu_1',
          name: 'clear',
          input: {},
          providerData: { anthropic: { blocks: [{ type: 'redacted_thinking', data: 'opaque' }], model: 'model-a' } },
        },
        { type: 'tool-call', id: 'toolu_2', name: 'clear', input: {} },
        {
          type: 'tool-call',
          id: 'toolu_3',
          name: 'clear',
          input: {},
          providerData: { anthropic: { blocks: [thinking('', 'sig-3')], model: 'model-a' } },
        },
      ]);
    });

    it('goes back after a stop with the same blocks as a finished answer', async () => {
      const fetch = mockFetch(
        claude(
          messageStart(),
          thinkingBlock(0, 'First', 'sig-1'),
          textBlock(1, 'On it.'),
          toolBlock(2, 'toolu_1', 'create_shape', '{"x":1}'),
          thinkingBlock(3, 'Second', 'sig-2'),
          toolBlock(4, 'toolu_2', 'create_shape', '{"x":2}'),
          messageEnd('tool_use'),
        ),
      );
      const events = await streamModel(model({ fetch }), request);
      // What the session keeps of an answer the user stopped: the text and the complete calls, no finish data.
      const text = events.map(event => (event.type === 'text-delta' ? event.text : '')).join('');
      const parts: UpmadeChatPart[] = [
        { type: 'text', text },
        ...events.flatMap(event => (event.type === 'part' ? [event.part] : [])),
      ];
      const finish = events[events.length - 1];
      const [rebuilt] = toAnthropicMessages([{ role: 'assistant', parts }], 'model-a');
      expect(finish.type === 'finish' && finish.providerData?.['anthropic']).toEqual({
        content: rebuilt.content,
        model: 'model-a',
      });
      expect(rebuilt.content.map(block => block.type)).toEqual([
        'thinking',
        'text',
        'tool_use',
        'thinking',
        'tool_use',
      ]);
    });

    it('holds a call with invalid input until the stop reason', async () => {
      const cutOff = mockFetch(
        claude(messageStart(), toolBlock(0, 'toolu_1', 'create_shape', '{"x": 1'), messageEnd('max_tokens')),
      );
      expect(await streamModel(model({ fetch: cutOff }), request)).toEqual([
        { type: 'tool-call-start', id: 'toolu_1', name: 'create_shape' },
        { type: 'tool-call-delta', id: 'toolu_1', inputDelta: '{"x": 1' },
        { type: 'part', part: { type: 'tool-call', id: 'toolu_1', name: 'create_shape', input: '{"x": 1' } },
        {
          type: 'finish',
          stopReason: 'max-tokens',
          providerData: {
            anthropic: {
              content: [{ type: 'tool_use', id: 'toolu_1', name: 'create_shape', input: {} }],
              model: 'model-a',
            },
          },
        },
      ]);

      // Or until the next block starts.
      const nextBlock = mockFetch(
        claude(messageStart(), toolBlock(0, 'toolu_1', 'create_shape', 'oops'), textBlock(1, 'Sorry.'), messageEnd()),
      );
      expect((await streamModel(model({ fetch: nextBlock }), request)).map(event => event.type)).toEqual([
        'tool-call-start',
        'tool-call-delta',
        'part',
        'text-delta',
        'finish',
      ]);
    });

    it('answers 422 for a refusal, with its explanation, and drops the held call', async () => {
      const fetch = mockFetch(
        claude(
          messageStart(),
          toolBlock(0, 'toolu_1', 'create_shape', '{}'),
          toolBlock(1, 'toolu_2', 'create_shape', '{"x": '),
          messageEnd(
            'refusal',
            { output_tokens: 3 },
            { type: 'refusal', category: 'cyber', explanation: 'This could harm others.' },
          ),
        ),
      );
      const { events, error } = await streamUntilError(model({ fetch }));
      const calls = events.flatMap(event =>
        event.type === 'part' && event.part.type === 'tool-call' ? [event.part.id] : [],
      );
      expect(calls).toEqual(['toolu_1']);
      expect(error).toBeInstanceOf(UpmadeChatError);
      expect(error).toMatchObject({ status: 422, message: 'The model declined to answer: This could harm others.' });
      expect((error as ProviderError).busy).toBeUndefined();
      expect(fetch).toHaveBeenCalledTimes(1);

      const plain = mockFetch(claude(messageStart(), messageEnd('refusal', {}, null)));
      expect(await errorOf(streamModel(model({ fetch: plain }), request))).toMatchObject({
        status: 422,
        message: 'The model declined to answer. Try asking for something else.',
      });
    });

    it.each([
      ['end_turn', 'end'],
      ['stop_sequence', 'end'],
      ['pause_turn', 'end'],
      ['max_tokens', 'max-tokens'],
      ['model_context_window_exceeded', 'max-tokens'],
      ['tool_use', 'tool-calls'],
    ])('reports the stop reason %s as %s', async (stopReason, expected) => {
      const fetch = mockFetch(claude(messageStart(), textBlock(0, 'Hi'), messageEnd(stopReason)));
      const events = await streamModel(model({ fetch }), request);
      expect(events[events.length - 1]).toMatchObject({ type: 'finish', stopReason: expected });
    });

    it('answers 502 when the answer breaks off, without the call being written', async () => {
      const fetch = mockFetch(
        claude(messageStart(), textBlock(0, 'Half'), toolBlock(1, 'toolu_1', 'create_shape', '{"x":').slice(0, 2)),
      );
      const { events, error } = await streamUntilError(model({ fetch }));
      expect(events).toEqual([
        { type: 'text-delta', text: 'Half' },
        { type: 'tool-call-start', id: 'toolu_1', name: 'create_shape' },
        { type: 'tool-call-delta', id: 'toolu_1', inputDelta: '{"x":' },
      ]);
      expect(error).toBeInstanceOf(ProviderError);
      expect(error).toMatchObject({
        status: 502,
        message: ANSWER_BROKE_OFF,
        detail: 'Claude (model-a): the answer ended early.',
      });

      // A stop without a stop reason broke off too.
      const noReason = mockFetch(claude(messageStart(), textBlock(0, 'Half'), { type: 'message_stop' }));
      expect(await errorOf(streamModel(model({ fetch: noReason }), request))).toMatchObject({
        status: 502,
        message: ANSWER_BROKE_OFF,
      });
    });

    it('answers 502 for a garbled event', async () => {
      const fetch = mockFetch(sseResponse(['data: {"type":"content_block_del\n\n'], { raw: true }));
      expect(await errorOf(streamModel(model({ fetch }), request))).toMatchObject({
        status: 502,
        message: ANSWER_BROKE_OFF,
      });
    });

    it('answers an overload in the stream after the answer started as broken off', async () => {
      const fetch = mockFetch(
        claude(messageStart(), textBlock(0, 'Hal'), errorEvent('overloaded_error', 'Overloaded')),
        ok(),
      );
      const { events, error } = await streamUntilError(model({ fetch }));
      expect(events).toEqual([{ type: 'text-delta', text: 'Hal' }]);
      expect(error).toMatchObject({ status: 502, message: ANSWER_BROKE_OFF, detail: 'Claude: Overloaded' });
      expect((error as ProviderError).busy).toBeUndefined();
      expect(fetch).toHaveBeenCalledTimes(1);
    });

    it('answers 502 for other errors in the stream, also before anything was streamed', async () => {
      const fetch = mockFetch(claude(messageStart(), errorEvent('api_error', 'Internal server error')), ok());
      const error = await errorOf(streamModel(model({ fetch }), request));
      expect(error).toMatchObject({ status: 502, message: ANSWER_BROKE_OFF, detail: 'Claude: Internal server error' });
      expect(fetch).toHaveBeenCalledTimes(1);
    });

    it('reports usage with cache tokens once, right before finish', async () => {
      const fetch = mockFetch(
        claude(
          messageStart({
            input_tokens: 20,
            cache_creation_input_tokens: 100,
            cache_read_input_tokens: 400,
            output_tokens: 1,
          }),
          textBlock(0, 'A', 'B'),
          messageEnd('end_turn', { output_tokens: 42 }),
        ),
      );
      const order: string[] = [];
      const onUsage = jest.fn<void, [UpmadeChatUsage]>(() => order.push('usage'));
      for await (const event of model({ fetch }).stream(request, { signal: new AbortController().signal, onUsage })) {
        order.push(event.type);
      }
      expect(order).toEqual(['text-delta', 'text-delta', 'usage', 'finish']);
      expect(onUsage.mock.calls).toEqual([
        [{ provider: 'anthropic', model: 'model-a', inputTokens: 520, outputTokens: 42, cachedInputTokens: 400 }],
      ]);
    });

    it('reports the usage of a refused answer once', async () => {
      const fetch = mockFetch(
        claude(
          messageStart({ input_tokens: 10, output_tokens: 1 }),
          textBlock(0, 'I'),
          messageEnd('refusal', { output_tokens: 3 }),
        ),
      );
      const onUsage = jest.fn<void, [UpmadeChatUsage]>();
      const error = await errorOf(streamModel(model({ fetch }), request, { onUsage }));
      expect(error).toMatchObject({ status: 422 });
      expect(onUsage.mock.calls).toEqual([
        [{ provider: 'anthropic', model: 'model-a', inputTokens: 10, outputTokens: 3 }],
      ]);
    });

    it('reports the usage counted before an error in the stream', async () => {
      const fetch = mockFetch(
        claude(messageStart({ input_tokens: 10, output_tokens: 1 }), textBlock(0, 'Hal'), errorEvent('api_error', 'x')),
      );
      const onUsage = jest.fn<void, [UpmadeChatUsage]>();
      const error = await errorOf(streamModel(model({ fetch }), request, { onUsage }));
      expect(error).toMatchObject({ status: 502, message: ANSWER_BROKE_OFF });
      expect(onUsage.mock.calls).toEqual([
        [{ provider: 'anthropic', model: 'model-a', inputTokens: 10, outputTokens: 1 }],
      ]);
    });

    it('reports the usage counted so far when the reader stops early, e.g. because the client went away', async () => {
      const fetch = mockFetch(
        claude(
          messageStart({ input_tokens: 10, cache_read_input_tokens: 90, output_tokens: 1 }),
          textBlock(0, 'A', 'B'),
          messageEnd('end_turn', { output_tokens: 42 }),
        ),
      );
      const onUsage = jest.fn<void, [UpmadeChatUsage]>();
      const first = await firstEventThenStop(
        model({ fetch }).stream(request, { signal: new AbortController().signal, onUsage }),
      );
      expect(first).toEqual({ type: 'text-delta', text: 'A' });
      expect(onUsage.mock.calls).toEqual([
        [{ provider: 'anthropic', model: 'model-a', inputTokens: 100, outputTokens: 1, cachedInputTokens: 90 }],
      ]);
    });

    it('takes the cumulative counts of message_delta, and reports nothing without usage', async () => {
      const fetch = mockFetch(
        claude(
          messageStart({ input_tokens: 20, output_tokens: 1 }),
          textBlock(0, 'A'),
          messageEnd('end_turn', { input_tokens: 25, cache_read_input_tokens: 0, output_tokens: 7 }),
        ),
        claude({ type: 'message_start', message: {} }, textBlock(0, 'A'), messageEnd('end_turn', {})),
      );
      const onUsage = jest.fn<void, [UpmadeChatUsage]>();
      await streamModel(model({ fetch }), request, { onUsage });
      expect(onUsage.mock.calls).toEqual([
        [{ provider: 'anthropic', model: 'model-a', inputTokens: 25, outputTokens: 7, cachedInputTokens: 0 }],
      ]);
      onUsage.mockClear();
      await streamModel(model({ fetch }), request, { onUsage });
      expect(onUsage).not.toHaveBeenCalled();
    });
  });

  describe('fallback models', () => {
    const overloaded = (headers: Record<string, string> = {}) =>
      jsonResponse(529, { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }, headers);

    it('falls back to the next model when one is overloaded, but not for other errors', async () => {
      const failed = mockFetch(
        jsonResponse(400, { type: 'error', error: { type: 'invalid_request_error', message: 'Bad request.' } }),
        ok(),
      );
      expect(await errorOf(streamModel(model({ fetch: failed }), request))).toMatchObject({
        status: 502,
        message: MODEL_UNAVAILABLE,
      });
      expect(failed).toHaveBeenCalledTimes(1);

      const fetch = mockFetch(overloaded({ 'retry-after': '0.001' }), overloaded(), ok());
      const onRetry = jest.fn<void, [UpmadeChatRetry]>();
      const events = await streamModel(model({ fetch }), request, { onRetry });
      expect(fetch.calls.map(call => call.body.model)).toEqual(['model-a', 'model-a', 'model-b']);
      expect(events[events.length - 1]).toEqual({
        type: 'finish',
        stopReason: 'end',
        providerData: { anthropic: { content: [{ type: 'text', text: 'Hi' }], model: 'model-b' } },
      });
      expect(onRetry).toHaveBeenLastCalledWith(
        expect.objectContaining({ model: 'model-a', reason: 'busy', status: 529, nextModel: 'model-b' }),
      );
    });

    it.each([
      ['overloaded_error', 503],
      ['rate_limit_error', 429],
    ])('tries again, then falls back, when the stream reports %s before anything else', async (type, status) => {
      useFakeTimers();
      const busyStream = () => claude(messageStart(), errorEvent(type, 'Busy.'));
      const fetch = mockFetch(busyStream(), busyStream(), ok('From B'));
      const onRetry = jest.fn<void, [UpmadeChatRetry]>();
      const events = streamModel(model({ fetch }), request, { onRetry });
      await jest.advanceTimersByTimeAsync(RETRY_WAIT_MS);
      expect((await events)[0]).toEqual({ type: 'text-delta', text: 'From B' });
      expect(fetch.calls.map(call => call.body.model)).toEqual(['model-a', 'model-a', 'model-b']);
      const retry = { model: 'model-a', reason: 'busy', message: `Claude (model-a) reported ${type}: Busy.` };
      expect(onRetry.mock.calls).toEqual([
        [expect.objectContaining({ ...retry, retryInMs: 1500 })],
        [expect.objectContaining({ ...retry, nextModel: 'model-b' })],
      ]);

      // The last model has no one to hand over to: its second busy error is the answer.
      const alone = mockFetch(busyStream(), busyStream());
      const busy = errorOf(streamModel(anthropic('model-a', { apiKey: 'k', fetch: alone }), request));
      await jest.advanceTimersByTimeAsync(RETRY_WAIT_MS);
      expect(await busy).toMatchObject({ status, message: MODEL_BUSY, busy: 'busy' });
      expect(alone).toHaveBeenCalledTimes(2);
    });

    it("sends Claude's blocks back only to the model that wrote them", async () => {
      const messages: UpmadeChatMessage[] = [
        { role: 'user', parts: [{ type: 'text', text: 'Draw' }] },
        {
          role: 'assistant',
          parts: [
            {
              type: 'tool-call',
              id: 'toolu_1',
              name: 'create_shape',
              input: {},
              providerData: { anthropic: { blocks: [thinking('Plan', 'sig-a')], model: 'model-a' } },
            },
          ],
          providerData: {
            anthropic: {
              content: [
                thinking('Plan', 'sig-a'),
                { type: 'tool_use', id: 'toolu_1', name: 'create_shape', input: {} },
              ],
              model: 'model-a',
            },
          },
        },
        {
          role: 'tool',
          parts: [{ type: 'tool-result', toolCallId: 'toolu_1', name: 'create_shape', output: '{"id":"s1"}' }],
        },
      ];
      const fetch = mockFetch(overloaded({ 'retry-after': '0.001' }), overloaded(), ok());
      await streamModel(model({ fetch }), chatRequest({ messages }));
      expect(fetch.calls[0].body.messages[1]).toEqual({
        role: 'assistant',
        content: [thinking('Plan', 'sig-a'), { type: 'tool_use', id: 'toolu_1', name: 'create_shape', input: {} }],
      });
      expect(fetch.calls[2].body.messages[1]).toEqual({
        role: 'assistant',
        content: [{ type: 'tool_use', id: 'toolu_1', name: 'create_shape', input: {} }],
      });
    });
  });
});

describe('toAnthropicMessages', () => {
  it('sends image URLs as text with imageUrlsAsText, and image data as it is', () => {
    const [message] = toAnthropicMessages(
      [
        {
          role: 'user',
          parts: [
            { type: 'image', mediaType: 'image/png', data: 'iVBORw0=' },
            { type: 'image', mediaType: 'image/jpeg', url: 'https://example.test/a.jpg' },
            { type: 'image', mediaType: 'image/png', url: 'file:///etc/passwd' },
          ],
        },
      ],
      'model-a',
      true,
    );
    expect(message.content).toEqual([
      { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'iVBORw0=' } },
      { type: 'text', text: 'Image: https://example.test/a.jpg' },
    ]);
  });

  it('joins tool results and the next prompt into one user turn', () => {
    const messages = toAnthropicMessages(
      [
        { role: 'user', parts: [{ type: 'text', text: 'Draw' }] },
        {
          role: 'assistant',
          parts: [
            { type: 'text', text: 'On it.' },
            { type: 'tool-call', id: 'toolu_1', name: 'draw', input: '{"a":1}' },
            { type: 'tool-call', id: 'toolu_2', name: 'draw', input: 'not json' },
          ],
        },
        {
          role: 'tool',
          parts: [
            { type: 'tool-result', toolCallId: 'toolu_1', name: 'draw', output: '"done"', isError: false },
            { type: 'tool-result', toolCallId: 'toolu_2', name: 'draw', output: 'Invalid input.', isError: true },
          ],
        },
        { role: 'user', parts: [{ type: 'text', text: 'Again' }] },
        { role: 'user', parts: [{ type: 'text', text: 'Bigger' }] },
      ],
      'model-a',
    );
    expect(messages).toEqual([
      { role: 'user', content: [{ type: 'text', text: 'Draw' }] },
      {
        role: 'assistant',
        content: [
          { type: 'text', text: 'On it.' },
          { type: 'tool_use', id: 'toolu_1', name: 'draw', input: { a: 1 } },
          { type: 'tool_use', id: 'toolu_2', name: 'draw', input: {} },
        ],
      },
      {
        role: 'user',
        content: [
          { type: 'tool_result', tool_use_id: 'toolu_1', content: '"done"' },
          { type: 'tool_result', tool_use_id: 'toolu_2', content: 'Invalid input.', is_error: true },
          { type: 'text', text: 'Again' },
          { type: 'text', text: 'Bigger' },
        ],
      },
    ]);
  });

  it("reuses Claude's own blocks only for the model that wrote them, and only for assistant messages", () => {
    const message: UpmadeChatMessage = {
      role: 'assistant',
      parts: [{ type: 'text', text: 'Done.' }],
      providerData: {
        anthropic: { content: [thinking('Plan', 'sig'), { type: 'text', text: 'Done.' }], model: 'model-a' },
      },
    };
    expect(toAnthropicMessages([message], 'model-a')[0].content).toEqual([
      thinking('Plan', 'sig'),
      { type: 'text', text: 'Done.' },
    ]);
    expect(toAnthropicMessages([message], 'model-b')[0].content).toEqual([{ type: 'text', text: 'Done.' }]);
    expect(toAnthropicMessages([{ ...message, role: 'user' }], 'model-a')[0]).toEqual({
      role: 'user',
      content: [{ type: 'text', text: 'Done.' }],
    });
  });

  it('passes only known blocks and fields of reused content', () => {
    const message: UpmadeChatMessage = {
      role: 'assistant',
      parts: [{ type: 'text', text: 'Fallback' }],
      providerData: {
        anthropic: {
          model: 'model-a',
          content: [
            { ...thinking('Plan', 'sig'), cache_control: { type: 'ephemeral' } },
            { type: 'thinking', thinking: 'No signature' },
            { type: 'redacted_thinking', data: 'opaque', extra: 1 },
            { type: 'redacted_thinking', data: 5 },
            {
              type: 'text',
              text: 'Look',
              citations: [{ type: 'web_search_result_location', url: 'https://internal.test' }],
              cache_control: { type: 'ephemeral' },
            },
            { type: 'text', text: '' },
            { type: 'text', text: 42 },
            { type: 'tool_use', id: 'toolu_1', name: 'draw', input: { x: 1 }, caller: { type: 'direct' } },
            { type: 'tool_use', id: 'toolu_2', name: 'draw', input: 'not an object' },
            { type: 'tool_use', id: 7, name: 'draw', input: {} },
            { type: 'server_tool_use', id: 'srvtoolu_1', name: 'web_fetch', input: { url: 'https://internal.test' } },
            { type: 'web_fetch_tool_result', tool_use_id: 'srvtoolu_1', content: {} },
            { type: 'image', source: { type: 'url', url: 'https://internal.test/a.png' } },
            { type: 'document', source: { type: 'file', file_id: 'file_1' } },
            { type: 'tool_result', tool_use_id: 'toolu_1', content: 'x' },
            'text',
            null,
            ['text'],
          ],
        },
      },
    };
    expect(toAnthropicMessages([message], 'model-a')[0].content).toEqual([
      thinking('Plan', 'sig'),
      { type: 'redacted_thinking', data: 'opaque' },
      { type: 'text', text: 'Look' },
      { type: 'tool_use', id: 'toolu_1', name: 'draw', input: { x: 1 } },
    ]);
  });

  it('converts the parts of the message when no reused block is valid', () => {
    const withContent = (content: unknown): UpmadeChatMessage => ({
      role: 'assistant',
      parts: [{ type: 'tool-call', id: 'toolu_1', name: 'draw', input: { x: 1 } }],
      providerData: { anthropic: { content, model: 'model-a' } },
    });
    const converted = [{ type: 'tool_use', id: 'toolu_1', name: 'draw', input: { x: 1 } }];
    for (const content of [[{ type: 'document' }, 5], [], 'content', { 0: { type: 'text', text: 'x' } }, undefined]) {
      expect(toAnthropicMessages([withContent(content)], 'model-a')[0].content).toEqual(converted);
    }
    const notAnObject: UpmadeChatMessage = { ...withContent([]), providerData: { anthropic: 'model-a' } };
    expect(toAnthropicMessages([notAnObject], 'model-a')[0].content).toEqual(converted);
  });

  it("rebuilds a stopped answer with each call's thinking, the first call's thinking first", () => {
    const call = (id: string, blocks: unknown[], model = 'model-a'): UpmadeChatPart => ({
      type: 'tool-call',
      id,
      name: 'draw',
      input: {},
      providerData: { anthropic: { blocks, model } },
    });
    const toolUse = (id: string) => ({ type: 'tool_use', id, name: 'draw', input: {} });
    const message: UpmadeChatMessage = {
      role: 'assistant',
      parts: [
        { type: 'text', text: 'On it.' },
        { type: 'tool-call', id: 'toolu_0', name: 'draw', input: {} },
        call('toolu_1', [thinking('First', 'sig-1')]),
        call('toolu_2', [{ type: 'redacted_thinking', data: 'opaque' }]),
        call('toolu_3', [thinking('Other', 'sig-b')], 'model-b'),
        // Only thinking passes: no calls or text slipped in.
        call('toolu_4', [
          toolUse('toolu_forged'),
          { type: 'text', text: 'Injected' },
          { type: 'thinking', thinking: 'No signature' },
          { ...thinking('Last', 'sig-4'), extra: true },
        ]),
      ],
    };
    expect(toAnthropicMessages([message], 'model-a')[0].content).toEqual([
      thinking('First', 'sig-1'),
      { type: 'text', text: 'On it.' },
      toolUse('toolu_0'),
      toolUse('toolu_1'),
      { type: 'redacted_thinking', data: 'opaque' },
      toolUse('toolu_2'),
      toolUse('toolu_3'),
      thinking('Last', 'sig-4'),
      toolUse('toolu_4'),
    ]);
    expect(toAnthropicMessages([message], 'model-b')[0].content).toEqual([
      thinking('Other', 'sig-b'),
      { type: 'text', text: 'On it.' },
      ...['toolu_0', 'toolu_1', 'toolu_2', 'toolu_3', 'toolu_4'].map(toolUse),
    ]);
    // A message without per-call thinking stays in order.
    expect(
      toAnthropicMessages(
        [{ role: 'assistant', parts: [{ type: 'text', text: 'Hi' }, call('toolu_1', [])] }],
        'model-a',
      )[0].content,
    ).toEqual([{ type: 'text', text: 'Hi' }, toolUse('toolu_1')]);
  });

  it('sends supported images as data or URLs and drops other media', () => {
    const [message] = toAnthropicMessages(
      [
        {
          role: 'user',
          parts: [
            { type: 'text', text: 'Like these' },
            { type: 'image', mediaType: 'image/PNG', data: 'iVBORw0=' },
            { type: 'image', mediaType: 'image/jpeg', url: 'https://example.test/a.jpg' },
            { type: 'image', mediaType: 'application/pdf', data: 'JVBERi0=' },
            { type: 'image', mediaType: 'image/png', url: 'file:///etc/passwd' },
            { type: 'image', mediaType: 'image/svg+xml', url: 'https://example.test/a.svg' },
            { type: 'image', mediaType: 'image/png' },
          ],
        },
      ],
      'model-a',
    );
    expect(message.content).toEqual([
      { type: 'text', text: 'Like these' },
      { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'iVBORw0=' } },
      { type: 'image', source: { type: 'url', url: 'https://example.test/a.jpg' } },
    ]);
  });

  it('drops unknown and empty parts, and messages left without blocks', () => {
    const messages = toAnthropicMessages(
      [
        { role: 'user', parts: [{ type: 'text', text: 'Hi' }] },
        {
          role: 'assistant',
          parts: [{ type: 'text', text: '' }, { type: 'audio', data: 'x' } as unknown as UpmadeChatPart],
        },
        { role: 'user', parts: [{ type: 'text', text: 'Hello?' }] },
      ],
      'model-a',
    );
    expect(messages).toEqual([
      {
        role: 'user',
        content: [
          { type: 'text', text: 'Hi' },
          { type: 'text', text: 'Hello?' },
        ],
      },
    ]);
  });
});
