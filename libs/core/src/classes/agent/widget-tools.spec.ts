import { syncAll, useSameRealmClone, createDefinition, WidgetPeer } from '../../__fixtures__/widget-board';
import { settle, WidgetPage } from '../../__fixtures__/widget-page';
import type { UpmadeAgentToolsOptions } from '../../interfaces/agent.interface';
import type { UpmadeWidgetDefinition, UpmadeWidgetRegistration } from '../../interfaces/widget.interface';
import { createScriptedTransport, type UpmadeScriptedStep } from '../chat/scripted-transport';
import { UpmadeChatSession } from '../chat/chat-session.class';
import { UpmadeShape } from '../objects/shape.class';
import type { UpmadeWidgetObject } from '../objects/widget-object.class';
import { UpmadeAgent } from './agent.class';
import { UpmadeUserActor } from './user-actor.class';

// The widget tools and actions on a real board. Only the code of the widgets is played by the specs.

const ACTIONS = {
  add_items: {
    description: 'Adds tasks.',
    inputSchema: { type: 'object', required: ['texts'], additionalProperties: false, properties: { texts: { type: 'array', items: { type: 'string' } } } },
    outputSchema: { type: 'object' },
    examples: [{ texts: ['Book a room'] }],
  },
  count: { description: 'Counts the tasks.', inputSchema: { type: 'object' }, annotations: { readOnlyHint: true } },
};
const CHECKLIST: Partial<UpmadeWidgetDefinition> = {
  title: { en: 'Checklist', de: 'Checkliste' },
  size: { width: 320, height: 400, minWidth: 240, minHeight: 160 },
  actions: ACTIONS,
  exports: { txt: { title: { en: 'Text', de: 'Textdatei' }, extension: 'txt', mimeType: 'text/plain' } },
  agents: { instructions: 'Add tasks with add_items.' },
};
const checklist = (overrides: Partial<UpmadeWidgetDefinition> = {}) => createDefinition({ ...CHECKLIST, ...overrides });

/** What the checklist does when an action is called. */
const addItems = (method: string, { name, arguments: input }: any) => {
  if (method !== 'tools/call') {
    return {};
  }
  return name === 'add_items'
    ? { patches: [{ items: Object.fromEntries(input.texts.map((text: string) => [text.toLowerCase(), { text }])) }], structuredContent: { added: input.texts.length } }
    : { structuredContent: 2 };
};

