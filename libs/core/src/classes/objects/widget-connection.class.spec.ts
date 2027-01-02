import { TestPort, settle } from '../../__fixtures__/widget-page';
import { UpmadeWidgetConnection, type UpmadeWidgetConnectionHandlers } from './widget-connection.class';
import { UpmadeWidgetError } from './widget-error.class';

describe('UpmadeWidgetConnection', () => {
  let page: TestPort;
  let connection: UpmadeWidgetConnection;
  let received: any[];
  const requests: Record<string, jest.Mock> = {};
  const notifications: Record<string, jest.Mock> = {};
  const violated = jest.fn();

  const send = async (...messages: unknown[]): Promise<void> => {
    messages.forEach(message => page.postMessage(message));
    await settle();
  };
  const sendJson = (message: Record<string, unknown>): Promise<void> => send(JSON.stringify({ jsonrpc: '2.0', ...message }));

  beforeEach(() => {
    violated.mockReset();
    requests['upmade/data/update'] = jest.fn(() => ({ patch: {} }));
    requests['upmade/resources/get'] = jest.fn();
    notifications['upmade/summary'] = jest.fn();
    received = [];
    const [port, other] = TestPort.createPair();
    page = other;
    page.onmessage = ({ data }) => received.push(data);
    connection = new UpmadeWidgetConnection(port as unknown as MessagePort, { requests, notifications, violated } as unknown as UpmadeWidgetConnectionHandlers);
  });

  it('answers requests and passes notifications on', async () => {
    await sendJson({ id: 1, method: 'upmade/data/update', params: { patches: [] } });
    await sendJson({ method: 'upmade/summary', params: { text: 'x' } });

    expect(received).toEqual(['{"jsonrpc":"2.0","id":1,"result":{"patch":{}}}']);
    expect(notifications['upmade/summary']).toHaveBeenCalledWith({ text: 'x' });
  });

  it('answers a request at once, before what its handler has sent afterwards', async () => {
    requests['upmade/data/update'].mockImplementation(() => {
      queueMicrotask(() => connection.notify('upmade/data/changed', { patch: {}, origin: 'remote' }));
      return { patch: {} };
    });
    await sendJson({ id: 1, method: 'upmade/data/update' });

    expect(received.map(json => JSON.parse(json).id)).toEqual([1, undefined]);
  });

  it('passes errors on without anything but their message, code and path', async () => {
    requests['upmade/data/update'].mockImplementation(() => {
      throw new UpmadeWidgetError({ code: 'invalid', message: 'No.', path: '/a' });
    });
    requests['upmade/resources/get'].mockRejectedValue(Object.assign(new Error('offline'), { code: 'ECONN' }));
    await sendJson({ id: 1, method: 'upmade/data/update' });
    await sendJson({ id: 2, method: 'upmade/resources/get' });

    expect(received.map(json => JSON.parse(json).error)).toEqual([
      { code: -32000, message: 'No.', data: { code: 'invalid', message: 'No.', path: '/a' } },
      { code: -32000, message: 'offline', data: { code: 'failed', message: 'offline' } },
    ]);
  });

  it('carries files next to the text in both directions', async () => {
    const file = new Blob(['abc']);
    requests['upmade/resources/get'].mockResolvedValue({ blob: file });
    await sendJson({ id: 1, method: 'upmade/resources/get', params: {} });
    expect(received).toEqual([['{"jsonrpc":"2.0","id":1,"result":{"blob":{"$blob":0}}}', file]]);

    await send(['{"jsonrpc":"2.0","method":"upmade/summary","params":{"file":{"$blob":0}}}', file]);
    expect(notifications['upmade/summary'].mock.calls[0][0].file).toBe(file);
  });

  it('requests something from the widget and can give up', async () => {
    const controller = new AbortController();
    const first = connection.request('upmade/exports/run', { id: 'txt' });
    const second = connection.request('upmade/exports/run', { id: 'pdf' }, controller.signal);
    await settle();
    const [{ id: firstId }, { id: secondId }] = received.map(json => JSON.parse(json));
    controller.abort(new Error('enough'));

    await expect(second).rejects.toThrow('enough');
    await settle();
    expect(JSON.parse(received.at(-1))).toMatchObject({ method: 'notifications/cancelled', params: { requestId: secondId } });
    await sendJson({ id: secondId, result: { late: true } });
    await sendJson({ id: firstId, error: { code: -32000, message: 'x'.repeat(5_000) } });
    await expect(first).rejects.toMatchObject({ code: 'failed', message: 'x'.repeat(2_000) });
  });

  it('tells a running request that the widget no longer needs it', async () => {
    let signal: AbortSignal;
    requests['upmade/resources/get'].mockImplementation((_params, given) => {
      signal = given;
      return new Promise(() => undefined);
    });
    await sendJson({ id: 7, method: 'upmade/resources/get' });
    await sendJson({ method: 'notifications/cancelled', params: { requestId: 7 } });

    expect(signal!.aborted).toBe(true);
  });

  it.each([
    ['text that is no message', '{', '[]', '"x"', 'null', '{"id":{}}'],
    ['names it does not know', '{"method":"constructor"}', '{"method":"__proto__"}', '{"method":"toString"}'],
  ])('ignores %s', async (_what, ...messages) => {
    await send(...messages);

    expect(received).toEqual([]);
    expect(violated).not.toHaveBeenCalled();
  });

  it.each([
    ['an object', () => ({ method: 'upmade/summary' }), 'not text'],
    ['an array without files', () => ['{}', { size: 1 }], 'not text'],
    ['more than 2 MB of text', () => 'x'.repeat(2_000_001), '2000001 characters'],
    ['a file of more than 32 MB', () => ['{}', Object.defineProperty(new Blob(), 'size', { value: 32_000_001 })], '32000001 bytes'],
  ])('disconnects a widget that sends %s', async (_what, createMessage, reason) => {
    const open = connection.request('upmade/exports/run', { id: 'txt' });
    await send(createMessage());

    expect(violated).toHaveBeenCalledTimes(1);
    expect(violated.mock.calls[0][0]).toContain(reason);
    expect(page.isClosed).toBe(true);
    await expect(open).rejects.toMatchObject({ code: 'gone' });
  });

  it('allows as much as the data may have while it waits for converted data', async () => {
    const converted = connection.request('upmade/data/convert', { data: {}, version: 1, targetVersion: 2 });
    await settle();
    const text = 'x'.repeat(3_000_000);
    await sendJson({ id: 1, result: { data: { text } } });

    await expect(converted).resolves.toEqual({ data: { text } });
    await send('x'.repeat(2_000_001));
    expect(violated).toHaveBeenCalledTimes(1);
  });

  it('disconnects a widget that sends too many messages', async () => {
    await send(...Array.from({ length: 2_000 }, () => '{}'));
    expect(violated).not.toHaveBeenCalled();
    await send('{}');
    expect(violated).toHaveBeenCalledWith('sent more than 2000 messages in a second');
  });
});
