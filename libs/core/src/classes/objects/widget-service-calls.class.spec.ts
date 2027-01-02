import { WidgetPeer, createDefinition, useSameRealmClone } from '../../__fixtures__/widget-board';
import { WidgetPage, settle } from '../../__fixtures__/widget-page';
import type { UpmadeWidgetDefinition, UpmadeWidgetServiceContext } from '../../interfaces/widget.interface';
import type { UpmadeWidgetObject } from './widget-object.class';

const definition = createDefinition({
  actions: { run: { description: 'Runs it.', inputSchema: { type: 'object' } } },
  permissions: {
    services: {
      'remove-background': {
        reason: 'Removes the background.',
        inputSchema: {
          type: 'object',
          required: ['image'],
          properties: { image: { type: 'object', properties: { type: { pattern: '^image/' }, size: { maximum: 10 } } }, tolerance: { type: 'number' } },
        },
        outputSchema: { type: 'object', required: ['image'], properties: { image: { type: 'object', required: ['type', 'size'] } } },
      },
      free: { reason: 'Anything.' },
      missing: { reason: 'Not provided.' },
    },
  },
} as Partial<UpmadeWidgetDefinition>);

type Service = (input: any, context: UpmadeWidgetServiceContext) => unknown;

const png = (content: string): Blob => new Blob([content], { type: 'image/png' });
const forever = (): Promise<never> => new Promise(() => undefined);

