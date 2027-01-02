import { arrive, context, createRawHost } from '../test-utils/raw-host';
import type { Checklist } from '../test-utils/checklist';
import type { UpmadeWidgetChange, UpmadeWidgetClientOptions, UpmadeWidgetErrorCode } from '../types';
import { UPMADE_WIDGET_PORT } from '../protocol';
import { UpmadeWidgetError } from '../shared/errors';
import { connect } from './connect';

const item = (text: string, order = 1) => ({ text, done: false, order });
const initial = (): Record<string, unknown> => ({ title: 'To do', items: { a: item('Milk'), b: item('Bread', 2) } });
const rejection = (code: UpmadeWidgetErrorCode, path?: string) =>
  new UpmadeWidgetError({ code, path, message: 'Refused' });

/** A board that answers updates only when the test says so. */
async function createCrossingHost(options?: UpmadeWidgetClientOptions<Checklist>) {
  const answers: { resolve: (result: { patch: object }) => void; reject: (error: unknown) => void }[] = [];
  const host = createRawHost(initial(), {
    'upmade/data/update': () => new Promise<any>((resolve, reject) => answers.push({ resolve, reject })),
  });
  const widget = await connect<Checklist>(options);
  const changes: UpmadeWidgetChange<Checklist['data']>[] = [];
  widget.data.subscribe(change => changes.push(change));
  return { ...host, widget, answers, changes, updates: () => host.sent('upmade/data/update') };
}

