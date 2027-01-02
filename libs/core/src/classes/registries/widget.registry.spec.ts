import { createDefinition } from '../../__fixtures__/widget-board';
import type { UpmadeWidgetDefinition } from '../../interfaces/widget.interface';
import { UpmadeWidgetRegistry } from './widget.registry';

describe('UpmadeWidgetRegistry', () => {
  let engine: { widgets?: unknown };
  let registry: UpmadeWidgetRegistry;
  let locale: string;
  let warn: jest.SpyInstance;
  let error: jest.SpyInstance;

  const register = (...widgets: unknown[]): void => {
    engine.widgets = widgets;
  };
  const messagesOf = (spy: jest.SpyInstance): string[] => spy.mock.calls.map(([message]) => message);

  beforeEach(() => {
    engine = {};
    locale = 'en';
    const localizationManager = { get currentLocale() { return locale; } };
    registry = new UpmadeWidgetRegistry({ engine, localizationManager } as any);
    warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    warn.mockRestore();
    error.mockRestore();
  });

  it('accepts definitions and options, and reads the prop live', () => {
    expect(registry.getAll()).toEqual([]);

    const checklist = createDefinition();
    const chart = createDefinition({ id: 'acme.chart' });
    register(checklist, { widget: chart });
    expect(registry.getAll().map(({ definition }) => definition)).toEqual([checklist, chart]);
    expect(registry.get('acme.chart')).toEqual({ definition: chart, options: { widget: chart }, approvedHosts: [], services: new Map() });

    register(chart);
    expect(registry.get('acme.checklist')).toBeUndefined();
    expect(registry.get('acme.chart')!.definition).toBe(chart);
    expect(error).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });

  it('reads widgets that a framework has wrapped in proxies, and keeps what it knows while the entries are the same', () => {
    const cut = () => undefined;
    const photo = createDefinition({ id: 'acme.photo', permissions: { services: { cut: { reason: 'Cuts.' } }, network: [{ host: 'api.acme.com', reason: 'Loads.' }] } });
    // Like a deep ref() of Vue: frozen objects stay as they are, everything else is wrapped, each object always in the same proxy.
    const proxies = new WeakMap<object, unknown>();
    const wrap = (value: any): any => {
      if (typeof value !== 'object' || value === null || !Object.isExtensible(value)) {
        return value;
      }
      if (!proxies.has(value)) {
        proxies.set(value, new Proxy(value, { get: (target, name) => wrap(Reflect.get(target, name)) }));
      }
      return proxies.get(value);
    };
    engine.widgets = wrap([createDefinition(), { widget: photo, network: ['api.acme.com'], services: { cut } }]);

    const registered = registry.get('acme.photo')!;
    expect(registered.definition).toBe(photo);
    expect(registered.approvedHosts).toEqual(['api.acme.com']);
    expect(registered.services.get('cut')).toBe(cut);

    engine.widgets = [...(engine.widgets as unknown[])];
    expect(registry.get('acme.photo')).toBe(registered);
    expect(error).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });

  it('describes the widgets for menus in the language of the editor', () => {
    const icon = 'data:image/png;base64,AA==';
    register(createDefinition({ icon, title: { en: 'Checklist', de: 'Liste' } }), { widget: createDefinition({ id: 'acme.note', title: 'Note', icon: 'https://example.com/icon.png' }), insertable: false });
    locale = 'de';
    expect(registry.getInfos()).toEqual([
      { id: 'acme.checklist', title: 'Liste', description: 'A list of tasks.', icon, size: { width: 320, height: 400 }, isInsertable: true },
      { id: 'acme.note', title: 'Note', description: 'A list of tasks.', icon: 'layoutTemplate', size: { width: 320, height: 400 }, isInsertable: false },
    ]);
  });

  it('accepts only what defineWidget() returned', () => {
    register({ ...createDefinition() }, null, { widget: {} }, 'acme.checklist');
    expect(registry.getAll()).toEqual([]);
    expect(messagesOf(error)).toEqual([0, 1, 2, 3].map(index => expect.stringContaining(`widgets[${index}] is not a widget. Pass what defineWidget()`)));
  });

  it('refuses widgets that are not built, with the command to run', () => {
    register(createDefinition({ entry: './main.ts', content: undefined } as Partial<UpmadeWidgetDefinition>));
    expect(registry.get('acme.checklist')).toBeUndefined();
    expect(messagesOf(error)).toEqual([expect.stringContaining('"acme.checklist" isn\'t built. Run "upmade-widget build"')]);
  });

  it('refuses a second widget with the same id and keeps the first', () => {
    const first = createDefinition();
    register(first, createDefinition({ version: '2.0.0' }));
    expect(registry.getAll().map(({ definition }) => definition)).toEqual([first]);
    expect(messagesOf(error)).toEqual([expect.stringContaining('registered more than once')]);
  });

  it('refuses widgets made for a later version of the format and remembers them', () => {
    register(createDefinition({ apiVersion: 99 } as unknown as Partial<UpmadeWidgetDefinition>));
    expect(registry.get('acme.checklist')).toBeUndefined();
    expect(registry.needsNewerVersion('acme.checklist')).toBe(true);
    expect(registry.needsNewerVersion('acme.chart')).toBe(false);
    expect(messagesOf(error)).toEqual([expect.stringContaining('Update the @upmade packages')]);
  });

  it('reports each problem once, however often it is asked', () => {
    register(null);
    registry.getAll();
    registry.getAll();
    register(null, createDefinition());
    registry.getAll();
    expect(error).toHaveBeenCalledTimes(1);
  });

  describe('servers', () => {
    const definition = createDefinition({
      permissions: {
        network: [
          { host: 'api.acme.com', reason: 'Loads rates' },
          { host: 'tiles.acme.com:8443', reason: 'Shows maps' },
        ],
      },
    });

    it('opens only servers that the widget declares and the app approves, and says how to approve the rest', () => {
      register({ widget: definition, network: ['api.acme.com'] });
      expect(registry.get('acme.checklist')!.approvedHosts).toEqual(['api.acme.com']);
      expect(messagesOf(warn)).toEqual([
        '[Upmade] Widget "acme.checklist" runs without access to these servers:\n- tiles.acme.com:8443: Shows maps\n' +
          "To allow it, register the widget as { widget, network: ['tiles.acme.com:8443'] }.",
      ]);
    });

    it('ignores approved servers that the widget does not declare', () => {
      register({ widget: definition, network: ['api.acme.com', 'tiles.acme.com:8443', 'evil.example'] });
      expect(registry.get('acme.checklist')!.approvedHosts).toEqual(['api.acme.com', 'tiles.acme.com:8443']);
      expect(messagesOf(warn)).toEqual([expect.stringContaining("doesn't ask for access to evil.example")]);
    });

    it.each([
      'https://api.acme.com',
      'api.acme.com/path',
      '*.acme.com',
      '*',
      'api.acme.com; script-src *',
      'API.acme.com',
      "'self'",
      'data:',
      'a b',
      '',
      '-a.com',
      'a..b',
      'a.com:99999',
      'a.com:',
      'a.com\n',
    ])('takes nothing but a plain host: %j', host => {
      register({ widget: createDefinition({ permissions: { network: [{ host, reason: 'Because' }] } }), network: [host] });
      expect(registry.get('acme.checklist')!.approvedHosts).toEqual([]);
      expect(messagesOf(warn)[0]).toContain('Use a plain lowercase host name');
    });

    it.each(['localhost', 'localhost:3000', 'a.b-c.example', '127.0.0.1:80', 'xn--bcher-kva.example'])('accepts %s', host => {
      register({ widget: createDefinition({ permissions: { network: [{ host, reason: 'Because' }] } }), network: [host] });
      expect(registry.get('acme.checklist')!.approvedHosts).toEqual([host]);
      expect(warn).not.toHaveBeenCalled();
    });
  });

  it('offers only services that the widget declares and the app provides, and says how to provide the rest', () => {
    const removeBackground = jest.fn();
    const definition = createDefinition({
      permissions: {
        services: {
          removeBackground: { reason: 'Cuts out people', input: { type: 'object' } },
          translate: { reason: 'Translates labels', input: { type: 'object' } },
        },
      },
    } as unknown as Partial<UpmadeWidgetDefinition>);
    register({ widget: definition, services: { removeBackground, other: jest.fn() } });

    expect(registry.get('acme.checklist')!.services).toEqual(new Map([['removeBackground', removeBackground]]));
    expect(messagesOf(warn)).toEqual([
      expect.stringContaining('doesn\'t use the service "other"'),
      expect.stringContaining("- translate: Translates labels\nTo provide them, register the widget as { widget, services: { 'translate': async input => { ... } } }."),
    ]);
  });
});