describe('UpmadeWidgetServiceCalls', () => {
  let restoreClone: () => void;
  let logged: jest.SpyInstance;
  let peer: WidgetPeer;
  let object: UpmadeWidgetObject;
  let page: WidgetPage;

  const open = async (services: Record<string, Service>): Promise<void> => {
    peer = await WidgetPeer.create('me', { widgets: [{ widget: definition, services }] });
    object = peer.add();
    page = await WidgetPage.openReady(object);
  };
  const call = (name: string, input?: unknown, ...files: Blob[]): Promise<any> => page.request('upmade/services/call', { name, input }, ...files);

  beforeEach(() => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    logged = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    restoreClone = useSameRealmClone();
  });

  afterEach(() => {
    peer.core.widgetManager.disconnect();
    peer.close();
    restoreClone();
    jest.restoreAllMocks();
  });

  it('passes files in both directions and says who calls', async () => {
    const service = jest.fn(async ({ image }: { image: Blob }, _context: UpmadeWidgetServiceContext) => ({ image: png(`${image.size}!`), note: undefined }));
    await open({ 'remove-background': service });

    const { output } = await call('remove-background', { image: { $blob: 0 } }, png('photo'));
    expect(output.image).toBeInstanceOf(Blob);
    expect(output.image.size).toBe(2);
    expect(service).toHaveBeenCalledWith({ image: expect.any(Blob) }, { objectId: object.id, caller: 'user', signal: expect.any(AbortSignal) });
  });

  it('refuses a service that the app does not provide or the widget did not ask for', async () => {
    await open({ free: () => 1, other: () => 1 });

    await expect(call('missing')).rejects.toMatchObject({ code: 'not-allowed', message: 'The app doesn\'t provide the service "missing".' });
    await expect(call('other')).rejects.toMatchObject({ code: 'not-allowed' });
    await expect(call('constructor')).rejects.toMatchObject({ code: 'not-allowed' });
  });

  it('checks the input before the service runs, files by their type and size', async () => {
    const service = jest.fn();
    await open({ 'remove-background': service });

    await expect(call('remove-background', {})).rejects.toMatchObject({ code: 'invalid' });
    await expect(call('remove-background', { image: 'x' })).rejects.toMatchObject({ code: 'invalid', path: '/image' });
    await expect(call('remove-background', { image: { $blob: 0 } }, new Blob(['x'], { type: 'text/html' }))).rejects.toMatchObject({ code: 'invalid', path: '/image/type' });
    await expect(call('remove-background', { image: { $blob: 0 } }, png('x'.repeat(11)))).rejects.toMatchObject({ code: 'invalid', path: '/image/size' });
    expect(service).not.toHaveBeenCalled();
  });

  it.each([
    ['a result that does not match', 'remove-background', () => ({ image: 'x' }), /invalid result\. "output\.image" must be an object/],
    ['no result where one is declared', 'remove-background', () => undefined, /invalid result/],
    ['a result that is not JSON', 'free', () => ({ when: new Date() }), /"output\.when" must be JSON, not a Date/],
    ['an error', 'free', () => Promise.reject(new Error('The quota is used up.')), /^The quota is used up\.$/],
    ['an error at once', 'free', () => { throw new Error('Broken.'); }, /^Broken\.$/],
    ['something else than an error', 'free', () => Promise.reject({ status: 500 }), /^The service "free" failed\.$/],
  ])('reports %s as a failure, without its stack', async (_what, name, service, message) => {
    await open({ [name]: service });

    const error = await call(name, { image: { $blob: 0 } }, png('x')).catch(reason => reason);
    expect(error).toEqual({ code: 'failed', message: expect.stringMatching(message) });
    expect(logged).toHaveBeenCalledWith(expect.stringContaining(`"${name}"`), expect.anything());
  });

  it('returns nothing if the service does, and JSON of any kind', async () => {
    await open({ free: input => (input.list ? [1, null, { a: true }] : undefined) });

    await expect(call('free')).resolves.toEqual({});
    await expect(call('free', { list: true })).resolves.toEqual({ output: [1, null, { a: true }] });
  });

  it('calls the function that is registered now', async () => {
    await open({ free: () => 'old' });
    const { token } = page;
    peer.engine.widgets = [{ widget: definition, services: { free: () => 'new' } }];
    peer.core.widgetManager.update();

    await expect(call('free')).resolves.toEqual({ output: 'new' });
    peer.engine.widgets = [{ widget: definition }];
    await expect(call('free')).rejects.toMatchObject({ code: 'not-allowed' });
    expect(page.token).toBe(token);
  });

  it('tells the page which services there are', async () => {
    peer = await WidgetPeer.create('me', { widgets: [{ widget: definition, services: { free: () => 1, other: () => 1 } }] });
    page = await WidgetPage.open(peer.add());

    expect((await page.connect()).services).toEqual(['free']);
  });

  describe('stopping', () => {
    let signal: AbortSignal;

    beforeEach(() =>
      open({
        free: (_input, context) => {
          ({ signal } = context);
          return forever();
        },
      }),
    );

    it('stops when the widget cancels the call', async () => {
      void call('free');
      await settle();
      expect(signal.aborted).toBe(false);
      page.notify('notifications/cancelled', { requestId: 2 });
      await settle();

      expect(signal.aborted).toBe(true);
      expect(logged).not.toHaveBeenCalled();
    });

    it('stops when the widget is removed', async () => {
      void call('free');
      await settle();
      peer.core.removeObject(object);
      peer.core.widgetManager.update();
      await settle();

      expect(signal.aborted).toBe(true);
    });

    it('stops with the action of an agent that it is part of', async () => {
      const controller = new AbortController();
      let answer: unknown;
      page.answer = async () => {
        answer = await call('free').catch(error => error);
        return {};
      };
      const action = object.session.callAction('run', {}, { caller: 'agent', signal: controller.signal });
      await settle();
      expect(signal.aborted).toBe(false);

      controller.abort(new Error('stopped'));
      await expect(action).rejects.toThrow('stopped');
      await settle();
      expect(signal.aborted).toBe(true);
      expect(answer).toEqual({ code: 'failed', message: 'The service "free" was cancelled.' });
    });

    it('goes on when only one of two actions is stopped', async () => {
      const controller = new AbortController();
      page.answer = forever;
      const first = object.session.callAction('run', {}, { caller: 'agent', signal: controller.signal });
      void object.session.callAction('run', {}).catch(() => undefined);
      await settle();
      void call('free').catch(() => undefined);
      await settle();

      controller.abort();
      await expect(first).rejects.toBeDefined();
      expect(signal.aborted).toBe(false);
    });
  });

  it.each([
    [['agent'], 'agent'],
    [['app'], 'app'],
    [['app', 'agent'], 'agent'],
  ] as const)('counts a call during actions of %j as one of the %s', async (callers, expected) => {
    const seen: string[] = [];
    await open({ free: (_input, { caller }) => void seen.push(caller) });
    const finish: (() => void)[] = [];
    page.answer = () => new Promise(resolve => finish.push(() => resolve({})));
    const actions = callers.map(caller => object.session.callAction('run', {}, { caller }));
    await settle();
    await call('free');
    finish.forEach(end => end());
    await Promise.all(actions);
    await call('free');

    expect(seen).toEqual([expected, 'user']);
  });
});
