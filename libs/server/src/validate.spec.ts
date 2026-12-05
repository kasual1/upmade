import { deeplyNested } from './providers/shared/test-utils';
import { chatRequest } from './test-utils';
import {
  declaredLength,
  isJsonContentType,
  MAX_DEPTH,
  parseBody,
  readBody,
  toBytes,
  TOO_DEEP,
  validateChatRequest,
} from './validate';

const INVALID_MESSAGE = 'The request has an invalid message.';

/** A request whose only message has these parts. */
function withParts(...parts: unknown[]): unknown {
  return { ...chatRequest(), messages: [{ role: 'user', parts }] };
}

describe('validateChatRequest', () => {
  it('accepts a valid request', () => {
    expect(validateChatRequest(chatRequest())).toBeUndefined();
    expect(
      validateChatRequest(
        chatRequest({
          system: undefined,
          context: { documentId: 'doc-1' },
          messages: [
            {
              role: 'user',
              parts: [
                { type: 'text', text: 'Draw' },
                { type: 'image', mediaType: 'image/png', data: 'AA' },
              ],
            },
            {
              role: 'assistant',
              parts: [
                { type: 'tool-call', id: 'c1', name: 'draw', input: '{}', providerData: { gemini: { model: 'm' } } },
              ],
              providerData: { anthropic: {} },
            },
            {
              role: 'tool',
              parts: [{ type: 'tool-result', toolCallId: 'c1', name: 'draw', output: '"ok"', isError: false }],
            },
            { role: 'user', parts: [{ type: 'image', mediaType: 'image/png', url: 'https://example.com/a.png' }] },
          ],
          tools: [],
        }),
      ),
    ).toBeUndefined();
  });

  it.each([
    ['nothing', undefined, 'The body must be a JSON chat request.'],
    ['null', null, 'The body must be a JSON chat request.'],
    ['text', 'hello', 'The body must be a JSON chat request.'],
    ['another version', { ...chatRequest(), version: 2 }, 'Unsupported chat protocol version (expected 1).'],
    ['no version', { messages: [], tools: [] }, 'Unsupported chat protocol version (expected 1).'],
    ['no messages', { ...chatRequest(), messages: [] }, 'The request has no messages.'],
    ['messages that are not an array', { ...chatRequest(), messages: {} }, 'The request has no messages.'],
    [
      'too many messages',
      { ...chatRequest(), messages: Array.from({ length: 401 }, () => ({ role: 'user', parts: [] })) },
      'The conversation is too long. Start a new one.',
    ],
    ['a null message', { ...chatRequest(), messages: [null] }, INVALID_MESSAGE],
    ['an unknown role', { ...chatRequest(), messages: [{ role: 'system', parts: [] }] }, INVALID_MESSAGE],
    ['parts that are not an array', { ...chatRequest(), messages: [{ role: 'user', parts: 'hi' }] }, INVALID_MESSAGE],
    ['tools that are not an array', { ...chatRequest(), tools: {} }, 'The request has invalid tools.'],
    [
      'too many tools',
      {
        ...chatRequest(),
        tools: Array.from({ length: 101 }, (_, i) => ({ name: `t${i}`, description: '', inputSchema: {} })),
      },
      'The request has invalid tools.',
    ],
    ['a null tool', { ...chatRequest(), tools: [null] }, 'The request has an invalid tool.'],
    [
      'a tool without a name',
      { ...chatRequest(), tools: [{ description: '', inputSchema: {} }] },
      'The request has an invalid tool.',
    ],
    [
      'a tool with an empty name',
      { ...chatRequest(), tools: [{ name: '', description: '', inputSchema: {} }] },
      'The request has an invalid tool.',
    ],
    [
      'a tool without a description',
      { ...chatRequest(), tools: [{ name: 'a', inputSchema: {} }] },
      'The request has an invalid tool.',
    ],
    [
      'a tool without a schema',
      { ...chatRequest(), tools: [{ name: 'a', description: '' }] },
      'The request has an invalid tool.',
    ],
    [
      'a tool with a text schema',
      { ...chatRequest(), tools: [{ name: 'a', description: '', inputSchema: '{}' }] },
      'The request has an invalid tool.',
    ],
    [
      'system instructions that are not text',
      { ...chatRequest(), system: ['a'] },
      'The system instructions must be text.',
    ],
    [
      'a context that is not an object',
      { ...chatRequest(), context: 'doc-1' },
      'The request context must be an object.',
    ],
    ['a context that is an array', { ...chatRequest(), context: [] }, 'The request context must be an object.'],
    ['a null context', { ...chatRequest(), context: null }, 'The request context must be an object.'],
  ])('rejects %s', (_name, body, message) => {
    expect(validateChatRequest(body)).toBe(message);
  });

  it.each([
    ['a null part', null],
    ['a part without a type', { text: 'hi' }],
    ['a part with a type that is not text', { type: 1 }],
    ['a text part without text', { type: 'text' }],
    ['a text part with an object as text', { type: 'text', text: {} }],
    ['an image without a media type', { type: 'image', data: 'AA' }],
    ['an image without data or a URL', { type: 'image', mediaType: 'image/png' }],
    ['an image with numeric data', { type: 'image', mediaType: 'image/png', data: 1 }],
    ['a tool call without an ID', { type: 'tool-call', name: 'draw', input: {} }],
    ['a tool call without a name', { type: 'tool-call', id: 'c1', input: {} }],
    ['a tool result without a call ID', { type: 'tool-result', name: 'draw', output: '' }],
    ['a tool result without a name', { type: 'tool-result', toolCallId: 'c1', output: '' }],
    [
      'a tool result with a text isError',
      { type: 'tool-result', toolCallId: 'c1', name: 'draw', output: '', isError: 'yes' },
    ],
    ['provider data that is text', { type: 'text', text: 'hi', providerData: 'sig' }],
    ['provider data that is an array', { type: 'text', text: 'hi', providerData: [] }],
    ['provider data that is null', { type: 'text', text: 'hi', providerData: null }],
  ])('rejects %s', (_name, part) => {
    expect(validateChatRequest(withParts(part))).toBe(INVALID_MESSAGE);
  });

  it('accepts tool results without text output, which the handler turns into text', () => {
    // The session sends no output when a tool returned undefined, and keeps that result in its history.
    expect(validateChatRequest(withParts({ type: 'tool-result', toolCallId: 'c1', name: 'draw' }))).toBeUndefined();
    expect(
      validateChatRequest(withParts({ type: 'tool-result', toolCallId: 'c1', name: 'draw', output: { a: 1 } })),
    ).toBeUndefined();
  });

  it('rejects provider data of a message that is not an object', () => {
    const body = { ...chatRequest(), messages: [{ role: 'user', parts: [], providerData: 'x' }] };
    expect(validateChatRequest(body)).toBe(INVALID_MESSAGE);
  });

  it('lets parts of unknown types through, for newer clients', () => {
    expect(validateChatRequest(withParts({ type: 'audio', data: 'AA' }, { type: 'text', text: 'hi' }))).toBeUndefined();
    expect(validateChatRequest(withParts({ type: 'audio', providerData: 'x' }))).toBe(INVALID_MESSAGE);
  });

  it('applies custom limits', () => {
    const twoMessages = chatRequest({
      messages: [
        { role: 'user', parts: [] },
        { role: 'user', parts: [] },
      ],
    });
    expect(validateChatRequest(twoMessages, { maxMessages: 1 })).toBe('The conversation is too long. Start a new one.');
    expect(validateChatRequest(twoMessages, { maxMessages: 2 })).toBeUndefined();
    expect(validateChatRequest(chatRequest(), { maxTools: 0 })).toBe('The request has invalid tools.');
    expect(validateChatRequest(chatRequest({ tools: [] }), { maxTools: 0 })).toBeUndefined();
  });

  it('refuses image URLs when allowImageUrls is false', () => {
    const url = withParts({ type: 'image', mediaType: 'image/png', url: 'https://example.com/a.png' });
    const data = withParts({ type: 'image', mediaType: 'image/png', data: 'AA' });
    expect(validateChatRequest(url, { allowImageUrls: false })).toBe('Images must be sent as data, not as URLs.');
    expect(validateChatRequest(data, { allowImageUrls: false })).toBeUndefined();
    expect(validateChatRequest(url, { allowImageUrls: true })).toBeUndefined();
  });

  it('refuses an image URL with empty data when allowImageUrls is false', () => {
    const both = withParts({ type: 'image', mediaType: 'image/png', data: '', url: 'https://example.com/a.png' });
    expect(validateChatRequest(both, { allowImageUrls: false })).toBe('Images must be sent as data, not as URLs.');
  });

  it('refuses requests nested deeper than MAX_DEPTH', () => {
    // The request, messages, the message, parts and the part are 5 levels; deeplyNested(n) adds n + 1.
    const call = (input: unknown) => withParts({ type: 'tool-call', id: 'c1', name: 'create_shape', input });
    expect(validateChatRequest(call(deeplyNested(MAX_DEPTH - 6)))).toBeUndefined();
    expect(validateChatRequest(call(deeplyNested(MAX_DEPTH - 5)))).toBe(TOO_DEEP);
    const result = withParts({
      type: 'tool-result',
      toolCallId: 'c1',
      name: 'create_shape',
      output: deeplyNested(500),
    });
    expect(validateChatRequest(result)).toBe(TOO_DEEP);
    const schema = { ...chatRequest(), tools: [{ name: 'deep', description: 'Deep', inputSchema: deeplyNested(500) }] };
    expect(validateChatRequest(schema)).toBe(TOO_DEEP);
  });

  it('checks the depth of requests too deep for JSON.stringify without overflowing', () => {
    const call = withParts({ type: 'tool-call', id: 'c1', name: 'create_shape', input: deeplyNested(200_000) });
    expect(validateChatRequest(call)).toBe(TOO_DEEP);
  });
});

