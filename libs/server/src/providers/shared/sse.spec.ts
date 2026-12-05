import { ANSWER_BROKE_OFF } from '../../errors';
import { ProviderError } from './post';
import { parseEvent, readServerSentEvents } from './sse';
import { collect, errorOf, sseResponse } from './test-utils';

const read = (chunks: readonly unknown[]) => collect(readServerSentEvents(sseResponse(chunks, { raw: true }), 'Test'));

describe('readServerSentEvents', () => {
  it('yields the data of each event', async () => {
    const response = sseResponse([{ a: 1 }, { b: 2 }]);
    expect(await collect(readServerSentEvents(response, 'Test'))).toEqual(['{"a":1}', '{"b":2}']);
  });

  it.each([
    ['LF', '\n'],
    ['CRLF', '\r\n'],
    ['CR', '\r'],
  ])('reads %s line endings', async (_name, eol) => {
    expect(await read([`data: 1${eol}${eol}data: 2${eol}${eol}`])).toEqual(['1', '2']);
  });

  it('waits for the LF of a CRLF split across chunks', async () => {
    // A CR at the end of a chunk alone would end the line, and the LF after it would then end the event too early.
    expect(await read(['data: {"a":\r', '\n', 'data: 1}\r', '\n\r', '\ndata: 2\r\n\r\n'])).toEqual(['{"a":\n1}', '2']);
  });

  it('ends an event on a CR at the end of a chunk when the next one starts a new line', async () => {
    expect(await read(['data: 1\r', '\rdata: 2\r', '\r'])).toEqual(['1', '2']);
  });

  it('joins multi-line data with LF', async () => {
    expect(await read(['data: line 1\ndata: line 2\ndata:line 3\n\n'])).toEqual(['line 1\nline 2\nline 3']);
  });

  it('yields the last event without the blank line after it', async () => {
    expect(await read(['data: 1\n\ndata: 2'])).toEqual(['1', '2']);
    expect(await read(['data: 1\n\ndata: 2\n'])).toEqual(['1', '2']);
  });

  it('ignores event names, comments, IDs and events without data', async () => {
    expect(
      await read([': keep-alive\n\nevent: message_start\ndata: {"type":"message_start"}\nid: 7\n\nevent: ping\n\n']),
    ).toEqual(['{"type":"message_start"}']);
  });

  it('reads events split across many chunks, and multi-byte characters split between them', async () => {
    const bytes = new TextEncoder().encode('data: "Grüße 👋"\n\n');
    const chunks = Array.from(bytes, byte => new Uint8Array([byte]));
    expect(await read(chunks)).toEqual(['"Grüße 👋"']);
  });

  it('fails with 502 when the answer has no body', async () => {
    const error = await errorOf(collect(readServerSentEvents(new Response(null), 'Test')));
    expect(error).toBeInstanceOf(ProviderError);
    expect(error).toMatchObject({ status: 502, message: ANSWER_BROKE_OFF, detail: 'Test: the answer was empty.' });
  });

  it('yields nothing for an empty body', async () => {
    expect(await read([])).toEqual([]);
  });

  it('cancels the download when the reader stops early', async () => {
    const onCancel = jest.fn();
    const response = sseResponse([{ a: 1 }, { b: 2 }, { c: 3 }], { onCancel });
    for await (const data of readServerSentEvents(response, 'Test')) {
      expect(data).toBe('{"a":1}');
      break;
    }
    expect(onCancel).toHaveBeenCalled();
  });
});

describe('parseEvent', () => {
  it('parses JSON', () => {
    expect(parseEvent('{"type":"ping"}', 'Test')).toEqual({ type: 'ping' });
  });

  it('fails with 502 when an event is garbled or cut off', () => {
    let error: unknown;
    try {
      parseEvent('{"type":"pi', 'Test');
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(ProviderError);
    expect(error).toMatchObject({
      status: 502,
      message: ANSWER_BROKE_OFF,
      detail: 'Test: an event was not valid JSON.',
    });
    expect((error as Error).cause).toBeInstanceOf(SyntaxError);
  });
});
