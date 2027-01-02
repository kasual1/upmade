import { createDefinition, useSameRealmClone, WidgetPeer } from '../__fixtures__/widget-board';
import { UpmadeWidgetPlacementHelper } from './widget-placement.helper';

jest.mock('../configs/default-sync.config', () => ({ DEFAULT_SYNC_CONFIG: { providers: [] } }));

describe('UpmadeWidgetPlacementHelper', () => {
  let peer: WidgetPeer;
  let editor: HTMLElement;
  let restoreClone: () => void;

  beforeAll(() => (restoreClone = useSameRealmClone()));
  afterAll(() => restoreClone());

  const setRect = (element: Element, left: number, top: number, width: number, height: number) => {
    element.getBoundingClientRect = () => ({ left, top, width, height, right: left + width, bottom: top + height }) as DOMRect;
  };
  const addControl = (tag: string, left: number, top: number, width: number, height: number, parent: Node = editor) => {
    const control = parent.appendChild(document.createElement(tag));
    setRect(control, left, top, width, height);
    return control;
  };
  const setView = (viewportWidth: number, viewportHeight: number, state: object = {}) => {
    Object.assign(peer.core.store.state, { viewportWidth, viewportHeight, ...state });
    setRect(peer.engine.host, 0, 0, viewportWidth, viewportHeight);
  };
  /** Where the widget lies on the screen: left, top, width and height. */
  const create = (point?: { x: number; y: number }) => {
    const { width, height, scale, translateX, translateY } = UpmadeWidgetPlacementHelper.createInView(peer.core, 'acme.checklist', point);
    const state = peer.core.store.state;
    const zoom = state.scale / scale;
    return [translateX * state.scale + state.translateX, translateY * state.scale + state.translateY, width * zoom, height * zoom].map(Math.round);
  };

  beforeEach(async () => {
    peer = await WidgetPeer.create('me', { widgets: [createDefinition({ size: { width: 800, height: 600, minWidth: 320, minHeight: 200 } })] });
    editor = document.createElement('upmade-editor');
    peer.engine.host = editor.appendChild(document.createElement('div'));
    setView(1200, 900);
  });

  afterEach(() => peer.close());

  it('puts a widget that fits around the point, or in the middle of the view', () => {
    expect(create({ x: 500, y: 400 })).toEqual([100, 100, 800, 600]);
    expect(create()).toEqual([200, 150, 800, 600]);
  });

  it('keeps the whole widget and its titlebar in the view', () => {
    expect(create({ x: 0, y: 0 })).toEqual([8, 42, 800, 600]);
    expect(create({ x: 1200, y: 900 })).toEqual([392, 292, 800, 600]);
  });

  it('makes a widget smaller that is larger than the view, but not smaller than its minimum', () => {
    setView(390, 500);
    expect(create()).toEqual([8, 42, 374, 450]);
    setView(300, 200);
    expect(create()).toEqual([8, 42, 320, 200]);

    peer.engine.widgets = [createDefinition({ size: { width: 800, height: 600 } })];
    setView(60, 60);
    expect(create()).toEqual([8, 42, 80, 80]);
  });

  it('leaves the controls of the editor free that lie above or below the widget', () => {
    addControl('upmade-workspace-manager', 14, 14, 100, 50);
    const toolbar = addControl('upmade-toolbar', 400, 830, 400, 56);
    expect(create()).toEqual([200, 150, 800, 600]);

    addControl('upmade-utility-panel', 412, 796, 117, 34, toolbar.attachShadow({ mode: 'open' }));
    expect(create({ x: 500, y: 500 })).toEqual([100, 188, 800, 600]);

    setView(390, 700);
    setRect(toolbar, 8, 630, 374, 58);
    expect(create()).toEqual([8, 106, 374, 516]);
  });

  it('ignores controls that are hidden or beside the widget', () => {
    addControl('upmade-chat-box', 0, 0, 0, 0);
    addControl('upmade-zoom-panel', 14, 846, 90, 42);
    expect(create({ x: 600, y: 800 })).toEqual([200, 292, 800, 600]);
  });

  it.each([
    ['as large as the board on every zoom', true, 1, [8, 42, 1184, 850]],
    ['as large as on the screen', false, 2, [200, 150, 800, 600]],
  ])('makes the widget %s (lockDrawingScale: %s)', (_, lockDrawingScale, scale, expected) => {
    setView(1200, 900, { scale: 2, translateX: -300, translateY: 50, lockDrawingScale });
    expect(create()).toEqual(expected);
    expect(UpmadeWidgetPlacementHelper.createInView(peer.core, 'acme.checklist').scale).toBe(scale);
  });

  it('refuses a widget that is not registered', () => {
    expect(() => UpmadeWidgetPlacementHelper.createInView(peer.core, 'acme.removed')).toThrow('The widget "acme.removed" is not registered.');
  });
});
