import { createActorTools } from './agent-tools';
import { createModelIframe } from './canvas-tool-definitions';

/** read_iframe and update_iframe with a fake actor: input checks and the edits, before the action runs. */

const createActor = () => {
  const iframe = createModelIframe({ name: 'W', html: '<b>a</b><b>a</b>', css: 'p {}', script: 'go();' });
  const core = { store: { objects: { isReady: true, findById: (id: string) => (id === iframe.id ? iframe : null) } } };
  const actor = {
    kind: 'agent' as const,
    isAdded: true,
    _owner: core,
    perform: jest.fn().mockResolvedValue({ completed: true, objectIds: [iframe.id] }),
    observe: jest.fn(),
    _whenIdle: jest.fn().mockResolvedValue(undefined),
    _describeObjects: jest.fn(() => []),
  };
  return { actor, iframe };
};

const run = async (actor: ReturnType<typeof createActor>['actor'], name: string, input: unknown) =>
  JSON.parse(await createActorTools(actor as any, { iframes: true }).find(tool => tool.name === name)!.run(input));

describe('iframe tools', () => {
  it('are offered only with iframes', () => {
    const names = (iframes: boolean) => createActorTools(createActor().actor as any, { iframes }).map(tool => tool.name);
    expect(names(true)).toEqual(expect.arrayContaining(['read_iframe', 'update_iframe']));
    expect(names(false)).not.toContain('read_iframe');
    expect(names(false)).not.toContain('update_iframe');
  });

  it('turns edits into the new code of the edited parts only', async () => {
    const { actor, iframe } = createActor();
    const answer = await run(actor, 'update_iframe', {
      objectId: iframe.id,
      edits: [
        { part: 'script', find: 'go', replace: 'start' },
        { part: 'html', find: '</b><b>', replace: '</b> <b>' },
      ],
    });
    expect(answer).toMatchObject({ completed: true });
    expect(actor.perform).toHaveBeenCalledWith({ type: 'updateIframe', objectId: iframe.id, html: '<b>a</b> <b>a</b>', css: 'p {}', script: 'start();' }, {});
  });

  it('rejects edits that do not match exactly once, without acting', async () => {
    const { actor, iframe } = createActor();
    expect(await run(actor, 'update_iframe', { objectId: iframe.id, edits: [{ part: 'html', find: '<b>a</b>', replace: '' }] })).toMatchObject({
      reason: 'invalid-input',
      message: 'edits[0].find occurs 2 times in the html. Include more surrounding code so it occurs once.',
    });
    expect(await run(actor, 'update_iframe', { objectId: iframe.id, edits: [{ part: 'css', find: 'div', replace: '' }] })).toMatchObject({
      reason: 'invalid-input',
      message: 'edits[0].find does not occur in the css. Call read_iframe to see the current code.',
    });
    expect(await run(actor, 'update_iframe', { objectId: iframe.id, css: '', edits: [{ part: 'css', find: 'p', replace: 'q' }] })).toMatchObject({
      reason: 'invalid-input',
    });
    expect(await run(actor, 'update_iframe', { objectId: iframe.id })).toMatchObject({ reason: 'invalid-input' });
    expect(await run(actor, 'update_iframe', { objectId: iframe.id, name: ' ' })).toMatchObject({ reason: 'invalid-input' });
    expect(await run(actor, 'update_iframe', { objectId: iframe.id, html: 'x'.repeat(200_001) })).toMatchObject({ reason: 'invalid-input' });
    expect(actor.perform).not.toHaveBeenCalled();
  });

  it('refuses unknown objects', async () => {
    const { actor } = createActor();
    expect(await run(actor, 'update_iframe', { objectId: 'nope', html: '' })).toMatchObject({ completed: false, reason: 'invalid-target', objectIds: ['nope'] });
    expect(await run(actor, 'read_iframe', { objectId: 'nope' })).toMatchObject({ completed: false, reason: 'invalid-target' });
  });

  describe('while the model writes an update', () => {
    /** An actor whose loading action runs like the executor: it starts at once and waits for its fill. */
    const createLoadingActor = () => {
      const created = createActor();
      const fills: Promise<unknown>[] = [];
      created.actor.perform.mockImplementation(async (action: any) => {
        if (!action.fill) {
          return { completed: true, objectIds: [action.objectId] };
        }
        const filling = action.fill();
        fills.push(filling);
        try {
          await filling;
          return { completed: true, objectIds: [action.objectId] };
        } catch {
          return { completed: false, reason: 'aborted' };
        }
      });
      const begin = () => createActorTools(created.actor as any, { iframes: true }).find(tool => tool.name === 'update_iframe')!.begin!({});
      return { ...created, fills, begin };
    };

    it('shows the iframe as loading once its whole ID is written, and fills that action in', async () => {
      const { actor, iframe, fills, begin } = createLoadingActor();
      const call = begin();
      call.update(`{"objectId": "${iframe.id.slice(0, 4)}`);
      expect(actor.perform).not.toHaveBeenCalled();
      call.update(`{"objectId": "${iframe.id}", "edits": [`);
      expect(actor.perform).toHaveBeenCalledTimes(1);
      expect(actor.perform.mock.calls[0][0]).toMatchObject({ type: 'updateIframe', objectId: iframe.id, fill: expect.any(Function) });

      const input = { objectId: iframe.id, edits: [{ part: 'script', find: 'go', replace: 'start' }] };
      expect(JSON.parse(await call.finish(input))).toMatchObject({ completed: true });
      // The edits did not wait for the actor to be idle: its loading action is still running then.
      expect(actor._whenIdle).not.toHaveBeenCalled();
      expect(actor.perform).toHaveBeenCalledTimes(1);
      await expect(fills[0]).resolves.toEqual({ type: 'updateIframe', objectId: iframe.id, html: '<b>a</b><b>a</b>', css: 'p {}', script: 'start();' });
    });

    it('rolls the loading back when the input is invalid or the call is cancelled', async () => {
      const { iframe, fills, begin } = createLoadingActor();
      const invalid = begin();
      invalid.update(`{"objectId": "${iframe.id}", "name": " "`);
      expect(JSON.parse(await invalid.finish({ objectId: iframe.id, name: ' ' }))).toMatchObject({ reason: 'invalid-input' });
      await expect(fills[0]).rejects.toThrow();

      const cancelled = begin();
      cancelled.update(`{"objectId": "${iframe.id}"`);
      await cancelled.cancel();
      await expect(fills[1]).rejects.toThrow();
    });

    it('does not show loading for other objects', async () => {
      const { actor, begin } = createLoadingActor();
      const call = begin();
      call.update('{"objectId": "nope", "html": "x"');
      expect(JSON.parse(await call.finish({ objectId: 'nope', html: 'x' }))).toMatchObject({ reason: 'invalid-target' });
      expect(actor.perform).not.toHaveBeenCalled();
    });
  });
});