describe('body helpers', () => {
  it('reads a Content-Length', () => {
    expect(declaredLength('12')).toBe(12);
    expect(declaredLength(['5'])).toBe(5);
    expect(declaredLength(null)).toBeUndefined();
    expect(declaredLength(undefined)).toBeUndefined();
    expect(declaredLength('')).toBeUndefined();
    expect(declaredLength('abc')).toBeUndefined();
  });

  it('takes JSON content types only', () => {
    expect(isJsonContentType('application/json')).toBe(true);
    expect(isJsonContentType(' Application/JSON ; charset=utf-8')).toBe(true);
    expect(isJsonContentType('application/vnd.api+json')).toBe(true);
    expect(isJsonContentType(['application/json'])).toBe(true);
    expect(isJsonContentType('text/plain')).toBe(false);
    expect(isJsonContentType('text/plain; charset=application/json')).toBe(false);
    expect(isJsonContentType('application/x-www-form-urlencoded')).toBe(false);
    expect(isJsonContentType('multipart/form-data; boundary=x')).toBe(false);
    expect(isJsonContentType('')).toBe(false);
    expect(isJsonContentType(null)).toBe(false);
    expect(isJsonContentType(undefined)).toBe(false);
  });

  it('reads chunks up to the limit and stops at the first chunk over it', async () => {
    const chunks = [new TextEncoder().encode('{"a"'), ':1}', new TextEncoder().encode('xxxxxxxx')];
    let calls = 0;
    const next = async () => (calls < chunks.length ? { value: chunks[calls++] } : { done: true });
    expect(await readBody(next, 7)).toBe('too-large');
    expect(calls).toBe(3);

    calls = 0;
    chunks.pop();
    const bytes = await readBody(next, 7);
    expect(new TextDecoder().decode(bytes as Uint8Array)).toBe('{"a":1}');
    expect(parseBody(bytes as Uint8Array)).toEqual({ value: { a: 1 } });
  });

  it('refuses chunks that are neither bytes nor text', async () => {
    let done = false;
    const next = async () => (done ? { done: true } : ((done = true), { value: { not: 'bytes' } }));
    expect(await readBody(next, 100)).toBe('invalid');
  });

  it('parses JSON bodies and turns other values into bytes', () => {
    expect(parseBody('')).toBeUndefined();
    expect(parseBody('  ')).toBeUndefined();
    expect(parseBody('{')).toBeUndefined();
    expect(parseBody('null')).toEqual({ value: null });
    expect(toBytes({})).toBeUndefined();
    expect(toBytes(new TextEncoder().encode('a').buffer)).toEqual(new Uint8Array([97]));
    expect(toBytes(Buffer.from('ab'))).toEqual(new Uint8Array([97, 98]));
  });
});