describe('agents and widgets', () => {
  let restoreClone: () => void;
  let peers: WidgetPeer[];

  beforeAll(() => (restoreClone = useSameRealmClone()));
  afterAll(() => restoreClone());
  beforeEach(() => (peers = []));
  afterEach(() => {
    jest.restoreAllMocks();
    peers.forEach(peer => peer.close());
  });

  const open = async (widgets: UpmadeWidgetRegistration[] = [checklist()], userId = 'me'): Promise<WidgetPeer> => {
    const peer = await WidgetPeer.create(userId, { widgets });
    peers.push(peer);
    return peer;
  };
  const addAgent = (peer: WidgetPeer, name = 'Ada'): UpmadeAgent => peer.core.agentManager.add(new UpmadeAgent({ id: name, name, position: { x: 0, y: 0 } }));
  const addUser = (peer: WidgetPeer): UpmadeUserActor => {
    const actor = new UpmadeUserActor('chat');
    actor._attach(peer.core);
    return actor;
  };
  const names = (actor: UpmadeAgent | UpmadeUserActor, options?: UpmadeAgentToolsOptions) => actor.tools(options).map(({ name }) => name);
  const start = (actor: UpmadeAgent | UpmadeUserActor, name: string, input: unknown, signal?: AbortSignal) =>
    actor
      .tools({ instant: true })
      .find(tool => tool.name === name)!
      .run(input, signal ? { signal } : undefined)
      .then(answer => JSON.parse(answer));
  const run = async (...args: Parameters<typeof start>) => {
    const answer = start(...args);
    await settle();
    return answer;
  };
  const select = (peer: WidgetPeer, object: UpmadeWidgetObject) => peer.core.selectObjects([object]);

  describe('the offer', () => {
    it('has the widget tools only if agents may use a widget', async () => {
      const offered = addAgent(await open([checklist(), { widget: checklist({ id: 'acme.secret' }), agents: false }]));
      expect(names(offered)).toEqual(expect.arrayContaining(['create_widget', 'read_widget', 'update_widget', 'call_widget']));
      expect(names(offered, { widgets: false }).filter(name => name.endsWith('_widget'))).toEqual([]);
      expect(names(offered, { only: ['read_widget', 'x_call_widget'], prefix: 'x_' })).toEqual(['x_read_widget', 'x_call_widget']);

      const create = offered.tools().find(({ name }) => name === 'create_widget')!;
      expect((create.inputSchema.properties as any).widget).toEqual({
        type: 'string',
        enum: ['acme.checklist'],
        description: 'The installed widgets:\n- acme.checklist: Checklist. A list of tasks.',
      });
      // The app or its server can leave other tools out.
      expect(create.description).not.toMatch(/create_(?!widget)/);

      for (const widgets of [[], [{ widget: checklist(), agents: false }]]) {
        const agent = addAgent(await open(widgets));
        expect(names(agent).filter(name => name.endsWith('_widget'))).toEqual([]);
        expect(agent.tools().find(({ name }) => name === 'observe_canvas')!.description).not.toContain('widget');
      }
    });

    it('warns if the tools were made before the widgets were known', async () => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
      const early = (options?: UpmadeAgentToolsOptions) => {
        const agent = new UpmadeAgent({ name: 'Early', position: { x: 0, y: 0 } });
        expect(names(agent, options)).not.toContain('create_widget');
        return agent;
      };
      const peer = await open();
      const chatting = new UpmadeAgent({ name: 'Chatting', position: { x: 0, y: 0 } });
      expect(new UpmadeChatSession({ transport: createScriptedTransport(['Hi']), agent: chatting }).tools).not.toEqual([]);
      peer.core.agentManager.add(chatting);
      peer.core.agentManager.add(early({ widgets: false }));
      peer.core.agentManager.add(early({ only: ['observe_canvas'] }));
      (await open([])).core.agentManager.add(early());
      expect(warn).not.toHaveBeenCalled();

      peer.core.agentManager.add(early());
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('Call it after addAgent().'));
    });

    it("refuses an app's own tool with the same name", async () => {
      const peer = await open();
      const own = { name: 'create_widget', description: 'Mine', inputSchema: { type: 'object', properties: {} } as any, run: async () => 'ok' };
      const session = new UpmadeChatSession({ transport: createScriptedTransport(['Done']), tools: [own] });
      session._attach(peer.core);
      const result = await session.send('Hi');
      expect(result).toMatchObject({ status: 'error' });
      expect((result as any).error.message).toBe('The chat tool "create_widget" clashes with a canvas tool. Rename your tool.');

      const other = new UpmadeChatSession({ transport: createScriptedTransport(['Done']), tools: [own] });
      other._attach((await open([])).core);
      expect(await other.send('Hi')).toMatchObject({ status: 'completed' });
    });
  });

  describe('create_widget', () => {
    it('places a widget and returns its guide', async () => {
      const peer = await open();
      const answer = await run(addAgent(peer), 'create_widget', { widget: 'acme.checklist', x: 120, y: 80, name: 'Tasks' });
      expect(answer).toEqual({
        completed: true,
        objectIds: [expect.any(String)],
        objects: [
          expect.objectContaining({
            type: 'widget',
            name: 'Tasks',
            x: 120,
            y: 80,
            width: 320,
            height: 400,
            widget: { id: 'acme.checklist', title: 'Checklist', availability: 'ready' },
          }),
        ],
        guide: {
          widget: 'acme.checklist',
          instructions: 'Add tasks with add_items.',
          actions: {
            add_items: { description: 'Adds tasks.', input: ACTIONS.add_items.inputSchema, examples: [{ texts: ['Book a room'] }] },
            count: { description: 'Counts the tasks.', input: { type: 'object' } },
          },
          dataAccess: 'write',
          dataFormat: checklist().data.schema,
          exports: { txt: 'Text' },
          exportHint: "The user downloads these with Export in the widget's titlebar.",
          limits: 'An answer can have at most 50,000 characters of data or result. Larger data comes in parts, and the message says how to go on.',
        },
      });
      expect(peer.widget(answer.objectIds[0])!.userId).toBe('Ada');
    });

    it.each([
      ['an object', { title: 'Trip' }],
      ['a JSON string', '{"title":"Trip"}'],
    ])('fills it with data given as %s, without the guide', async (_name, data) => {
      const peer = await open();
      const answer = await run(addAgent(peer), 'create_widget', { widget: 'acme.checklist', x: 0, y: 0, data });
      expect(answer).toMatchObject({ completed: true });
      expect(answer).not.toHaveProperty('guide');
      expect(peer.widget(answer.objectIds[0])!.data).toEqual({ title: 'Trip', items: {} });
    });

    it('keeps it usable if it is asked for too small', async () => {
      const peer = await open();
      const { objects } = await run(addAgent(peer), 'create_widget', { widget: 'acme.checklist', x: 0, y: 0, width: 50, height: 300 });
      expect(objects[0]).toMatchObject({ width: 240, height: 300 });
    });

    it.each([
      [{ widget: 'acme.other' }, 'invalid-input', '"widget" must be one of acme.checklist, acme.log.'],
      [{ data: '[1]' }, 'invalid-input', '"data" must be a JSON object.'],
      [{ data: '{' }, 'invalid-input', expect.stringMatching(/^"data" is not valid JSON: /)],
      [{ data: { title: 5 } }, 'invalid-input', '"title" must be a string.'],
      [{ width: 0 }, 'invalid-input', '"width" must be greater than 0.'],
      [{ widget: 'acme.log', data: {} }, 'not-allowed', 'Agents can change the widget "acme.log" only with its actions.'],
    ])('refuses %j', async (input, reason, message) => {
      const peer = await open([checklist(), checklist({ id: 'acme.log', agents: { data: 'read' } })]);
      const answer = await run(addAgent(peer), 'create_widget', { widget: 'acme.checklist', x: 0, y: 0, ...input });
      expect(answer).toMatchObject({ completed: false, reason, message, hint: expect.any(String) });
      expect(peer.map.allObjects()).toEqual([]);
    });

    it('leaves parts out of a guide that is too long', async () => {
      const many = (length: number) => [{ texts: ['x'.repeat(length)] }];
      const peer = await open([
        checklist({ actions: { add_items: { ...ACTIONS.add_items, examples: many(30_000) } } }),
        checklist({ id: 'acme.huge', actions: {}, data: { ...checklist().data, schema: { type: 'object', description: 'x'.repeat(30_000) } } }),
      ]);
      const agent = addAgent(peer);
      const first = await run(agent, 'read_widget', { widget: 'acme.checklist' });
      expect(first.guide.actions.add_items).toEqual({ description: 'Adds tasks.', input: ACTIONS.add_items.inputSchema });
      expect(first.guide).toHaveProperty('dataFormat');
      expect(first.message).toBe('The guide is too long, so it lacks the examples. Wrong input is refused with a message that says why.');

      const second = await run(agent, 'read_widget', { widget: 'acme.huge' });
      expect(second.guide).not.toHaveProperty('dataFormat');
      expect(second.guide.dataAccess).toBe('write');
      expect(second.message).toContain('so it lacks dataFormat.');
    });
  });

  describe('read_widget', () => {
    it('returns the guide and the data', async () => {
      const peer = await open();
      peer.add({ id: 'w', data: { title: 'Trip', items: { a: { text: 'Pack' } } } });
      const agent = addAgent(peer);
      const answer = await run(agent, 'read_widget', { objectId: 'w' });
      expect(answer).toMatchObject({ completed: true, objectIds: ['w'], data: { title: 'Trip', items: { a: { text: 'Pack' } } } });
      expect(answer.guide).toEqual((await run(agent, 'read_widget', { widget: 'acme.checklist' })).guide);
      // Reading doesn't start the widget.
      expect(peer.widget('w')!.session.state).toBe('idle');
    });

    it('says so if the data can only be read', async () => {
      const peer = await open([checklist({ agents: { data: 'read' } })]);
      peer.add({ id: 'w' });
      const agent = addAgent(peer);
      expect(await run(agent, 'read_widget', { objectId: 'w' })).toMatchObject({
        guide: { dataAccess: 'read', dataFormat: { type: 'object' } },
        data: { title: 'To do' },
      });
      expect(await run(agent, 'update_widget', { objectId: 'w', data: { title: 'Trip' } })).toMatchObject({
        completed: false,
        reason: 'not-allowed',
        message: 'Agents can change the widget "acme.checklist" only with its actions.',
        hint: 'If the message names another way, use that. Otherwise leave these objects as they are and tell the user.',
      });
    });

    it('returns a part of the data without the guide', async () => {
      const peer = await open([checklist({ data: { version: 1, schema: { type: 'object' }, initial: { 'a/b': { 'c~d': [1, { e: 2 }] } } } })]);
      peer.add({ id: 'w' });
      const agent = addAgent(peer);
      const read = async (path: string) => run(agent, 'read_widget', { objectId: 'w', path });
      expect(await read('')).toEqual({ completed: true, objectIds: ['w'], data: { 'a/b': { 'c~d': [1, { e: 2 }] } } });
      expect(await read('/a~1b/c~0d/1/e')).toEqual({ completed: true, objectIds: ['w'], data: 2 });
      expect(await read('a')).toMatchObject({ reason: 'invalid-input', message: '"path" must be a JSON Pointer that starts with "/", e.g. "/pages/p1".' });
      expect(await read('/x/y')).toMatchObject({ reason: 'invalid-input', message: '"path": there is nothing at "/x". The data has "a~1b".' });
      expect(await read('/a~1b/c~0d/-1')).toMatchObject({ message: '"path": there is nothing at "/a~1b/c~0d/-1". "/a~1b/c~0d" is an array with 2 entries.' });
      expect(await read('/a~1b/c~0d/0/z')).toMatchObject({ message: '"path": there is nothing at "/a~1b/c~0d/0/z". "/a~1b/c~0d/0" is a single value.' });
      expect(await read('/constructor')).toMatchObject({ reason: 'invalid-input' });
    });

    describe('with data that is too long for an answer', () => {
      const text = (length: number) => 'x'.repeat(length);
      const openLong = async (data: object) => {
        const peer = await open([checklist({ data: { version: 1, schema: { type: 'object' }, initial: {} } })]);
        peer.add({ id: 'w', data });
        const agent = addAgent(peer);
        return (input: object = {}) => run(agent, 'read_widget', { objectId: 'w', ...input });
      };

      it('returns the entries that fit and how to read the others, until all are read', async () => {
        const keys = Array.from({ length: 700 }, (_, index) => `i${index}`).sort();
        const items = Object.fromEntries(keys.map((key, index) => [key, { text: text(70 + (index % 20)), done: false }]));
        const read = await openLong({ title: 'Trip', items });

        const whole = await read();
        expect(whole).toMatchObject({ completed: true, guide: { widget: 'acme.checklist' }, data: { title: 'Trip' } });
        expect(whole.data).not.toHaveProperty('items');
        expect(whole.message).toMatch(/^This answer covers entries 1 to 2 of 2\. Too long for it, read them with path: "\/items" \(7\d,\d{3} characters\)\.$/);

        const first = await read({ path: '/items' });
        const count = Object.keys(first.data).length;
        expect(JSON.stringify(first.data).length).toBeLessThanOrEqual(50_000);
        expect(JSON.stringify(first.data).length).toBeGreaterThan(49_800);
        expect(first.message).toBe(`This answer covers entries 1 to ${count} of 700. Go on with path "/items" and from "${keys[count]}".`);

        const second = await read({ path: '/items', from: keys[count] });
        expect(second).toEqual({ completed: true, objectIds: ['w'], data: expect.any(Object), message: `This answer covers entries ${count + 1} to 700 of 700.` });
        expect({ ...first.data, ...second.data }).toEqual(items);
      });

      it('goes on in the whole data, without the guide', async () => {
        const data = Object.fromEntries(Array.from({ length: 9 }, (_, index) => [`note "${index}"`, text(10_000)]));
        const read = await openLong(data);
        expect((await read()).message).toBe('This answer covers entries 1 to 4 of 9. Go on with from "note \\"4\\"".');
        const second = await read({ from: 'note "4"' });
        expect(second).not.toHaveProperty('guide');
        expect(Object.keys(second.data)).toEqual(['note "4"', 'note "5"', 'note "6"', 'note "7"']);
        expect(second.message).toMatch(/Go on with from "note \\"8\\""\.$/);
        expect(await read({ from: '' })).toHaveProperty('guide');
      });

      it('names at most 20 entries that are too long themselves', async () => {
        const read = await openLong(Object.fromEntries(Array.from({ length: 22 }, (_, index) => [`n/${index + 10}`, text(50_000)])));
        const { data, message } = await read({ path: '' });
        expect(data).toEqual({});
        expect(message).toMatch(/covers entries 1 to 20 of 22\. .*with path: "\/n~110" \(50,002 characters\), .*"\/n~129" \(50,002 characters\)\. Go on with from "n\/30"\.$/);
        expect(await read({ path: '/n~110' })).toMatchObject({ completed: false, message: '"/n~110" has 50,002 characters, more than the 50,000 of an answer.' });
      });

      it('returns entries of an array by position', async () => {
        const read = await openLong({ list: Array.from({ length: 60 }, () => text(1000)) });
        const { data, message } = await read({ path: '/list' });
        expect(Object.keys(data)).toHaveLength(49);
        expect(message).toBe('This answer covers entries 1 to 49 of 60. Go on with path "/list" and from "49".');
        expect(Object.keys((await read({ path: '/list', from: '49' })).data)[0]).toBe('49');
      });

      it('never lists keys without a way to the others', async () => {
        const read = await openLong({ items: Object.fromEntries(Array.from({ length: 25 }, (_, index) => [`i${index + 10}`, 1])) });
        const names = Array.from({ length: 20 }, (_, index) => `"i${index + 10}"`).join(', ');
        expect(await read({ path: '/items/x' })).toMatchObject({
          reason: 'invalid-input',
          message: `"path": there is nothing at "/items/x". "/items" has ${names} and 5 more. Read path "/items" to see all of them.`,
        });
        expect(await read({ path: '/items', from: 'x' })).toMatchObject({
          reason: 'invalid-input',
          message: `"from": there is no such key. "/items" has ${names} and 5 more. Read path "/items" to see all of them.`,
        });
      });
    });

    it.each([
      [{}, 'Give either "objectId" or "widget".'],
      [{ objectId: 'w', widget: 'acme.checklist' }, 'Give either "objectId" or "widget".'],
      [{ widget: 'acme.checklist', path: '/items' }, '"path" and "from" need "objectId".'],
      [{ widget: 'acme.checklist', from: 'a' }, '"path" and "from" need "objectId".'],
      [{ objectId: 'w', from: 5 }, '"from" must be a string.'],
    ])('refuses %j', async (input, message) => {
      const peer = await open();
      peer.add({ id: 'w' });
      expect(await run(addAgent(peer), 'read_widget', input)).toMatchObject({ completed: false, reason: 'invalid-input', message });
    });

    it('returns the summary of a widget that keeps its data to itself, and starts it for that', async () => {
      const peer = await open([checklist({ agents: { data: 'none' } })]);
      peer.add({ id: 'w' });
      const agent = addAgent(peer);
      const reading = start(agent, 'read_widget', { objectId: 'w' });
      await settle();
      const page = await WidgetPage.open(peer.widget('w')!);
      page.notify('upmade/summary', { text: '3 tasks' });
      await page.connect();

      const answer = await reading;
      expect(answer).toMatchObject({ completed: true, objectIds: ['w'], guide: { widget: 'acme.checklist' }, summary: '3 tasks' });
      expect(answer).not.toHaveProperty('data');
      expect(answer.guide).not.toHaveProperty('dataFormat');
      expect(answer.guide.dataAccess).toBe('none');
      expect(answer.guide.limits).toBe("An action's result can have at most 50,000 characters. Ask for less at once if there is more.");
      expect(await run(agent, 'read_widget', { objectId: 'w', path: '/items' })).toMatchObject({
        reason: 'not-allowed',
        message: 'Agents can\'t read the data of the widget "acme.checklist", only use its actions.',
        hint: expect.stringMatching(/^If the message names another way, use that\./),
      });
    });

    it('returns the guide also if such a widget does not start', async () => {
      const peer = await open([checklist({ agents: { data: 'none' } })]);
      const { session } = peer.add({ id: 'w' });
      const whenReady = session.whenReady.bind(session);
      jest.spyOn(session, 'whenReady').mockImplementation(options => whenReady({ ...options, time: 20 }));
      const answer = await run(addAgent(peer), 'read_widget', { objectId: 'w' });
      expect(answer).toMatchObject({ completed: true, guide: { widget: 'acme.checklist' }, message: 'The widget was not ready in time.' });
    });
  });

  describe('widgets that can not be used', () => {
    const use = (actor: UpmadeAgent | UpmadeUserActor) =>
      Promise.all([
        run(actor, 'read_widget', { objectId: 'w' }),
        run(actor, 'update_widget', { objectId: 'w', data: {} }),
        run(actor, 'call_widget', { objectId: 'w', action: 'add_items' }),
      ]);

    it.each(['agent', 'user'] as const)('names the reason to the %s', async kind => {
      const author = await open([checklist({ id: 'acme.gone' }), checklist({ id: 'acme.newer', data: { ...checklist().data, version: 2 } }), checklist({ id: 'acme.secret' })]);
      ['gone', 'newer', 'secret'].forEach(name => author.add({ id: name }, `acme.${name}`));
      const peer = await open([checklist(), checklist({ id: 'acme.newer' }), { widget: checklist({ id: 'acme.secret' }), agents: false }]);
      syncAll(author, peer);
      const actor = kind === 'agent' ? addAgent(peer) : addUser(peer);

      for (const [objectId, reason, message] of [
        ['gone', 'widget-unavailable', 'The widget "acme.gone" is not installed in this app.'],
        ['newer', 'widget-unavailable', 'The widget "acme.newer" needs a newer version than the one installed in this app.'],
        ['secret', 'not-allowed', 'The app does not let agents use the widget "acme.secret".'],
      ]) {
        for (const [name, input] of [
          ['read_widget', {}],
          ['update_widget', { data: {} }],
          ['call_widget', { action: 'add_items' }],
        ] as const) {
          expect(await run(actor, name, { objectId, ...input })).toMatchObject({ completed: false, reason, message, objectIds: [objectId] });
        }
      }
    });

    it('refuses other objects', async () => {
      const peer = await open();
      const shape = UpmadeShape.create(peer.core);
      shape.id = 'w';
      peer.core.addObject(shape);
      const agent = addAgent(peer);
      (await use(agent)).forEach(answer => expect(answer).toMatchObject({ completed: false, reason: 'invalid-target', objectIds: ['w'] }));
    });

    it('waits up to 15 seconds for a widget that does not load', async () => {
      const peer = await open();
      const { session } = peer.add({ id: 'w' });
      const whenReady = session.whenReady.bind(session);
      const waits = jest.spyOn(session, 'whenReady').mockImplementation(options => whenReady({ ...options, time: 20 }));
      const answer = await run(addAgent(peer), 'call_widget', { objectId: 'w', action: 'add_items', input: { texts: ['A'] } });
      expect(answer).toMatchObject({ completed: false, reason: 'widget-not-ready', objectIds: ['w'], message: 'The widget was not ready in time.' });
      expect(waits).toHaveBeenCalledWith(expect.objectContaining({ time: 15_000, writes: true }));
    });

    it('does not wait for a widget that was stopped', async () => {
      jest.spyOn(console, 'error').mockImplementation(() => undefined);
      const peer = await open();
      const object = peer.add({ id: 'w' });
      await WidgetPage.openReady(object, addItems);
      object.session.stop('it was noisy');
      const agent = addAgent(peer);
      expect(await run(agent, 'call_widget', { objectId: 'w', action: 'count' })).toMatchObject({
        reason: 'widget-not-ready',
        message: 'The widget was stopped. It has to be reloaded first.',
      });
      expect((await run(agent, 'observe_canvas', {})).objects[0].widget).toMatchObject({ availability: 'failed' });
      // The data is on the board, so it can still be used.
      expect(await run(agent, 'update_widget', { objectId: 'w', data: { title: 'Trip' } })).toMatchObject({ completed: true });
    });
  });

  describe('update_widget', () => {
    it.each([
      ['an object', { title: 'Trip', items: { a: null } }],
      ['a JSON string', '{"title":"Trip","items":{"a":null}}'],
    ])('merges a patch given as %s', async (_name, data) => {
      const peer = await open();
      peer.add({ id: 'w', data: { items: { a: { text: 'A' }, b: { text: 'B' } } } });
      expect(await run(addAgent(peer), 'update_widget', { objectId: 'w', data })).toEqual({ completed: true, objectIds: ['w'] });
      expect(peer.widget('w')!.data).toEqual({ title: 'Trip', items: { b: { text: 'B' } } });
      expect(peer.widget('w')!.session.state).toBe('idle');
    });

    it('changes nothing if the result does not fit the widget', async () => {
      const peer = await open([checklist(), checklist({ id: 'acme.log', agents: { data: 'none' } })]);
      peer.add({ id: 'w' });
      peer.add({ id: 'log' }, 'acme.log');
      const agent = addAgent(peer);
      expect(await run(agent, 'update_widget', { objectId: 'w', data: { title: 'Trip', items: { a: {} } } })).toMatchObject({
        completed: false,
        reason: 'invalid-input',
        message: expect.stringContaining('items.a'),
        hint: 'Fix the input as the message says and try again.',
      });
      expect(peer.widget('w')!.data).toEqual({ title: 'To do', items: {} });
      expect(agent.state.canUndo).toBe(false);
      expect(await run(agent, 'update_widget', { objectId: 'log', data: {} })).toMatchObject({ reason: 'not-allowed' });
    });

    it.each([
      [{}, 'Nothing changed.'],
      [{ title: 'To do' }, 'Nothing changed.'],
      [{ items: { x: null } }, 'Nothing changed. There is no "items.x" to remove.'],
      [{ title: 'Trip', items: { a: null, x: null, y: null } }, 'There is no "items.x", "items.y" to remove.'],
      [{ title: 'Trip', items: { a: null } }, undefined],
    ])('says what %j does not change', async (data, message) => {
      const peer = await open();
      peer.add({ id: 'w', data: { items: { a: { text: 'A' } } } });
      expect(await run(addAgent(peer), 'update_widget', { objectId: 'w', data })).toEqual({ completed: true, objectIds: ['w'], message });
    });

    it.each([
      [{ items: { x: { done: true } } }, '"items.x.text" is required. There is no "items.x" yet, so this would add it.'],
      [{ items: { a: { text: 5 } } }, '"items.a.text" must be a string.'],
      [{ title: 5 }, '"title" must be a string.'],
      [{ tags: [{}] }, '"tags[0].text" is required.'],
    ])('says whether %j was meant for something that is not there', async (data, message) => {
      const { schema, ...rest } = checklist().data;
      const tags = { type: 'array', items: { type: 'object', required: ['text'] } };
      const peer = await open([checklist({ data: { ...rest, schema: { ...schema, properties: { ...(schema.properties as object), tags } } } })]);
      peer.add({ id: 'w', data: { items: { a: { text: 'A' } }, tags: [{ text: 'A' }] } });
      expect(await run(addAgent(peer), 'update_widget', { objectId: 'w', data })).toMatchObject({ completed: false, reason: 'invalid-input', message });
    });

    it('converts older data first', async () => {
      const author = await open();
      author.add({ id: 'w', data: { title: 'Old' } });
      const peer = await open([checklist({ data: { ...checklist().data, version: 2 } })]);
      syncAll(author, peer);
      const answer = start(addAgent(peer), 'update_widget', { objectId: 'w', data: { items: { a: { text: 'A' } } } });
      await settle();
      await WidgetPage.openReady(peer.widget('w')!, (method, { data }) => (method === 'upmade/data/convert' ? { data: { ...data, title: 'New' } } : {}));
      expect(await answer).toMatchObject({ completed: true });
      expect(peer.widget('w')!.data).toEqual({ title: 'New', items: { a: { text: 'A' } } });
    });
  });

  describe('call_widget', () => {
    const openWidget = async (answer: WidgetPage['answer'] = addItems) => {
      const peer = await open();
      const page = await WidgetPage.openReady(peer.add({ id: 'w' }), answer);
      return { peer, page, agent: addAgent(peer) };
    };
    /** An action that runs until the spec ends it. */
    const openSlowWidget = async () => {
      let finish!: (result: unknown) => void;
      const opened = await openWidget((method, params) => (method === 'tools/call' ? new Promise(resolve => (finish = () => resolve(addItems(method, params)))) : {}));
      return { ...opened, finish: () => finish(undefined) };
    };
    const CALL = { objectId: 'w', action: 'add_items', input: { texts: ['Pack'] } };

    it.each([
      ['an object', { texts: ['Pack', 'Go'] }],
      ['a JSON string', '{"texts":["Pack","Go"]}'],
    ])('runs an action with input given as %s', async (_name, input) => {
      const { peer, page, agent } = await openWidget();
      expect(await run(agent, 'call_widget', { ...CALL, input })).toEqual({ completed: true, objectIds: ['w'], result: { added: 2 } });
      expect(peer.widget('w')!.data).toMatchObject({ items: { pack: { text: 'Pack' }, go: { text: 'Go' } } });
      expect(page.receivedAs('tools/call')).toEqual([{ name: 'add_items', arguments: { texts: ['Pack', 'Go'] }, caller: 'agent' }]);
    });

    it('runs an action without input', async () => {
      const { agent } = await openWidget();
      for (const input of [{}, { input: '' }, { input: null }]) {
        expect(await run(agent, 'call_widget', { objectId: 'w', action: 'count', ...input })).toEqual({ completed: true, objectIds: ['w'], result: 2 });
      }
    });

    it('starts the widget if needed', async () => {
      const peer = await open();
      peer.add({ id: 'w' });
      const answer = start(addAgent(peer), 'call_widget', CALL);
      await settle();
      await WidgetPage.openReady(peer.widget('w')!, addItems);
      expect(await answer).toMatchObject({ completed: true, result: { added: 1 } });
    });

    it.each([
      [{ action: 'remove_items' }, 'invalid-input', '"action" must be one of add_items, count.'],
      [{ action: 'constructor' }, 'invalid-input', '"action" must be one of add_items, count.'],
      [{ input: { texts: ['a', 5] } }, 'invalid-input', '"input.texts[1]" must be a string.'],
      [{ input: 'Pack' }, 'invalid-input', expect.stringMatching(/^"input" is not valid JSON/)],
    ])('refuses %j', async (input, reason, message) => {
      const { page, agent } = await openWidget();
      expect(await run(agent, 'call_widget', { ...CALL, ...input })).toMatchObject({ completed: false, reason, message });
      expect(page.receivedAs('tools/call')).toEqual([]);
    });

    it.each([
      ['says that it failed', { isError: true, message: 'The list is full.', patches: [{ title: 'Trip' }] }, 'The list is full.'],
      ['returns data that does not fit', { patches: [{ title: 'Trip' }, { items: { a: {} } }], structuredContent: {} }, expect.stringContaining('items.a')],
      ['returns no result', { patches: [{ title: 'Trip' }] }, 'The action "add_items" returned nothing.'],
    ])('changes nothing if the action %s', async (_name, result, message) => {
      const { peer, agent } = await openWidget(method => (method === 'tools/call' ? result : {}));
      expect(await run(agent, 'call_widget', CALL)).toMatchObject({
        completed: false,
        reason: 'widget-action-failed',
        objectIds: ['w'],
        message,
        hint: expect.stringContaining('Nothing'),
      });
      expect(peer.widget('w')!.data).toEqual({ title: 'To do', items: {} });
      expect(agent.state.canUndo).toBe(false);
    });

    it('says so if the result is too long for an answer', async () => {
      const { peer, agent } = await openWidget(method => (method === 'tools/call' ? { patches: [{ title: 'Trip' }], structuredContent: { text: 'x'.repeat(60_000) } } : {}));
      const answer = await run(agent, 'call_widget', CALL);
      expect(answer).toMatchObject({
        completed: true,
        message: 'The action has run, but its result has 60,011 characters, more than the 50,000 of an answer. Ask for less at once.',
      });
      expect(answer).not.toHaveProperty('result');
      expect(peer.widget('w')!.data).toMatchObject({ title: 'Trip' });
      // The app gets everything.
      expect((await agent.callWidget('w', 'add_items', { texts: [] }, { instant: true })).output).toEqual({ text: 'x'.repeat(60_000) });
    });

    it('tells the widget to stop and drops what it would have changed', async () => {
      const { peer, page, agent, finish } = await openSlowWidget();
      const controller = new AbortController();
      const answer = start(agent, 'call_widget', CALL, controller.signal);
      await settle();
      expect(page.receivedAs('tools/call')).toHaveLength(1);
      controller.abort();
      expect(await answer).toMatchObject({ completed: false, reason: 'aborted' });
      await settle();
      expect(page.receivedAs('notifications/cancelled')).toHaveLength(1);
      finish();
      await settle();
      expect(peer.widget('w')!.data).toEqual({ title: 'To do', items: {} });
    });

    it('goes on while people select, move and change the widget', async () => {
      const { peer, agent, finish } = await openSlowWidget();
      select(peer, peer.widget('w')!);
      const answer = start(agent, 'call_widget', CALL);
      await settle();
      peer.map.updateWidgetData('w', [{ title: 'Trip' }]);
      peer.moveTo('w', 500);
      finish();
      expect(await answer).toMatchObject({ completed: true });
      expect(peer.widget('w')!).toMatchObject({ translateX: 500, data: { title: 'Trip', items: { pack: { text: 'Pack' } } } });
    });

    it('ends if the widget is deleted', async () => {
      const { peer, page, agent } = await openSlowWidget();
      const answer = start(agent, 'call_widget', CALL);
      await settle();
      peer.core.removeObject(peer.widget('w')!);
      expect(await answer).toMatchObject({ completed: false, reason: 'object-removed', objectIds: ['w'] });
      await settle();
      expect(page.port!.isClosed || page.receivedAs('notifications/cancelled').length === 1).toBe(true);
    });

    it('ends if the board is switched', async () => {
      const { peer, agent, finish } = await openSlowWidget();
      const answer = start(agent, 'call_widget', CALL);
      await settle();
      await peer.open();
      expect(await answer).toMatchObject({ completed: false, reason: 'workspace-changed' });
      finish();
      expect(await run(agent, 'call_widget', CALL)).toMatchObject({ completed: false, reason: 'invalid-target', objectIds: ['w'] });
    });

    it('lets two agents use a widget at once, but not move it meanwhile', async () => {
      const answers: (() => void)[] = [];
      const { peer, agent } = await openWidget((method, params) => (method === 'tools/call' ? new Promise(resolve => answers.push(() => resolve(addItems(method, params)))) : {}));
      const other = addAgent(peer, 'Bob');
      const first = start(agent, 'call_widget', CALL);
      const second = start(other, 'call_widget', { ...CALL, input: { texts: ['Go'] } });
      await settle();
      expect(answers).toHaveLength(2);
      const third = addAgent(peer, 'Cleo');
      expect(await run(third, 'observe_canvas', {})).toMatchObject({ objects: [{ busy: 'agent' }] });
      expect(await run(third, 'move_object', { objectId: 'w', to: { x: 0, y: 0 } })).toMatchObject({ reason: 'claimed-by-agent' });
      answers.reverse().forEach(finish => finish());
      expect([await first, await second]).toMatchObject([{ completed: true }, { completed: true }]);
      expect(Object.keys((peer.widget('w')!.data as any).items).sort()).toEqual(['go', 'pack']);

      await run(agent, 'undo', {});
      expect((peer.widget('w')!.data as any).items).toEqual({ go: { text: 'Go' } });
    });

    it('does not stop another agent that is already moving or resizing the widget', async () => {
      for (const transform of [
        (agent: UpmadeAgent) => agent.moveObject('w', { x: 900, y: 0 }),
        (agent: UpmadeAgent) => agent.resizeObject('w', { width: 900 }),
      ]) {
        const { peer, agent, finish } = await openSlowWidget();
        const cursors = peer.core.agenticCursorManager;
        let now = performance.now();
        const play = async (until: () => boolean) => {
          for (let frame = 0; frame < 500 && !until(); frame++) {
            cursors.tick((now += 16));
            await settle();
          }
        };
        const right = () => peer.widget('w')!.translateX + peer.widget('w')!.width;
        const before = right();
        let isDone = false;
        const moving = transform(agent).finally(() => (isDone = true));
        await play(() => right() > before);

        const calling = start(addAgent(peer, 'Bob'), 'call_widget', CALL);
        const reached = right();
        await play(() => right() > reached + 50);
        finish();
        expect(await calling).toMatchObject({ completed: true });
        await play(() => isDone);
        expect(await moving).toMatchObject({ completed: true });
        expect(peer.widget('w')!.data).toMatchObject({ items: { pack: { text: 'Pack' } } });
      }
    });
  });

  describe('the history', () => {
    it("undoes an agent's change and keeps what people changed, also while the widget is selected", async () => {
      const peer = await open();
      const object = peer.add({ id: 'w' });
      const agent = addAgent(peer);
      await run(agent, 'update_widget', { objectId: 'w', data: { title: 'Trip', items: { a: { text: 'A' }, b: { text: 'B' } } } });
      peer.map.updateWidgetData('w', [{ title: 'Journey', items: { c: { text: 'C' } } }]);
      select(peer, object);

      expect(await run(agent, 'undo', {})).toMatchObject({ completed: true });
      expect(peer.widget('w')!.data).toEqual({ title: 'Journey', items: { c: { text: 'C' } } });
      expect(await run(agent, 'redo', {})).toMatchObject({ completed: true });
      expect(peer.widget('w')!.data).toEqual({ title: 'Journey', items: { a: { text: 'A' }, b: { text: 'B' }, c: { text: 'C' } } });
    });

    it('keeps the minimum size of a widget, but lets a smaller one stay as it is', async () => {
      const peer = await open();
      peer.add({ id: 'w', width: 600, height: 500 });
      peer.add({ id: 'small', width: 100, height: 400 });
      const agent = addAgent(peer);
      const resize = async (objectId: string, size: object) => (await run(agent, 'resize_object', { objectId, ...size })).objects[0];
      expect(await resize('w', { width: 60, height: 300, handle: 'top-left' })).toMatchObject({ x: 360, y: 200, width: 240, height: 300 });
      expect(await resize('w', { width: 400, height: 40 })).toMatchObject({ x: 360, y: 200, width: 400, height: 160 });
      expect(await resize('small', { width: 50, height: 200, keepAspectRatio: false })).toMatchObject({ width: 100, height: 200 });
    });

    it('leaves a selected widget in its place', async () => {
      const peer = await open();
      const object = peer.add({ id: 'w' });
      const agent = addAgent(peer);
      expect(await run(agent, 'move_object', { objectId: 'w', to: { x: 300, y: 300 } })).toMatchObject({ completed: true });
      select(peer, object);
      expect(await run(agent, 'undo', {})).toMatchObject({ completed: false, reason: 'user-selected' });
      expect(await run(agent, 'move_object', { objectId: 'w', to: { x: 0, y: 0 } })).toMatchObject({ completed: false, reason: 'user-selected' });
      expect(await run(agent, 'delete_objects', { objectIds: ['w'] })).toMatchObject({ completed: false, reason: 'user-selected' });
    });

    it("does not undo a person's changes when the person undoes theirs", async () => {
      const peer = await open();
      peer.add({ id: 'w' });
      await run(addAgent(peer), 'update_widget', { objectId: 'w', data: { items: { a: { text: 'A' } } } });
      peer.map.updateWidgetData('w', [{ title: 'Trip' }]);
      peer.map.undo();
      expect(peer.widget('w')!.data).toEqual({ title: 'To do', items: { a: { text: 'A' } } });
    });

    it('is one step per prompt when the model works as the user', async () => {
      const peer = await open();
      let id = '';
      const steps: UpmadeScriptedStep[] = [
        { toolCalls: [{ tool: 'create_widget', input: { widget: 'acme.checklist', x: 0, y: 0 } }] },
        ({ messages }) => {
          id = JSON.parse((messages.at(-1)!.parts[0] as any).output).objectIds[0];
          void WidgetPage.openReady(peer.widget(id)!, addItems);
          return { toolCalls: [{ tool: 'call_widget', input: { objectId: id, action: 'add_items', input: '{"texts":["Pack"]}' } }] };
        },
        () => ({ toolCalls: [{ tool: 'update_widget', input: { objectId: id, data: '{"title":"Trip"}' } }] }),
        'Done.',
        () => ({ toolCalls: [{ tool: 'update_widget', input: { objectId: id, data: '{"title":"Journey"}' } }] }),
        'Done.',
      ];
      const session = new UpmadeChatSession({ transport: createScriptedTransport(steps) });
      session._attach(peer.core);
      expect(await session.send('A list for my trip')).toMatchObject({ status: 'completed' });
      expect(peer.widget(id)!.data).toEqual({ title: 'Trip', items: { pack: { text: 'Pack' } } });
      expect(await session.send('Call it a journey')).toMatchObject({ status: 'completed' });

      peer.map.undo();
      expect(peer.widget(id)!.data).toMatchObject({ title: 'Trip' });
      peer.map.undo();
      expect(peer.map.allObjects()).toEqual([]);
      peer.map.redo();
      expect(peer.widget(id)!.data).toEqual({ title: 'Trip', items: { pack: { text: 'Pack' } } });
    });
  });

  describe('the other tools', () => {
    it('describe a widget, which is not busy just because someone has selected it', async () => {
      const peer = await open([checklist(), { widget: checklist({ id: 'acme.secret' }), agents: false }]);
      peer.core.localizationManager.setLocale('de');
      const object = peer.add({ id: 'w' });
      const secret = peer.add({ id: 's', name: 'Diary' }, 'acme.secret');
      for (const widget of [object, secret]) {
        const page = await WidgetPage.openReady(widget);
        page.notify('upmade/summary', { text: '1 of 2 tasks done' });
      }
      await settle();
      const agent = addAgent(peer);
      select(peer, object);
      const observe = async () => (await run(agent, 'observe_canvas', {})).objects;

      const [first, second] = await observe();
      expect(first).toEqual({
        id: 'w',
        type: 'widget',
        createdBy: 'me',
        x: 0,
        y: 0,
        width: 320,
        height: 400,
        widget: { id: 'acme.checklist', title: 'Checklist', availability: 'ready', summary: '1 of 2 tasks done' },
      });
      expect(second).toMatchObject({ name: 'Diary', widget: { id: 'acme.secret', title: 'Checklist', availability: 'ready' } });
      expect(second.widget).not.toHaveProperty('summary');

      peer.core.store.state.isDragging = true;
      expect((await observe())[0].busy).toBe('user');
    });

    it('refuse to style a widget or to look at its elements, and copy it with its data', async () => {
      const peer = await open();
      peer.add({ id: 'w', data: { title: 'Trip' } });
      const agent = addAgent(peer);
      expect(await run(agent, 'set_style', { objectIds: ['w'], style: { fillColor: 'red', opacity: 0.5 } })).toMatchObject({ completed: false, reason: 'invalid-target' });
      const hint = 'This is a widget. Its content can only be used with the tools for widgets, if you have them.';
      expect(await run(agent, 'inspect_elements', { objectId: 'w' })).toMatchObject({ completed: false, reason: 'invalid-target', hint });
      expect(await run(agent, 'interact_with_element', { target: { objectId: 'w', selector: 'button' }, interaction: { type: 'click' } })).toMatchObject({
        completed: false,
        reason: 'invalid-target',
        message: hint,
      });

      const copy = await run(agent, 'copy_objects', { objectIds: ['w'] });
      expect(copy).toMatchObject({ completed: true, objects: [{ type: 'widget' }] });
      expect(peer.widget(copy.objectIds[0])!.data).toEqual({ title: 'Trip', items: {} });
    });
  });

  describe('the actions for the app', () => {
    it('return what the widget returned, and throw for values of the wrong type', async () => {
      const peer = await open();
      await WidgetPage.openReady(peer.add({ id: 'w' }), addItems);
      const agent = addAgent(peer);
      const options = { instant: true };
      expect(await agent.callWidget('w', 'count', undefined, options)).toEqual({ completed: true, objectIds: ['w'], output: 2 });
      expect(await agent.callWidget('w', 'add_items', '{"texts":["Pack"]}', options)).toMatchObject({ completed: true, output: { added: 1 } });
      expect(await agent.updateWidget('w', { title: 'Trip' }, options)).toEqual({ completed: true, objectIds: ['w'] });
      expect(peer.widget('w')!.data).toEqual({ title: 'Trip', items: { pack: { text: 'Pack' } } });

      await expect(agent.updateWidget('w', [] as any, options)).rejects.toThrow('"data" must be a JSON object.');
      await expect(agent.updateWidget('', {}, options)).rejects.toThrow('"objectId"');
      await expect(agent.callWidget('w', '', {}, options)).rejects.toThrow('"action"');
      await expect(agent.callWidget('w', 'count', 5 as any, options)).rejects.toThrow('"input" must be a JSON object.');
    });
  });
});
