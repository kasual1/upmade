import { createDefinition, useSameRealmClone, WidgetPeer } from '../../__fixtures__/widget-board';
import type { UpmadeWidgetObject } from '../objects/widget-object.class';
import { UpmadeSelectionTool } from './selection-tool.class';
import { UpmadeWidgetTool } from './widget-tool.class';

jest.mock('../../configs/default-sync.config', () => ({ DEFAULT_SYNC_CONFIG: { providers: [] } }));

describe('UpmadeWidgetTool', () => {
  let peer: WidgetPeer;
  let tool: UpmadeWidgetTool;

  const pointer = (type: string, clientX: number, clientY: number, options: Record<string, unknown> = {}): PointerEvent =>
    ({ type, clientX, clientY, pointerId: 1, pointerType: 'mouse', button: 0, buttons: 1, cancelable: true, preventDefault: jest.fn(), ...options }) as unknown as PointerEvent;
  const down = (x: number, y: number, options?: Record<string, unknown>) => tool.handlePointerDown(pointer('pointerdown', x, y, options));
  const move = (x: number, y: number, options?: Record<string, unknown>) => tool.handlePointerMove(pointer('pointermove', x, y, options));
  const up = (x: number, y: number, options?: Record<string, unknown>) => tool.handlePointerUp(pointer('pointerup', x, y, options));
  const widgets = (): UpmadeWidgetObject[] => Object.keys(peer.stored.widgetData).flatMap(id => peer.widget(id) ?? []);

  let restoreClone: () => void;
  beforeAll(() => (restoreClone = useSameRealmClone()));
  afterAll(() => restoreClone());

  beforeEach(async () => {
    peer = await WidgetPeer.create('me', {
      widgets: [
        { widget: createDefinition({ id: 'acme.hidden' }), insertable: false },
        createDefinition({ size: { width: 320, height: 400, minWidth: 200, minHeight: 100 } }),
        createDefinition({ id: 'acme.note', size: { width: 100, height: 60 } }),
      ],
    });
    peer.engine.host = peer.core.store.state.host = document.createElement('div');
    Object.assign(peer.core.store.state, { viewportWidth: 1000, viewportHeight: 700 });
    peer.core.toolRegistry.registerTool('selection', UpmadeSelectionTool);
    tool = peer.core.toolRegistry.registerTool('widget', UpmadeWidgetTool) as UpmadeWidgetTool;
    peer.core.store.setState('activeTool', tool);
  });

  afterEach(() => peer.close());

  it('places a widget around the pointer with a click, selects it and switches to the selection tool', () => {
    down(500, 300);
    move(503, 302);
    expect(widgets()).toEqual([]);
    up(503, 302);

    const [widget] = widgets();
    expect(widgets()).toHaveLength(1);
    expect(widget).toMatchObject({ widgetId: 'acme.checklist', width: 320, height: 400, translateX: 340, translateY: 100 });
    expect(peer.core.store.selectionGroup!.objectIds).toEqual([widget.id]);
    expect(peer.core.store.state.activeTool!.toolType).toBe('selection');
    expect(peer.callsOf('emitObjectsAdded')).toEqual([[[widget]]]);
  });

  it('moves and shrinks a widget that a click would put outside of the view', () => {
    Object.assign(peer.core.store.state, { viewportWidth: 390, viewportHeight: 300, translateX: 1000 });
    down(380, 20);
    up(380, 20);
    expect(widgets()[0]).toMatchObject({ translateX: -938, translateY: 42, width: 320, height: 250 });
  });

  it('knows whether it has a widget to place', () => {
    expect(tool.hasWidget).toBe(true);
    tool.widget = 'acme.removed';
    expect(tool.hasWidget).toBe(false);
    tool.widget = '';
    peer.engine.widgets = [{ widget: createDefinition(), insertable: false }];
    expect(tool.hasWidget).toBe(false);
  });

  it('places the widget it is set to, also one the insert menus leave out', () => {
    tool.widget = 'acme.hidden';
    down(0, 0);
    up(0, 0);
    expect(widgets()[0].widgetId).toBe('acme.hidden');
  });

  it('gives the widget the size that is dragged, and shows it meanwhile', () => {
    down(100, 100);
    move(400, 350);
    const [widget] = widgets();
    expect(widget).toMatchObject({ translateX: 100, translateY: 100, width: 300, height: 250 });
    expect(peer.core.store.objects.localActiveDrawingObjectId).toBe(widget.id);
    expect(peer.core.store.selectionGroup).toBeFalsy();

    move(500, 450);
    up(500, 450);
    expect(widgets()).toEqual([widget]);
    expect(widget).toMatchObject({ width: 400, height: 350 });
    expect(peer.core.store.objects.localActiveDrawingObjectId).toBeFalsy();
    expect(peer.core.store.selectionGroup!.objectIds).toEqual([widget.id]);
  });

  it('keeps the minimum size and the corner where the drag started', () => {
    down(500, 500);
    move(480, 200);
    expect(widgets()[0]).toMatchObject({ translateX: 300, translateY: 200, width: 200, height: 300 });
    move(510, 510);
    expect(widgets()[0]).toMatchObject({ translateX: 500, translateY: 500, width: 200, height: 100 });
  });

  it('has a minimum size for widgets that declare none', () => {
    tool.widget = 'acme.note';
    down(0, 0);
    move(10, 10);
    expect(widgets()[0]).toMatchObject({ width: 80, height: 80 });
  });

  it.each([
    [false, { translateX: 100, translateY: 100, width: 300, height: 250, scale: 0.5 }],
    [true, { translateX: 100, translateY: 100, width: 600, height: 500, scale: 1 }],
  ])('fits the drag on a zoomed board (lockDrawingScale: %s)', (lockDrawingScale, expected) => {
    Object.assign(peer.core.store.state, { scale: 0.5, translateX: 50, translateY: 50, lockDrawingScale });
    down(100, 100);
    move(400, 350);
    expect(widgets()[0]).toMatchObject(expected);
  });

  it.each<[string, number, [number, number][]]>([
    ['click', 320, []],
    ['drag', 400, [[400, 300], [450, 400], [500, 600]]],
  ])('adds the widget in one undo step with a %s, followed by its selection as after other tools', (_, width, moves) => {
    const { objects } = peer.core.store;
    down(100, 100);
    moves.forEach(point => move(...point));
    up(...(moves[moves.length - 1] ?? [100, 100]));
    expect(widgets()).toMatchObject([{ width }]);

    objects.undo();
    expect(widgets()).toMatchObject([{ width }]);
    objects.undo();
    expect(widgets()).toEqual([]);
    expect(objects.canUndo()).toBe(false);
    objects.redo();
    expect(widgets()).toMatchObject([{ width }]);
  });

  it.each<[string, () => void]>([
    ['a second finger', () => {
      peer.core.store.state.pointers = new Map([[1, {}], [2, {}]]) as any;
      down(200, 200, { pointerId: 2, pointerType: 'touch' });
    }],
    ['a canceled pointer', () => tool.handlePointerUp(pointer('pointercancel', 400, 400, { pointerType: 'touch' }))],
    ['another tool', () => tool.onDeactivate()],
  ])('leaves nothing behind when %s interrupts the drag', (_, interrupt) => {
    down(100, 100, { pointerType: 'touch' });
    move(400, 400, { pointerType: 'touch' });
    expect(widgets()).toHaveLength(1);

    interrupt();
    move(500, 500, { pointerType: 'touch' });
    up(500, 500, { pointerType: 'touch' });
    expect(widgets()).toEqual([]);
    expect(peer.core.store.objects.canUndo()).toBe(false);
    expect(peer.core.store.state.activeTool).toBe(tool);
  });

  it('ignores the other mouse buttons and other pointers', () => {
    down(0, 0, { button: 2, buttons: 2 });
    up(0, 0);
    down(0, 0);
    move(200, 200, { pointerId: 2 });
    up(200, 200, { pointerId: 2 });
    expect(widgets()).toEqual([]);
  });

  it('switches to the selection tool when its widget is gone', () => {
    tool.widget = 'acme.removed';
    down(0, 0);
    up(0, 0);
    expect(widgets()).toEqual([]);
    expect(peer.core.store.state.activeTool!.toolType).toBe('selection');
  });
});