let warn: jest.SpyInstance;
beforeEach(() => {
  jest.useFakeTimers();
  warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('connect', () => {
  it('takes the port, introduces itself and reports that it is initialized', async () => {
    const host = createRawHost(initial());
    const widget = await connect<Checklist>();
    await arrive();
    expect(Symbol.for(UPMADE_WIDGET_PORT) in globalThis).toBe(false);
    expect(host.sent('ui/initialize')).toEqual([{ protocolVersion: 1, sdkVersion: '0.0.0-test' }]);
    expect(host.sent('ui/notifications/initialized')).toHaveLength(1);
    expect(widget.data.get()).toEqual(initial());
    expect(widget.context).toEqual(context);
    widget.ready();
    await arrive();
    expect(host.sent('upmade/ready')).toHaveLength(1);
  });

  it('waits for the port', async () => {
    const connecting = connect<Checklist>();
    await jest.advanceTimersByTimeAsync(200);
    createRawHost(initial());
    await jest.advanceTimersByTimeAsync(100);
    await expect(connecting).resolves.toHaveProperty('data');
  });

  it('explains what is wrong outside a board', async () => {
    const failed = expect(connect()).rejects.toThrow('No board found');
    await jest.advanceTimersByTimeAsync(6000);
    await failed;
  });

  it('refuses a board with another protocol version', async () => {
    createRawHost({}, { 'ui/initialize': () => ({ protocolVersion: 2 }) as never });
    await expect(connect()).rejects.toThrow('version 2');
  });

  it('rejects if the board refuses the widget', async () => {
    createRawHost({}, { 'ui/initialize': () => Promise.reject(rejection('failed')) });
    await expect(connect()).rejects.toThrow('Refused');
  });

  it('applies changes that directly follow the first data', async () => {
    const host = createRawHost(initial());
    const connecting = connect<Checklist>();
    await Promise.resolve();
    await Promise.resolve();
    host.connection.notify('upmade/data/changed', { patch: { title: 'New' }, origin: 'remote' });
    expect((await connecting).data.get().title).toBe('New');
  });
});

describe('data', () => {
  it('shows an own update at once and reports it with the exact change', async () => {
    const { widget, changes, updates, answers } = await createCrossingHost();
    const before = widget.data.get();
    const done = widget.data.update({ title: 'To do', items: { a: { done: true } } });
    expect(widget.data.get().items['a']!.done).toBe(true);
    expect(widget.data.get().items['b']).toBe(before.items['b']);
    expect(Object.isFrozen(widget.data.get().items['a'])).toBe(true);
    expect(changes).toEqual([{ data: widget.data.get(), patch: { items: { a: { done: true } } }, origin: 'self' }]);
    await arrive();
    expect(updates()).toEqual([{ patches: [{ title: 'To do', items: { a: { done: true } } }] }]);
    answers[0]!.resolve({ patch: { items: { a: { done: true } } } });
    await done;
    expect(changes).toHaveLength(1);
  });

  it('does not call a new subscriber and stops calling it after it unsubscribed', async () => {
    const { widget } = await createCrossingHost();
    const listener = jest.fn();
    const unsubscribe = widget.data.subscribe(listener);
    expect(listener).not.toHaveBeenCalled();
    void widget.data.update({ title: 'A' });
    unsubscribe();
    void widget.data.update({ title: 'B' });
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('keeps a copy of the patch', async () => {
    const { widget, updates } = await createCrossingHost();
    const patch = { items: { c: item('Eggs', 3) } };
    void widget.data.update(patch);
    patch.items.c.text = 'changed later';
    await arrive();
    expect(widget.data.get().items['c']!.text).toBe('Eggs');
    expect(updates()[0].patches[0].items.c.text).toBe('Eggs');
  });

  it('keeps unconfirmed updates on top of incoming changes', async () => {
    const { widget, changes, connection, answers } = await createCrossingHost();
    void widget.data.update({ title: 'Mine' });
    connection.notify('upmade/data/changed', {
      patch: { title: 'Theirs', items: { a: { text: 'Oat milk' } } },
      origin: 'remote',
    });
    await arrive();
    expect(widget.data.get().title).toBe('Mine');
    expect(changes.at(-1)).toMatchObject({ patch: { items: { a: { text: 'Oat milk' } } }, origin: 'remote' });
    answers[0]!.resolve({ patch: { title: 'Mine' } });
    await arrive();
    expect(widget.data.get().title).toBe('Mine');
    expect(changes).toHaveLength(2);
  });

  it('applies what the board changed beyond the update', async () => {
    const { widget, changes, answers } = await createCrossingHost();
    void widget.data.update({ title: 'Mine' });
    await arrive();
    answers[0]!.resolve({ patch: { title: 'Mine', items: { b: null } } });
    await arrive();
    expect(widget.data.get().items).toEqual({ a: item('Milk') });
    expect(changes.at(-1)).toMatchObject({ patch: { items: { b: null } }, origin: 'remote' });
  });

  it('rolls a refused update back and keeps later ones', async () => {
    const { widget, changes, answers } = await createCrossingHost();
    const first = widget.data.update({ title: 'Bad', items: { a: { done: true } } });
    const second = widget.data.update({ items: { a: { text: 'Cheese' } } });
    await jest.advanceTimersByTimeAsync(50);
    answers[0]!.reject(rejection('invalid', '/title'));
    await expect(first).rejects.toMatchObject({ code: 'invalid', path: '/title', message: 'Refused' });
    expect(changes.at(-1)).toMatchObject({
      patch: { title: 'To do', items: { a: { done: false } } },
      origin: 'rejected',
    });
    answers[1]!.resolve({ patch: { items: { a: { text: 'Cheese' } } } });
    await second;
    expect(widget.data.get()).toEqual({ title: 'To do', items: { a: item('Cheese'), b: item('Bread', 2) } });
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('reports a rejection even if it changes nothing', async () => {
    const { changes, widget, answers, connection } = await createCrossingHost();
    void widget.data.update({ title: 'Same' });
    connection.notify('upmade/data/changed', { patch: { title: 'Same' }, origin: 'agent' });
    await arrive();
    answers[0]!.reject(rejection('gone'));
    await arrive();
    expect(changes.map(({ patch, origin }) => [patch, origin])).toEqual([
      [{ title: 'Same' }, 'self'],
      [{}, 'rejected'],
    ]);
  });

  it.each([
    ['a value that is not JSON', { title: new Date() }, 'invalid', '/title'],
    ['a patch that is not an object', [1], 'invalid', ''],
    ['a patch over 1 MB', { title: 'x'.repeat(1_000_001) }, 'too-large', undefined],
  ])('refuses %s without asking the board', async (_name, patch, code, path) => {
    const { widget, changes, updates } = await createCrossingHost();
    const before = widget.data.get();
    await expect(widget.data.update(patch as never)).rejects.toMatchObject({
      code,
      ...(path !== undefined && { path }),
    });
    expect(widget.data.get()).toBe(before);
    expect(changes).toEqual([{ data: before, patch: {}, origin: 'rejected' }]);
    await arrive();
    expect(updates()).toEqual([]);
  });

  it('refuses updates while it is read-only', async () => {
    const { widget, connection } = await createCrossingHost();
    connection.notify('ui/notifications/host-context-changed', { readOnly: true });
    await arrive();
    await expect(widget.data.update({ title: 'A' })).rejects.toMatchObject({ code: 'read-only' });
    connection.notify('ui/notifications/host-context-changed', { readOnly: false });
    await arrive();
    void widget.data.update({ title: 'A' });
    expect(widget.data.get().title).toBe('A');
  });

  it('tells all listeners about a change before the next one that a listener causes', async () => {
    const { widget } = await createCrossingHost();
    const seen: string[] = [];
    widget.data.subscribe(({ data }) => {
      seen.push(`first ${data.title}`);
      if (data.title === 'A') {
        void widget.data.update({ title: 'B' });
      }
    });
    widget.data.subscribe(({ data }) => seen.push(`second ${data.title}`));
    void widget.data.update({ title: 'A' });
    expect(seen).toEqual(['first A', 'second A', 'first B', 'second B']);
  });

  it.each([
    ['accepts', false],
    ['refuses', true],
  ])('ends a loop of updates in a listener that the page %s', async (_name, readOnly) => {
    const { widget, connection } = await createCrossingHost();
    connection.notify('ui/notifications/host-context-changed', { readOnly });
    await arrive();
    let calls = 0;
    const end = widget.data.subscribe(() => void widget.data.update({ title: String(++calls) }));
    void widget.data.update({ title: '0' });
    await arrive();
    expect(calls).toBe(1001);
    expect(warn).toHaveBeenLastCalledWith(
      expect.any(String),
      expect.objectContaining({ message: expect.stringMatching(/^One change caused more than 1000 updates in data\.subscribe\(\)/) }),
    );

    end();
    connection.notify('ui/notifications/host-context-changed', { readOnly: false });
    await arrive();
    void widget.data.update({ title: 'Last' });
    expect(widget.data.get().title).toBe('Last');
  });

  it('goes on after a listener threw', async () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => {});
    const { widget } = await createCrossingHost();
    const listener = jest.fn();
    widget.data.subscribe(() => {
      throw new Error('Broken listener');
    });
    widget.data.subscribe(listener);
    void widget.data.update({ title: 'A' });
    expect(listener).toHaveBeenCalled();
    expect(error).toHaveBeenCalled();
  });

  it('notices updates that a reactive framework wraps in a proxy', async () => {
    const { widget } = await createCrossingHost();
    void widget.data.update(new Proxy({ items: new Proxy({ a: { done: true } }, {}) }, {}));
    expect(widget.data.get().items['a']!.done).toBe(true);
  });
});

describe('sending updates', () => {
  it('sends the first at once and then at most every 50 ms, joined by group', async () => {
    const { widget, updates } = await createCrossingHost();
    for (let x = 1; x <= 4; x++) {
      void widget.data.update({ items: { a: { order: x } } }, { group: 'drag' });
    }
    await arrive();
    expect(updates()).toEqual([{ patches: [{ items: { a: { order: 1 } } }], group: 'drag' }]);
    await jest.advanceTimersByTimeAsync(49);
    expect(updates()).toHaveLength(1);
    await jest.advanceTimersByTimeAsync(1);
    expect(updates()[1]).toEqual({ patches: [2, 3, 4].map(order => ({ items: { a: { order } } })), group: 'drag' });
    await jest.advanceTimersByTimeAsync(200);
    void widget.data.update({ title: 'A' });
    await arrive();
    expect(updates()).toHaveLength(3);
  });

  it('keeps the order between groups and never joins other updates', async () => {
    const { widget, updates } = await createCrossingHost();
    void widget.data.update({ title: '0' });
    void widget.data.update({ title: '1' }, { group: 'a' });
    void widget.data.update({ title: '2' }, { group: 'a' });
    void widget.data.update({ title: '3' }, { group: 'b' });
    void widget.data.update({ title: '4' }, { group: 'a' });
    void widget.data.update({ title: '5' }, { group: 'a', history: false });
    void widget.data.update({ title: '6' });
    void widget.data.update({ title: '7' });
    await jest.advanceTimersByTimeAsync(50);
    expect(
      updates().map(({ patches, ...rest }) => ({ titles: patches.map((patch: any) => patch.title), ...rest })),
    ).toEqual([
      { titles: ['0'] },
      { titles: ['1', '2'], group: 'a' },
      { titles: ['3'], group: 'b' },
      { titles: ['4'], group: 'a' },
      { titles: ['5'], group: 'a', history: false },
      { titles: ['6'] },
      { titles: ['7'] },
    ]);
  });

  it('settles the promises of joined updates together', async () => {
    const { widget, answers } = await createCrossingHost();
    void widget.data.update({ title: '0' });
    const joined = [1, 2].map(x => widget.data.update({ title: String(x) }, { group: 'a' }));
    await jest.advanceTimersByTimeAsync(50);
    answers[0]!.resolve({ patch: { title: '0' } });
    answers[1]!.reject(rejection('invalid'));
    const results = await Promise.allSettled(joined);
    expect(results.map(({ status }) => status)).toEqual(['rejected', 'rejected']);
    expect(widget.data.get().title).toBe('0');
  });

  it('does not join updates beyond 1 MB', async () => {
    const { widget, updates } = await createCrossingHost();
    void widget.data.update({ title: '' });
    for (let x = 0; x < 3; x++) {
      void widget.data.update({ title: 'x'.repeat(400_000) }, { group: 'a' });
    }
    await jest.advanceTimersByTimeAsync(50);
    expect(updates().map(({ patches }) => patches.length)).toEqual([1, 2, 1]);
  });

  it('spreads a loop of updates below the message limit of the board', async () => {
    const { widget, updates } = await createCrossingHost();
    for (let x = 0; x < 200; x++) {
      void widget.data.update({ title: String(x) });
    }
    await jest.advanceTimersByTimeAsync(50);
    expect(updates()).toHaveLength(51);
    await jest.advanceTimersByTimeAsync(200);
    expect(updates()).toHaveLength(200);
    expect(updates().at(-1).patches).toEqual([{ title: '199' }]);
  });

  it('sends everything before undo and redo', async () => {
    const { widget, messages } = await createCrossingHost();
    void widget.data.update({ title: '1' });
    void widget.data.update({ title: '2' });
    widget.undo();
    widget.redo();
    await arrive();
    const methods = messages.map(message => JSON.parse(message as string)).slice(2);
    expect(methods.map(({ method, params }) => [method, params.action])).toEqual([
      ['upmade/data/update', undefined],
      ['upmade/data/update', undefined],
      ['upmade/history', 'undo'],
      ['upmade/history', 'redo'],
    ]);
  });

  it('sends everything before the board gets a shortcut', async () => {
    const page = new EventTarget();
    Object.assign(globalThis, { addEventListener: page.addEventListener.bind(page) });
    try {
      const { widget, updates } = await createCrossingHost();
      const press = async (keys: object) => {
        page.dispatchEvent(Object.assign(new Event('keydown'), keys));
        await arrive();
      };
      void widget.data.update({ title: '1' });
      void widget.data.update({ title: '2' });
      await press({ key: 'a' });
      expect(updates()).toHaveLength(1);
      await press({ key: 'z', ctrlKey: true });
      expect(updates()).toHaveLength(2);
    } finally {
      delete (globalThis as Partial<typeof globalThis>).addEventListener;
    }
  });
});

describe('actions', () => {
  const run = (host: { connection: any }, name: string, input: unknown = {}, signal?: AbortSignal) =>
    host.connection.request('tools/call', { name, arguments: input, caller: 'agent' }, signal);

  it('stages changes, also those before the first await that bypass the context', async () => {
    let seen: unknown[] = [];
    const host = await createCrossingHost({
      actions: {
        async add_items({ texts }: any, { data, caller }: any) {
          void data.update({ title: texts[0] });
          void host.widget.data.update({ items: { c: item('sync') } });
          seen.push(data.get(), host.widget.data.get(), caller);
          await Promise.resolve();
          void data.update({ items: { a: null } });
          seen.push(data.get(), host.widget.data.get());
          return { added: 1 };
        },
      } as never,
    });
    await expect(run(host, 'add_items', { texts: ['New'] })).resolves.toEqual({
      structuredContent: { added: 1 },
      patches: [{ title: 'New' }, { items: { c: item('sync') } }, { items: { a: null } }],
    });
    const staged = { title: 'New', items: { a: item('Milk'), b: item('Bread', 2), c: item('sync') } };
    expect(seen).toEqual([
      staged,
      staged,
      'agent',
      { title: 'New', items: { b: item('Bread', 2), c: item('sync') } },
      initial(),
    ]);
    expect(host.changes).toEqual([]);
    expect(host.widget.data.get()).toEqual(initial());
    expect(host.updates()).toEqual([]);
  });

  it('shows changes of others to a running action below its own', async () => {
    let proceed!: () => void;
    const host = await createCrossingHost({
      actions: {
        async count(_input: unknown, { data }: any) {
          void data.update({ title: 'Staged' });
          await new Promise<void>(resolve => (proceed = resolve));
          return { items: Object.keys(data.get().items).length, title: data.get().title };
        },
      } as never,
    });
    const result = run(host, 'count');
    await arrive();
    host.connection.notify('upmade/data/changed', { patch: { title: 'Theirs', items: { b: null } }, origin: 'remote' });
    await arrive();
    proceed();
    await expect(result).resolves.toMatchObject({ structuredContent: { items: 1, title: 'Staged' } });
  });

  it('sends what the person did before its result', async () => {
    const host = await createCrossingHost({ actions: { count: () => ({ items: 1 }) } as never });
    void host.widget.data.update({ title: '1' });
    void host.widget.data.update({ title: '2' });
    await run(host, 'count');
    const messages = host.messages.map(message => JSON.parse(message as string)).slice(2);
    expect(messages.map(({ method, result }) => method ?? Object.keys(result))).toEqual([
      'upmade/data/update',
      'upmade/data/update',
      ['structuredContent', 'patches'],
    ]);
  });

  it.each([
    [
      'throws',
      () => {
        throw new Error('No such row');
      },
      'No such row',
    ],
    ['rejects', () => Promise.reject(new Error('Too late')), 'Too late'],
    ['returns no JSON', () => ({ when: new Date() }), '"/when" must be JSON, not a Date.'],
    [
      'made an update that was refused',
      (_input: unknown, { data }: any) => void data.update({ title: NaN }),
      '"/title" must be JSON, not NaN.',
    ],
  ])('reports an error and drops all changes if the handler %s', async (_name, handler, message) => {
    const host = await createCrossingHost({
      actions: {
        count(input: unknown, actionContext: any) {
          void actionContext.data.update({ title: 'Dropped' });
          return handler(input, actionContext);
        },
      } as never,
    });
    await expect(run(host, 'count')).resolves.toEqual({ isError: true, message, patches: [] });
    expect(host.widget.data.get()).toEqual(initial());
  });

  it('ends the staging when the handler throws before its first await', async () => {
    const host = await createCrossingHost({
      actions: {
        count() {
          throw new Error('x');
        },
      } as never,
    });
    await run(host, 'count');
    void host.widget.data.update({ title: 'Mine' });
    await arrive();
    expect(host.updates()).toHaveLength(1);
  });

  it.each(['unknown', 'constructor', '__proto__'])('has no action "%s"', async name => {
    const host = await createCrossingHost({ actions: { count: () => ({ items: 1 }) } as never });
    await expect(run(host, name)).resolves.toEqual({
      isError: true,
      message: `The widget has no action "${name}".`,
      patches: [],
    });
  });

  it('may return nothing', async () => {
    const host = await createCrossingHost({ actions: { count: () => undefined } as never });
    await expect(run(host, 'count')).resolves.toEqual({ patches: [] });
  });

  it('refuses late updates of an action that has ended', async () => {
    let late!: Promise<void>;
    const host = await createCrossingHost({
      actions: {
        count(_input: unknown, { data }: any) {
          late = new Promise((resolve, reject) =>
            setTimeout(() => data.update({ title: 'x' }).then(resolve, reject), 10),
          );
          return { items: 1 };
        },
      } as never,
    });
    await run(host, 'count');
    const refused = expect(late).rejects.toMatchObject({ code: 'gone' });
    await jest.advanceTimersByTimeAsync(10);
    await refused;
  });

  it('limits its changes to 1 MB together', async () => {
    const host = await createCrossingHost({
      actions: {
        count(_input: unknown, { data }: any) {
          void data.update({ title: 'x'.repeat(600_000) });
          void data.update({ title: 'y'.repeat(600_000) });
        },
      } as never,
    });
    await expect(run(host, 'count')).resolves.toMatchObject({
      isError: true,
      message: expect.stringContaining('1 MB'),
    });
  });

  it('aborts the signal when the caller stops', async () => {
    let signal!: AbortSignal;
    const host = await createCrossingHost({
      actions: {
        count: (_input: unknown, given: { signal: AbortSignal }) => {
          signal = given.signal;
          return new Promise(() => {});
        },
      } as never,
    });
    const controller = new AbortController();
    const result = run(host, 'count', {}, controller.signal);
    await arrive();
    controller.abort(new Error('Stop'));
    await expect(result).rejects.toThrow('Stop');
    await arrive();
    expect(signal.aborted).toBe(true);
  });
});

describe('exports', () => {
  it('return a file made from the current data', async () => {
    const host = await createCrossingHost({
      exports: { txt: ({ data }) => new Blob([data.title], { type: 'text/plain' }) },
    });
    void host.widget.data.update({ title: 'Mine' });
    const { blob } = await host.connection.request('upmade/exports/run', { id: 'txt' });
    await expect(blob.text()).resolves.toBe('Mine');
    expect(blob.type).toBe('text/plain');
  });

  it('report what went wrong', async () => {
    const host = await createCrossingHost({ exports: { txt: () => 'text' as never } });
    await expect(host.connection.request('upmade/exports/run', { id: 'txt' })).rejects.toThrow('must return a Blob');
    await expect(host.connection.request('upmade/exports/run', { id: 'pdf' })).rejects.toThrow('no export "pdf"');
  });
});

describe('migrations', () => {
  const migrations = {
    2: (data: any) => ({ ...data, steps: [...(data.steps ?? []), 2] }),
    3: (data: any) => ({ ...data, steps: [...data.steps, 3] }),
  };
  const convert = async (
    given: Record<number, (data: any) => unknown>,
    version: number,
    data: object = { title: 'A' },
  ) => {
    const host = createRawHost({});
    await connect({ migrations: given });
    return host.connection.request('upmade/data/convert', { data: data as never, version, targetVersion: 3 });
  };

  it('run one after the other from the stored version', async () => {
    await expect(convert(migrations, 1)).resolves.toEqual({ data: { title: 'A', steps: [2, 3] } });
    await expect(convert(migrations, 2, { steps: [] })).resolves.toEqual({ data: { steps: [3] } });
    await expect(convert(migrations, 3)).resolves.toEqual({ data: { title: 'A' } });
  });

  it('work before the page has its data', async () => {
    const host = createRawHost(
      {},
      {
        'ui/initialize': async () => {
          const { data } = await host.connection.request('upmade/data/convert', {
            data: {},
            version: 1,
            targetVersion: 3,
          });
          return { protocolVersion: 1, widget: { id: 'a.b', objectId: 'w1' }, data, context, services: [] };
        },
      },
    );
    expect((await connect({ migrations })).data.get()).toEqual({ steps: [2, 3] });
  });

  it.each([
    ['a step is missing', { 3: migrations[3] }, 'version 2. connect() got no migrations[2].'],
    [
      'a step changes its input',
      { ...migrations, 2: (data: any) => ((data.title = 'B'), data) },
      'version 2. Cannot assign to read only',
    ],
    ['a step returns null values', { ...migrations, 3: () => ({ a: null }) }, 'version 3. "/a" must not be null'],
    ['a step returns nothing', { ...migrations, 2: () => undefined }, 'version 2. The value must be JSON'],
    [
      'a step is asynchronous',
      { ...migrations, 2: async () => ({}) },
      'version 2. The value must be JSON, not a Promise',
    ],
  ])('fail if %s', async (_name, given, message) => {
    await expect(convert(given, 1)).rejects.toThrow(`The data could not be converted to ${message}`);
  });
});

describe('context', () => {
  it('merges changes and reports them', async () => {
    const { widget, connection } = await createCrossingHost();
    const listener = jest.fn();
    const unsubscribe = widget.onContextChange(listener);
    connection.notify('ui/notifications/host-context-changed', { active: false, size: { width: 1, height: 2 } });
    await arrive();
    expect(widget.context).toEqual({ ...context, active: false, size: { width: 1, height: 2 } });
    expect(listener.mock.calls).toEqual([[widget.context]]);
    unsubscribe();
    connection.notify('ui/notifications/host-context-changed', { active: true });
    await arrive();
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe('the board’s services', () => {
  it('send a summary when it changed, at most 300 characters', async () => {
    const { widget, sent } = await createCrossingHost();
    widget.setSummary('1 of 2 done');
    widget.setSummary('1 of 2 done');
    widget.setSummary('x'.repeat(400));
    await arrive();
    expect(sent('upmade/summary')).toEqual([{ text: '1 of 2 done' }, { text: 'x'.repeat(300) }]);
  });

  it('store files and load them', async () => {
    const stored: Blob[] = [];
    createRawHost(initial(), {
      'upmade/assets/put': ({ blob }) => ({ id: String(stored.push(blob) - 1) }),
      'upmade/assets/get': ({ id }) => ({ blob: stored[Number(id)]! }),
      'upmade/resources/get': ({ name }) => ({ blob: new Blob([name]) }),
    });
    const widget = await connect<Checklist>();
    const blob = new Blob(['image']);
    const reference = await widget.assets.put(blob);
    expect(reference).toEqual({ $asset: '0' });
    await expect(widget.assets.get(reference)).resolves.toBe(blob);
    await expect(widget.resources.load('words')).resolves.toEqual(new TextEncoder().encode('words'));
  });

  it('tell the board about the latest changes before they load a file', async () => {
    const order: string[] = [];
    createRawHost(initial(), {
      'upmade/data/update': ({ patches: [patch] }) => {
        order.push('update');
        return { patch: patch! };
      },
      'upmade/assets/get': () => {
        order.push('get');
        return { blob: new Blob(['image']) };
      },
    });
    const widget = await connect<Checklist>();
    void widget.data.update({ title: 'A' });
    void widget.data.update({ title: 'B' });
    await widget.assets.get({ $asset: 'x' });
    expect(order).toEqual(['update', 'update', 'get']);
  });

  it('download files', async () => {
    const download = jest.fn(() => ({}) as Record<string, never>);
    createRawHost(initial(), { 'ui/download-file': download });
    const widget = await connect<Checklist>();
    const blob = new Blob(['x']);
    await expect(widget.files.save(blob, 'list.txt')).resolves.toBeUndefined();
    expect(download).toHaveBeenCalledWith({ blob, name: 'list.txt' }, expect.anything());
  });

  it('call services of the app, with files both ways', async () => {
    const result = new Blob(['result']);
    const call = jest.fn(async ({ input }: { input?: any }) => ({ output: { image: input.image, result } }));
    createRawHost(initial(), { 'upmade/services/call': call });
    const widget = await connect<Checklist>();
    expect(widget.services.has('translate')).toBe(true);
    expect(widget.services.has('other' as never)).toBe(false);
    const image = new Blob(['image']);
    await expect(widget.services.call('translate', { image } as never)).resolves.toEqual({ image, result });
    expect(call.mock.calls[0]![0]).toEqual({ name: 'translate', input: { image } });
  });

  it('stop a service call with its signal', async () => {
    const aborted = jest.fn();
    createRawHost(initial(), {
      'upmade/services/call': (_params, signal) => {
        signal.addEventListener('abort', aborted);
        return new Promise(() => {});
      },
    });
    const widget = await connect<Checklist>();
    const controller = new AbortController();
    const call = widget.services.call('translate', { text: 'x' }, { signal: controller.signal });
    await arrive();
    controller.abort();
    await expect(call).rejects.toMatchObject({ name: 'AbortError' });
    await arrive();
    expect(aborted).toHaveBeenCalled();
  });
});
