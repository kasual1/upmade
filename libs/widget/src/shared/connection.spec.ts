import { createPortPair } from '../testing/port-pair';
import { Connection, decodeMessage, encodeMessage } from './connection';

interface Requests {
  echo: { params: { value: unknown }; result: { value: unknown } };
  wait: { params: {}; result: {} };
}
interface Notifications {
  note: { text: string };
}

const createPair = (requests: object, notifications: object = {}, maxLength?: number) => {
  const [port, other] = createPortPair();
  const posted: unknown[] = [];
  const post = other.postMessage;
  other.postMessage = message => {
    posted.push(message);
    post(message);
  };
  new Connection<{}, {}, Requests, Notifications>(other, { requests, notifications } as never, maxLength);
  const caller = new Connection<Requests, Notifications, {}, {}>(port, { requests: {}, notifications: {} }, maxLength);
  return { caller, posted };
};

describe('messages', () => {
  it('are strings without files', () => {
    const message = { jsonrpc: '2.0' as const, method: 'note', params: { $blob: 0 } };
    const encoded = encodeMessage(message);
    expect(typeof encoded).toBe('string');
    expect(decodeMessage(encoded)).toEqual(message);
  });

  it('carry files next to the text', () => {
    const [a, b] = [new Blob(['a']), new File(['b'], 'b.txt')];
    const message = { jsonrpc: '2.0' as const, method: 'note', params: { list: [a, { b }], text: 'x' } };
    const encoded = encodeMessage(message);
    expect(encoded).toEqual([
      JSON.stringify({ ...message, params: { list: [{ $blob: 0 }, { b: { $blob: 1 } }], text: 'x' } }),
      a,
      b,
    ]);
    const decoded = decodeMessage(encoded) as typeof message;
    expect(decoded.params.list[0]).toBe(a);
    expect((decoded.params.list[1] as { b: Blob }).b).toBe(b);
  });

  it.each([['{'], ['null'], ['[]'], [undefined], [{ jsonrpc: '2.0' }], [[new Blob([])]]])('ignore %p', data => {
    expect(decodeMessage(data)).toBeUndefined();
  });

  it('are refused over the limit', () => {
    const message = { jsonrpc: '2.0' as const, method: 'note', params: 'x'.repeat(100) };
    expect(() => encodeMessage(message, 100)).toThrow(expect.objectContaining({ code: 'too-large' }));
  });
});

describe('Connection', () => {
  it('answers requests and passes on notifications', async () => {
    const note = jest.fn();
    const { caller } = createPair({ echo: ({ value }: { value: unknown }) => ({ value }) }, { note });
    caller.notify('note', { text: 'hi' });
    await expect(caller.request('echo', { value: [1, null] })).resolves.toEqual({ value: [1, null] });
    expect(note).toHaveBeenCalledWith({ text: 'hi' });
  });

  it('answers in order, also between synchronous and asynchronous handlers', async () => {
    const order: string[] = [];
    const { caller } = createPair({ echo: (params: unknown) => params, wait: async () => ({}) });
    const first = caller.request('wait', {}).then(() => order.push('wait'));
    const second = caller.request('echo', { value: 1 }).then(() => order.push('echo'));
    await Promise.all([first, second]);
    expect(order).toEqual(['echo', 'wait']);
  });

  it('answers a synchronous handler before anything that is sent after it', async () => {
    const [port, other] = createPortPair();
    const order: string[] = [];
    const answerer = new Connection<{}, Notifications, Requests, {}>(other, {
      requests: { echo: params => params, wait: () => ({}) },
      notifications: {},
    });
    const receive = other.onmessage!;
    other.onmessage = event => {
      receive(event);
      answerer.notify('note', { text: 'later' });
    };
    const caller = new Connection<Requests, {}, {}, Notifications>(port, {
      requests: {},
      notifications: { note: () => order.push('note') },
    });
    const settle = { resolve: () => order.push('answer'), reject: () => order.push('error') };
    caller.send('echo', { value: 1 }, settle);
    await new Promise(resolve => setTimeout(resolve));
    expect(order).toEqual(['answer', 'note']);
  });

  it('turns errors into UpmadeWidgetErrors', async () => {
    const { caller } = createPair({
      echo: () => {
        throw new Error('Broken');
      },
      wait: async () => Promise.reject('text'),
    });
    await expect(caller.request('echo', { value: 1 })).rejects.toMatchObject({
      name: 'UpmadeWidgetError',
      code: 'failed',
      message: 'Broken',
    });
    await expect(caller.request('wait', {})).rejects.toMatchObject({ code: 'failed', message: 'text' });
  });

  it('answers unknown requests with an error and ignores unknown notifications', async () => {
    const { caller } = createPair({});
    caller.notify('unknown' as never, {} as never);
    await expect(caller.request('echo', { value: 1 })).rejects.toMatchObject({ code: 'not-found' });
  });

  it('reports a result that cannot be sent', async () => {
    const { caller } = createPair(
      { echo: () => ({ value: 1n }), wait: async () => ({ text: 'x'.repeat(2000) }) },
      {},
      1000,
    );
    await expect(caller.request('echo', { value: 1 })).rejects.toMatchObject({ code: 'failed' });
    await expect(caller.request('wait', {})).rejects.toMatchObject({ code: 'too-large' });
    await expect(caller.request('echo', { value: 'x'.repeat(2000) })).rejects.toMatchObject({ code: 'too-large' });
  });

  it('cancels a request on both sides and drops its answer', async () => {
    let signal!: AbortSignal;
    let finish!: () => void;
    const { caller, posted } = createPair({
      wait: (_params: unknown, given: AbortSignal) => {
        signal = given;
        return new Promise<{}>(resolve => (finish = () => resolve({})));
      },
    });
    const controller = new AbortController();
    const request = caller.request('wait', {}, controller.signal);
    await Promise.resolve();
    await Promise.resolve();
    expect(signal.aborted).toBe(false);
    controller.abort(new Error('Stop'));
    await expect(request).rejects.toThrow('Stop');
    await Promise.resolve();
    expect(signal.aborted).toBe(true);
    finish();
    await new Promise(resolve => setTimeout(resolve));
    expect(posted).toEqual([]);
  });

  it('refuses a request that is aborted from the start', async () => {
    const { caller } = createPair({ echo: (params: unknown) => params });
    await expect(caller.request('echo', { value: 1 }, AbortSignal.abort(new Error('Stop')))).rejects.toThrow('Stop');
  });

  it('rejects open requests when it is closed', async () => {
    const { caller } = createPair({ wait: () => new Promise(() => {}) });
    const request = caller.request('wait', {});
    caller.close('Closed');
    await expect(request).rejects.toMatchObject({ code: 'gone', message: 'Closed' });
  });
});
