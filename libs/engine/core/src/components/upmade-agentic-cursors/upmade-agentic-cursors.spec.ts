/** Tasks queued for Stencil's write phase; `flushWrites()` runs them like the next frame would. */
const mockWrites: (() => void)[] = [];

jest.mock('@stencil/core', () => ({
  ...jest.requireActual('@stencil/core/internal/testing'),
  Component: () => (cls: any) => cls,
  Element: () => () => {},
  Watch: () => () => {},
  Prop: () => () => {},
  State: () => () => {},
  writeTask: (task: () => void) => mockWrites.push(task),
}));

import { UpmadeAgenticCursors } from './upmade-agentic-cursors';
import { UpmadeLine, UpmadeViewportOverlayHelper } from '@upmade/core';
import type { UpmadeAgenticCursor, UpmadeCore } from '@upmade/core';

interface VNode {
  $tag$?: string | ((...args: unknown[]) => unknown);
  $attrs$?: Record<string, any> | null;
  $children$?: VNode[] | null;
  $key$?: string;
}

/** All rendered element nodes, depth first. */
const flatten = (node: VNode | null | undefined, out: VNode[] = []): VNode[] => {
  if (!node) return out;
  out.push(node);
  (node.$children$ ?? []).forEach(child => flatten(child, out));
  return out;
};

const byClass = (root: VNode, className: string) => flatten(root).filter(node => typeof node.$attrs$?.class === 'string' && node.$attrs$.class.split(' ').includes(className));

const flushWrites = () => mockWrites.splice(0).forEach(task => task());

const createCursor = (overrides: Partial<UpmadeAgenticCursor> = {}): UpmadeAgenticCursor => ({
  id: 'agent',
  name: 'Agent',
  color: '#7C3AED',
  visible: true,
  position: { x: 10, y: 10 },
  attachedTo: null,
  isMoving: false,
  selectedObjectIds: [],
  isPressed: false,
  pressCount: 0,
  activeAction: null,
  queueLength: 0,
  canUndo: false,
  canRedo: false,
  ...overrides,
});

describe('UpmadeAgenticCursors', () => {
  let component: UpmadeAgenticCursors;
  let cursors: UpmadeAgenticCursor[];
  let objects: Map<string, any>;
  let changeListener: (() => void) | null;
  let frameListener: (() => void) | null;
  let state: any;
  let unsubscribeChange: jest.Mock;
  let unsubscribeFrame: jest.Mock;
  let isRotatable: jest.Mock;

  const createObject = (id: string, x: number, y: number, width: number, height: number) => ({
    id,
    rotatedPolygon: {
      topLeft: { x, y },
      topRight: { x: x + width, y },
      bottomRight: { x: x + width, y: y + height },
      bottomLeft: { x, y: y + height },
    },
    // Unrotated, as the cursor manager resolves it: 15 screen pixels above the middle of the top edge.
    rotationHandle: () => ({ base: { x: x + width / 2, y }, handle: { x: x + width / 2, y: y - 15 / state.scale } }),
  });

  const handleParts = (root: VNode) => ({
    groups: byClass(root, 'agentic-rotation-handle'),
    stems: byClass(root, 'agentic-rotation-handle-stem'),
    knobs: byClass(root, 'agentic-rotation-handle-knob'),
  });

  beforeEach(() => {
    mockWrites.length = 0;
    cursors = [createCursor()];
    objects = new Map();
    state = { scale: 2, translateX: 5, translateY: 0, viewportWidth: 1000, viewportHeight: 800 };
    unsubscribeChange = jest.fn();
    unsubscribeFrame = jest.fn();
    isRotatable = jest.fn(() => true);
    const core = {
      store: {
        state,
        objects: { findById: (id: string) => objects.get(id) },
      },
      objectConfigManager: { isRotatable },
      // In the coordinates of the line's element: 10 to 90 of a line 100 long, clipped by the objects it connects.
      anchorManager: { computeClippedLinePath: (line: UpmadeLine) => (line.controlX === undefined ? 'M 10 2 L 90 2' : 'M 10 2 Q 50 40 90 2') },
      localizationManager: { translate: (key: string) => `t:${key}` },
      agenticCursorManager: {
        getAll: () => cursors,
        getRotationHandle: (id: string) => objects.get(id)?.rotationHandle() ?? null,
        onChange: (listener: () => void) => {
          changeListener = listener;
          return unsubscribeChange;
        },
        onFrame: (listener: () => void) => {
          frameListener = listener;
          return unsubscribeFrame;
        },
      },
    } as unknown as UpmadeCore;

    component = new UpmadeAgenticCursors();
    component.core = core;
    component.showEdgeIndicators = true;
    component.edgeIndicatorPadding = 8;
    component.version = 0;
    component.connectedCallback();
  });

  it('subscribes on connect and unsubscribes on disconnect', () => {
    expect(changeListener).toBeInstanceOf(Function);
    expect(frameListener).toBeInstanceOf(Function);
    component.disconnectedCallback();
    expect(unsubscribeChange).toHaveBeenCalled();
    expect(unsubscribeFrame).toHaveBeenCalled();
  });

  it('renders no selection layer or ripple while idle', () => {
    const root = component.render() as unknown as VNode;
    expect(byClass(root, 'agentic-selections')).toHaveLength(0);
    expect(byClass(root, 'agentic-cursor-ripple')).toHaveLength(0);
    expect(byClass(root, 'agentic-cursor')).toHaveLength(1);
  });

  describe('selected lines', () => {
    const createLine = (config: Partial<NonNullable<ConstructorParameters<typeof UpmadeLine>[0]>> = {}) =>
      Object.assign(new UpmadeLine({ startX: 0, startY: 0, endX: 100, endY: 0, ...config }), { id: 'line', translateX: 50, translateY: 20 });
    const outlineOf = (line: UpmadeLine) => {
      objects.set('line', line);
      cursors = [createCursor({ selectedObjectIds: ['line'] })];
      const [outline] = byClass(component.render() as unknown as VNode, 'agentic-selection');
      return outline;
    };

    it('shows the line itself instead of its box', () => {
      const outline = outlineOf(createLine());
      expect(outline.$tag$).toBe('path');
      expect(outline.$attrs$!.class).toContain('is-line');
      expect(outline.$attrs$!.points).toBeUndefined();
      // World 60,22 to 140,22, at a zoom of 2 and moved by 5.
      expect(outline.$attrs$!.d).toBe('M 125,44 L 285,44');
    });

    it('follows curved, scaled and rotated lines', () => {
      expect(outlineOf(createLine({ controlX: 50, controlY: 50 })).$attrs$!.d).toBe('M 125,44 Q 205,120 285,44');
      expect(outlineOf(createLine({ scale: 2 })).$attrs$!.d).toBe('M 115,42 L 195,42');

      const line = createLine({ rotation: 180 });
      const [x, y] = [line.totalWidth, line.totalHeight];
      const at = (px: number, py: number) => `${(x - px + 50) * 2 + 5},${(y - py + 20) * 2}`;
      expect(outlineOf(line).$attrs$!.d).toBe(`M ${at(10, 2)} L ${at(90, 2)}`);
    });

    it('shows no line of its own in a selection of several objects, only the box around them', () => {
      objects.set('a', createObject('a', 0, 0, 200, 50));
      objects.set('line', createLine());
      cursors = [createCursor({ selectedObjectIds: ['a', 'line'] })];
      const outlines = byClass(component.render() as unknown as VNode, 'agentic-selection');
      expect(outlines.map(outline => outline.$tag$)).toEqual(['polygon']);
      expect(outlines[0].$attrs$!.points).toBe('5,0 405,0 405,100 5,100');
    });

    it('moves the path with the line, without a render', () => {
      const line = createLine();
      const outline = outlineOf(line);
      const element = { setAttribute: jest.fn() };
      (outline.$attrs$!.ref as (el: unknown) => void)(element);
      line.translateX += 10;
      frameListener!();
      flushWrites();
      expect(element.setAttribute).toHaveBeenCalledWith('d', 'M 145,44 L 305,44');
    });
  });

  it('shows one box around several selected objects, which follows them without a render', () => {
    objects.set('a', createObject('a', 0, 10, 10, 5));
    objects.set('b', createObject('b', 20, 0, 10, 5));
    cursors = [createCursor({ selectedObjectIds: ['a', 'b'] })];

    const outlines = byClass(component.render() as unknown as VNode, 'agentic-selection');
    expect(outlines).toHaveLength(1);
    expect(outlines[0].$attrs$!.class).toContain('is-group');
    expect(outlines[0].$attrs$!.points).toBe('5,0 65,0 65,30 5,30');

    const element = { setAttribute: jest.fn() };
    (outlines[0].$attrs$!.ref as (el: unknown) => void)(element);
    objects.set('b', createObject('b', 40, 0, 10, 5));
    frameListener!();
    flushWrites();
    expect(element.setAttribute).toHaveBeenCalledWith('points', '5,0 105,0 105,30 5,30');
  });

  it('outlines selected objects in screen coordinates and the cursor color', () => {
    objects.set('a', createObject('a', 0, 0, 10, 5));
    cursors = [createCursor({ selectedObjectIds: ['a', 'missing'] })];

    const root = component.render() as unknown as VNode;
    const polygons = byClass(root, 'agentic-selection');
    expect(polygons).toHaveLength(1);
    expect(polygons[0].$attrs$!.points).toBe('5,0 25,0 25,10 5,10');
    expect(polygons[0].$attrs$!['data-cursor-id']).toBe('agent');
    expect(polygons[0].$attrs$!['data-object-id']).toBe('a');
    expect(polygons[0].$attrs$!.style).toEqual({ '--agentic-cursor-color': '#7C3AED' });
    expect(byClass(root, 'agentic-cursor')).toHaveLength(1);
  });

  it('hides the outlines of hidden cursors', () => {
    objects.set('a', createObject('a', 0, 0, 10, 5));
    cursors = [createCursor({ selectedObjectIds: ['a'], visible: false })];
    expect(byClass(component.render() as unknown as VNode, 'agentic-selection')).toHaveLength(0);
  });

  it('marks pressed cursors and re-keys the ripple per press', () => {
    cursors = [createCursor({ isPressed: true, pressCount: 3 })];
    const root = component.render() as unknown as VNode;
    expect(byClass(root, 'agentic-cursor')[0].$attrs$!.class).toContain('is-pressed');
    const ripple = byClass(root, 'agentic-cursor-ripple');
    expect(ripple).toHaveLength(1);
    expect(ripple[0].$key$).toBe('agentic-cursor-ripple-3');
  });

  it('does not replay a ripple that has played, or one from before the cursor was first rendered', () => {
    cursors = [createCursor({ pressCount: 2 })];
    expect(byClass(component.render() as unknown as VNode, 'agentic-cursor-ripple')).toHaveLength(0);

    cursors = [createCursor({ pressCount: 3, isPressed: true })];
    const ripple = byClass(component.render() as unknown as VNode, 'agentic-cursor-ripple');
    expect(ripple).toHaveLength(1);

    // Released; the ripple keeps playing until its animation ends, then is never rendered again.
    cursors = [createCursor({ pressCount: 3 })];
    expect(byClass(component.render() as unknown as VNode, 'agentic-cursor-ripple')).toHaveLength(1);
    (ripple[0].$attrs$!.onAnimationEnd as () => void)();
    expect(byClass(component.render() as unknown as VNode, 'agentic-cursor-ripple')).toHaveLength(0);
  });

  it('moves outlines with their objects on each frame without re-rendering', () => {
    isRotatable.mockReturnValue(false);
    objects.set('a', createObject('a', 0, 0, 10, 5));
    cursors = [createCursor({ selectedObjectIds: ['a'] })];
    const root = component.render() as unknown as VNode;
    const polygon = byClass(root, 'agentic-selection')[0];
    const element = { setAttribute: jest.fn() };
    (polygon.$attrs$!.ref as (el: unknown) => void)(element);
    // The labels sit above the selection, so they move with the object too.
    const labelElement = { style: { transform: '' } };
    (byClass(root, 'agentic-selection-label')[0].$attrs$!.ref as (el: unknown) => void)(labelElement);

    objects.set('a', createObject('a', 10, 0, 10, 5));
    const versionBefore = component.version;
    frameListener!();
    flushWrites();

    expect(element.setAttribute).toHaveBeenCalledWith('points', '25,0 45,0 45,10 25,10');
    expect(labelElement.style.transform).toBe('translate(25px, 0px)');
    expect(component.version).toBe(versionBefore);
  });

  it('hides the arrow of an idle agent whose labels sit above its selection, and shows it while it acts', () => {
    isRotatable.mockReturnValue(false);
    objects.set('a', createObject('a', 10, 0, 10, 5));
    const cursor = createCursor({ selectedObjectIds: ['a'], activeAction: 'moveObject' });
    cursors = [cursor];
    const classesOf = () => byClass(component.render() as unknown as VNode, 'agentic-cursor')[0].$attrs$!.class.split(' ');

    // Moving the object: the arrow stays visible.
    expect(classesOf()).not.toContain('is-idle');

    // The move has finished: the arrow hides, through a re-render.
    cursor.activeAction = null;
    const versionBefore = component.version;
    frameListener!();
    flushWrites();
    expect(component.version).toBe(versionBefore + 1);
    expect(classesOf()).toContain('is-idle');
    expect(byClass(component.render() as unknown as VNode, 'agentic-selection-label')).toHaveLength(1);

    // Queued, gliding or pressing again: visible.
    for (const busy of [{ queueLength: 1 }, { isMoving: true }, { isPressed: true }]) {
      Object.assign(cursor, { queueLength: 0, isMoving: false, isPressed: false }, busy);
      expect(classesOf()).not.toContain('is-idle');
    }

    // Deselected: the labels are back at the arrow, which shows.
    Object.assign(cursor, { queueLength: 0, isMoving: false, isPressed: false, selectedObjectIds: [] });
    expect(classesOf()).not.toContain('is-idle');
  });

  it('keeps the arrow of an idle agent without a selection', () => {
    cursors = [createCursor()];
    const node = byClass(component.render() as unknown as VNode, 'agentic-cursor')[0];
    expect(node.$attrs$!.class.split(' ')).not.toContain('is-idle');
  });

  it("keeps the arrow at the cursor and shows the labels above the selection's top-left corner while the agent has objects selected", () => {
    isRotatable.mockReturnValue(false);
    objects.set('a', createObject('a', 10, 0, 10, 5));
    objects.set('b', createObject('b', 0, 4, 4, 4));
    const cursor = createCursor({ selectedObjectIds: ['a', 'b'], position: { x: 40, y: 40 }, status: 'Moving' });
    cursors = [cursor];
    const position = UpmadeViewportOverlayHelper.worldToScreen(state, 40, 40);

    let root = component.render() as unknown as VNode;
    const arrow = byClass(root, 'agentic-cursor')[0];
    expect(arrow.$attrs$!.style.transform).toBe(`translate(${position.x}px, ${position.y}px)`);
    expect(byClass(arrow, 'agentic-cursor-labels')).toHaveLength(0);
    expect(byClass(arrow, 'cursor-arrow')).toHaveLength(1);

    // World (0, 0): the left of b and the top of a.
    const topLeft = UpmadeViewportOverlayHelper.worldToScreen(state, 0, 0);
    const label = byClass(root, 'agentic-selection-label')[0];
    expect(label.$attrs$!.style.transform).toBe(`translate(${topLeft.x}px, ${topLeft.y}px)`);
    // One label, showing the status in place of the name.
    expect(byClass(label, 'cursor-label')).toHaveLength(1);
    expect(byClass(label, 'cursor-label-text')[0].$children$?.[0]).toMatchObject({ $text$: 'Moving' });

    // Deselecting moves the labels back to the arrow, through a re-render.
    cursor.selectedObjectIds = [];
    const versionBefore = component.version;
    frameListener!();
    flushWrites();
    expect(component.version).toBe(versionBefore + 1);

    root = component.render() as unknown as VNode;
    expect(byClass(root, 'agentic-selection-label')).toHaveLength(0);
    expect(byClass(byClass(root, 'agentic-cursor')[0], 'agentic-cursor-labels')).toHaveLength(1);
  });

  it('shows a notice in place of the status, shaking the label anew for each new notice', () => {
    const cursor = createCursor({ status: 'Moving', notice: { reason: 'user-selected', objectIds: ['a'], key: 1 } });
    cursors = [cursor];
    const label = () => byClass(component.render() as unknown as VNode, 'cursor-label')[0];

    expect(label().$attrs$!.class.split(' ')).toContain('has-notice');
    expect(label().$key$).toBe('notice-1');
    expect(byClass(label(), 'cursor-label-text')[0].$children$?.[0]).toMatchObject({ $text$: 't:agentCursor.notice.userSelected' });

    cursor.notice = { reason: 'user-interaction', objectIds: ['a'], key: 2 };
    expect(label().$key$).toBe('notice-2');
    expect(byClass(label(), 'cursor-label-text')[0].$children$?.[0]).toMatchObject({ $text$: 't:agentCursor.notice.userInteraction' });

    cursor.notice = undefined;
    expect(label().$attrs$!.class.split(' ')).not.toContain('has-notice');
    expect(byClass(label(), 'cursor-label-text')[0].$children$?.[0]).toMatchObject({ $text$: 'Moving' });
  });

  it('shows the labels above the titlebar of a selected object on the top edge of the selection', () => {
    isRotatable.mockReturnValue(false);
    const withBox = (object: ReturnType<typeof createObject>, y: number) => ({ ...object, rotatedBoundingBox: { y } });
    objects.set('a', withBox(createObject('a', 10, 0, 10, 5), 0));
    objects.set('b', withBox(createObject('b', 0, 4, 4, 4), 4));
    const getTitlebarLift = jest.fn((object: { id: string }) => (object.id === 'a' ? 34 : 50));
    (component.core as unknown as Record<string, unknown>).objectTitlebarManager = { isEnabled: true, getTitlebarLift };
    cursors = [createCursor({ selectedObjectIds: ['a', 'b'] })];

    const root = component.render() as unknown as VNode;
    const topLeft = UpmadeViewportOverlayHelper.worldToScreen(state, 0, 0);
    // Only a is on the top edge; b's titlebar sits lower, behind the selection.
    expect(getTitlebarLift).toHaveBeenCalledTimes(1);
    expect(byClass(root, 'agentic-selection-label')[0].$attrs$!.style.transform).toBe(`translate(${topLeft.x}px, ${topLeft.y - 34}px)`);
  });

  it('draws a frame in the write phase, where the engine renders objects, once for both frame loops', () => {
    isRotatable.mockReturnValue(false);
    objects.set('a', createObject('a', 0, 0, 10, 5));
    cursors = [createCursor({ selectedObjectIds: ['a'] })];
    const polygon = byClass(component.render() as unknown as VNode, 'agentic-selection')[0];
    const element = { setAttribute: jest.fn() };
    (polygon.$attrs$!.ref as (el: unknown) => void)(element);

    // An agent action moves the object in the cursor loop; the local and the remote loop both report the frame.
    objects.set('a', createObject('a', 10, 0, 10, 5));
    frameListener!();
    frameListener!();
    expect(mockWrites).toHaveLength(1);
    expect(element.setAttribute).not.toHaveBeenCalled();

    // The object moves again before the write phase: the outline follows the state the engine renders.
    objects.set('a', createObject('a', 20, 0, 10, 5));
    flushWrites();
    expect(element.setAttribute).toHaveBeenCalledTimes(1);
    expect(element.setAttribute).toHaveBeenCalledWith('points', '45,0 65,0 65,10 45,10');

    frameListener!();
    expect(mockWrites).toHaveLength(1);
  });

  it('skips a queued frame after disconnecting', () => {
    isRotatable.mockReturnValue(false);
    objects.set('a', createObject('a', 0, 0, 10, 5));
    cursors = [createCursor({ selectedObjectIds: ['a'] })];
    const polygon = byClass(component.render() as unknown as VNode, 'agentic-selection')[0];
    const element = { setAttribute: jest.fn() };
    (polygon.$attrs$!.ref as (el: unknown) => void)(element);

    objects.set('a', createObject('a', 10, 0, 10, 5));
    frameListener!();
    component.disconnectedCallback();
    const versionBefore = component.version;
    flushWrites();

    expect(element.setAttribute).not.toHaveBeenCalled();
    expect(component.version).toBe(versionBefore);
  });

  it('re-renders when the set of outlines changes', () => {
    objects.set('a', createObject('a', 0, 0, 10, 5));
    component.render();
    cursors = [createCursor({ selectedObjectIds: ['a'] })];
    const versionBefore = component.version;
    frameListener!();
    flushWrites();
    expect(component.version).toBe(versionBefore + 1);
  });

  it("draws collaborators' agents next to local ones without mixing up equal IDs", () => {
    objects.set('a', createObject('a', 0, 0, 10, 5));
    const remote = { ...createCursor({ selectedObjectIds: ['a'], status: 'Remote work' }), key: 'r:7:agent', clientId: 7, isRemote: true };
    (component.core as any).remoteAgentManager = { getAll: () => [remote], onChange: () => () => undefined, onFrame: () => () => undefined };

    const root = component.render() as unknown as VNode;
    const drawn = flatten(root).filter(node => node.$attrs$?.['data-cursor-id'] === 'agent' && node.$key$?.startsWith('agentic-cursor-'));

    expect(drawn.map(node => node.$key$)).toEqual(['agentic-cursor-agent', 'agentic-cursor-r:7:agent']);
    expect(byClass(root, 'is-remote').length).toBeGreaterThanOrEqual(2); // the cursor and its outline
    const texts = byClass(root, 'cursor-label-text').map(node => (node.$children$?.[0] as { $text$?: string } | undefined)?.$text$);
    expect(texts).toContain('Remote work');
  });

  it("makes the label of a local agent's cursor clickable, reporting the click, but not a collaborator's", () => {
    const emitCursorLabelClick = jest.fn();
    (component.core as any).engine = { emitCursorLabelClick };
    cursors = [createCursor()];
    const remote = { ...createCursor({ status: 'Remote work' }), key: 'r:7:agent', clientId: 7, isRemote: true };
    (component.core as any).remoteAgentManager = { getAll: () => [remote], onChange: () => () => undefined, onFrame: () => () => undefined };

    const [local, theirs] = byClass(component.render() as unknown as VNode, 'cursor-label');
    expect(local.$attrs$!.class).toContain('clickable');
    expect(theirs.$attrs$!.class).not.toContain('clickable');

    const click = { stopPropagation: jest.fn() };
    (local.$attrs$ as any).onClick(click);
    expect(click.stopPropagation).toHaveBeenCalled();
    expect(emitCursorLabelClick).toHaveBeenCalledWith({ cursorKind: 'agent', agentId: 'agent' });
  });

  describe('rotation handle', () => {
    it('shows no handle by default, only while the agent rotates the object', () => {
      objects.set('a', createObject('a', 0, 0, 10, 5));
      cursors = [createCursor({ selectedObjectIds: ['a'] })];
      expect(handleParts(component.render() as unknown as VNode).groups).toHaveLength(0);
      expect(byClass(component.render() as unknown as VNode, 'agentic-selection')).toHaveLength(1);

      cursors = [createCursor({ selectedObjectIds: ['a'], activeAction: 'rotateObject' })];
      expect(handleParts(component.render() as unknown as VNode).groups).toHaveLength(1);
    });

    describe('with showRotationHandles', () => {
      beforeEach(() => {
        component.showRotationHandles = true;
      });

      it('shows the handle of a single selected object in screen coordinates and the cursor color', () => {
        objects.set('a', createObject('a', 0, 0, 10, 5));
        cursors = [createCursor({ selectedObjectIds: ['a'] })];

        const { groups, stems, knobs } = handleParts(component.render() as unknown as VNode);

        expect(groups).toHaveLength(1);
        expect(groups[0].$attrs$!['data-cursor-id']).toBe('agent');
        expect(groups[0].$attrs$!['data-object-id']).toBe('a');
        expect(groups[0].$attrs$!.style).toEqual({ '--agentic-cursor-color': '#7C3AED' });
        expect(stems[0].$attrs$).toMatchObject({ x1: 15, y1: 0, x2: 15, y2: -15 });
        // The engine's handle size (6px by default) minus one, like the user's rotation handle.
        expect(knobs[0].$attrs$).toMatchObject({ cx: 15, cy: -15, r: 5 });
      });

      it('shows no handle for several objects, lines and objects that cannot rotate', () => {
        objects.set('a', createObject('a', 0, 0, 10, 5));
        objects.set('b', createObject('b', 20, 0, 10, 5));
        objects.set('line', Object.setPrototypeOf(createObject('line', 40, 0, 10, 5), UpmadeLine.prototype));

        cursors = [createCursor({ selectedObjectIds: ['a', 'b'] })];
        expect(handleParts(component.render() as unknown as VNode).groups).toHaveLength(0);
        expect(byClass(component.render() as unknown as VNode, 'agentic-selection')).toHaveLength(1);

        cursors = [createCursor({ selectedObjectIds: ['line'] })];
        expect(handleParts(component.render() as unknown as VNode).groups).toHaveLength(0);

        isRotatable.mockReturnValue(false);
        cursors = [createCursor({ selectedObjectIds: ['a'] })];
        expect(handleParts(component.render() as unknown as VNode).groups).toHaveLength(0);
        expect(isRotatable).toHaveBeenCalledWith(objects.get('a'));
      });

      it('shows the handle of the object an agent rotates, even a line', () => {
        objects.set('line', Object.setPrototypeOf(createObject('line', 0, 0, 10, 5), UpmadeLine.prototype));
        cursors = [createCursor({ selectedObjectIds: ['line'], activeAction: 'rotateObject' })];
        expect(handleParts(component.render() as unknown as VNode).groups).toHaveLength(1);
      });

      it('hides the handles of hidden cursors', () => {
        objects.set('a', createObject('a', 0, 0, 10, 5));
        cursors = [createCursor({ selectedObjectIds: ['a'], visible: false })];
        expect(handleParts(component.render() as unknown as VNode).groups).toHaveLength(0);
      });

      it('moves the handle with its object on each frame without re-rendering', () => {
        objects.set('a', createObject('a', 0, 0, 10, 5));
        cursors = [createCursor({ selectedObjectIds: ['a'] })];
        const root = component.render() as unknown as VNode;
        const { stems, knobs } = handleParts(root);
        const stem = { setAttribute: jest.fn() };
        const knob = { setAttribute: jest.fn() };
        (byClass(root, 'agentic-selection')[0].$attrs$!.ref as (el: unknown) => void)({ setAttribute: jest.fn() });
        (byClass(root, 'agentic-selection-label')[0].$attrs$!.ref as (el: unknown) => void)({ style: { transform: '' } });
        (stems[0].$attrs$!.ref as (el: unknown) => void)(stem);
        (knobs[0].$attrs$!.ref as (el: unknown) => void)(knob);

        objects.set('a', createObject('a', 10, 0, 10, 5));
        const versionBefore = component.version;
        frameListener!();
        flushWrites();

        expect(stem.setAttribute).toHaveBeenCalledWith('x1', '35');
        expect(stem.setAttribute).toHaveBeenCalledWith('x2', '35');
        expect(knob.setAttribute).toHaveBeenCalledWith('cx', '35');
        expect(knob.setAttribute).toHaveBeenCalledWith('cy', '-15');
        expect(component.version).toBe(versionBefore);

        stem.setAttribute.mockClear();
        frameListener!();
        flushWrites();
        expect(stem.setAttribute).not.toHaveBeenCalled();
      });

      it('re-renders when a handle appears or goes away', () => {
        objects.set('a', createObject('a', 0, 0, 10, 5));
        objects.set('b', createObject('b', 20, 0, 10, 5));
        cursors = [createCursor({ selectedObjectIds: ['a', 'b'] })];
        component.render();

        cursors = [createCursor({ selectedObjectIds: ['a'] })];
        const versionBefore = component.version;
        frameListener!();
        flushWrites();
        expect(component.version).toBe(versionBefore + 1);
      });

      it('keeps the handle under the cursor while the agent turns it', () => {
        objects.set('a', createObject('a', 0, 0, 10, 5));
        // A collaborator's agent grabbed the handle at another zoom: 20 world units above the edge, not 7.5.
        const holding = { selectedObjectIds: ['a'], activeAction: 'rotateObject' as const, position: { x: 5.4, y: -20 } };

        cursors = [createCursor({ ...holding, isPressed: true })];
        const { stems, knobs } = handleParts(component.render() as unknown as VNode);
        expect(stems[0].$attrs$).toMatchObject({ x1: 15, y1: 0, x2: 15, y2: -40 });
        expect(knobs[0].$attrs$).toMatchObject({ cx: 15, cy: -40 });

        // Not grabbed yet: at its own distance.
        cursors = [createCursor({ ...holding, isPressed: false })];
        expect(handleParts(component.render() as unknown as VNode).knobs[0].$attrs$).toMatchObject({ cx: 15, cy: -15 });
      });

      it('stays under a cursor that rests on it after turning, and only then', () => {
        objects.set('a', createObject('a', 0, 0, 10, 5));
        const resting = { objectId: 'a', anchor: 'top' as const, offset: { x: 0, y: -20 } };
        cursors = [createCursor({ selectedObjectIds: ['a'], attachedTo: resting, position: { x: 5, y: -20 } })];
        expect(handleParts(component.render() as unknown as VNode).knobs[0].$attrs$).toMatchObject({ cx: 15, cy: -40 });

        // Attached elsewhere on the object: the handle keeps its own distance.
        cursors = [createCursor({ selectedObjectIds: ['a'], attachedTo: { ...resting, anchor: 'center' }, position: { x: 5, y: -20 } })];
        expect(handleParts(component.render() as unknown as VNode).knobs[0].$attrs$).toMatchObject({ cx: 15, cy: -15 });
        cursors = [createCursor({ selectedObjectIds: ['a'], attachedTo: { ...resting, offset: { x: 3, y: -20 } }, position: { x: 8, y: -20 } })];
        expect(handleParts(component.render() as unknown as VNode).knobs[0].$attrs$).toMatchObject({ cx: 15, cy: -15 });
      });

      it("shows the handles of collaborators' agents", () => {
        objects.set('a', createObject('a', 0, 0, 10, 5));
        cursors = [];
        const remote = { ...createCursor({ selectedObjectIds: ['a'] }), key: 'r:7:agent', clientId: 7, isRemote: true };
        (component.core as any).remoteAgentManager = { getAll: () => [remote], onChange: () => () => undefined, onFrame: () => () => undefined };

        const { groups } = handleParts(component.render() as unknown as VNode);

        expect(groups).toHaveLength(1);
        expect(groups[0].$key$).toBe('agentic-rotation-handle-r:7:agent:a');
        expect(groups[0].$attrs$!.class).toContain('is-remote');
      });
    });
  });

  describe('cursor label', () => {
    const iconsOf = (root: VNode) => byClass(root, 'cursor-label-icon');

    it("shows a circle in the agent's color before the name when the cursor has no icon", () => {
      cursors = [createCursor()];
      const root = component.render() as unknown as VNode;
      const [label] = byClass(root, 'cursor-label');
      const [icon] = iconsOf(root);

      expect(label.$attrs$!.class).toContain('has-dot');
      expect(label.$attrs$!.class).not.toContain('has-icon');
      expect(icon.$tag$).toBe('span');
      expect(icon.$attrs$!.class).toContain('cursor-label-dot');
      expect(icon.$attrs$!.style).toEqual({ backgroundColor: '#7C3AED' });
      expect(label.$children$!.map(child => child.$attrs$?.class)).toEqual(['cursor-label-icon cursor-label-dot', 'cursor-label-text']);
      expect(byClass(root, 'cursor-label-text')[0].$children$?.[0]).toMatchObject({ $text$: 'Agent' });
    });

    it('shows the circle on the edge indicator of an off-screen agent without an icon', () => {
      cursors = [createCursor({ position: { x: 5000, y: 10 } })];
      const [label] = byClass(component.render() as unknown as VNode, 'edge-label');
      expect(byClass(label, 'cursor-label-dot')[0].$attrs$!.style).toEqual({ backgroundColor: '#7C3AED' });
    });

    it('draws an SVG icon as an image before the name', () => {
      cursors = [createCursor({ cursorIcon: '<svg viewBox="0 0 1 1"><rect width="1" height="1"/></svg>' })];
      const root = component.render() as unknown as VNode;
      const [label] = byClass(root, 'cursor-label');
      const [icon] = iconsOf(root);

      expect(label.$attrs$!.class).toContain('has-icon');
      expect(icon.$tag$).toBe('img');
      expect(icon.$attrs$!.src).toMatch(/^data:image\/svg\+xml;charset=utf-8,/);
      expect(label.$children$!.map(child => child.$attrs$?.class)).toEqual(['cursor-label-icon', 'cursor-label-text']);
    });

    it('shows the icon before the initials of an edge indicator', () => {
      state.translateX = -5000;
      cursors = [createCursor({ cursorIcon: '/icons/agent.svg' })];
      const root = component.render() as unknown as VNode;
      const [label] = byClass(root, 'edge-label');

      expect(iconsOf(label)[0].$attrs$!.src).toBe('/icons/agent.svg');
      expect(byClass(label, 'cursor-label-text')[0].$children$?.[0]).toMatchObject({ $text$: 'A' });
    });

    it('shows the circle instead of icons it cannot draw safely', () => {
      cursors = [createCursor({ cursorIcon: 'javascript:alert(1)' })];
      const icons = iconsOf(component.render() as unknown as VNode);
      expect(icons).toHaveLength(1);
      expect(icons[0].$tag$).toBe('span');
      expect(icons[0].$attrs$!.class).toContain('cursor-label-dot');
    });
  });

  describe('idle fade', () => {
    const cursorClasses = () => byClass(component.render() as unknown as VNode, 'agentic-cursor')[0].$attrs$!.class.split(' ');

    beforeEach(() => {
      jest.useFakeTimers();
      jest.setSystemTime(0);
    });

    afterEach(() => {
      component.disconnectedCallback();
      jest.useRealTimers();
    });

    it('fades the cursor out after 3.5s of idling, through a re-render, and shows it again as soon as the agent acts', () => {
      const cursor = createCursor();
      cursors = [cursor];
      expect(cursorClasses()).not.toContain('is-faded');

      jest.advanceTimersByTime(3_499);
      expect(component.version).toBe(0);
      jest.advanceTimersByTime(1);
      expect(component.version).toBe(1);
      expect(cursorClasses()).toContain('is-faded');

      // Moving again: a frame re-renders it visible, and the 3.5s start over once it idles.
      cursor.isMoving = true;
      frameListener!();
      flushWrites();
      expect(component.version).toBe(2);
      expect(cursorClasses()).not.toContain('is-faded');
      cursor.isMoving = false;
      jest.advanceTimersByTime(2_000);
      expect(cursorClasses()).not.toContain('is-faded');
      jest.advanceTimersByTime(1_500);
      expect(cursorClasses()).toContain('is-faded');
    });

    it('never fades while the agent acts, has queued actions or shows a status', () => {
      const cursor = createCursor();
      cursors = [cursor];
      for (const busy of [{ activeAction: 'addObject' as const }, { queueLength: 2 }, { isPressed: true }, { status: 'Thinking…' }]) {
        Object.assign(cursor, busy);
        component.render();
        jest.advanceTimersByTime(60_000);
        expect(cursorClasses()).not.toContain('is-faded');
        Object.assign(cursor, { activeAction: null, queueLength: 0, isPressed: false, status: undefined });
      }
    });

    it("fades the labels, outlines and handle of a selection and the edge indicator too, not the active agent's", () => {
      objects.set('a', createObject('a', 10, 0, 10, 5));
      cursors = [createCursor({ selectedObjectIds: ['a'] }), createCursor({ id: 'away', position: { x: 5000, y: 10 } })];
      component.showRotationHandles = true;
      component.render();
      jest.advanceTimersByTime(3_500);
      const root = component.render() as unknown as VNode;
      expect(byClass(root, 'agentic-selection-label')[0].$attrs$!.class).toContain('is-faded');
      expect(byClass(root, 'agentic-selection')[0].$attrs$!.class).toContain('is-faded');
      expect(byClass(root, 'agentic-rotation-handle')[0].$attrs$!.class).toContain('is-faded');
      expect(byClass(root, 'agentic-edge-indicator')[0].$attrs$!.class).toContain('is-faded');

      component.activeAgentId = 'agent';
      const active = component.render() as unknown as VNode;
      expect(byClass(active, 'agentic-selection')[0].$attrs$!.class).not.toContain('is-faded');
      expect(byClass(active, 'agentic-rotation-handle')[0].$attrs$!.class).not.toContain('is-faded');
    });

    it('never fades the active agent; once another one is active, it fades at once, unless it is at work', () => {
      const keyed = (key: string) => (flatten(component.render() as unknown as VNode).find(node => node.$key$ === key)!.$attrs$!.class as string).split(' ');
      cursors = [createCursor(), createCursor({ id: 'other', position: { x: 50, y: 10 } })];
      component.activeAgentId = 'agent';
      component.render();
      jest.advanceTimersByTime(60_000);
      component.activeAgentId = 'other';
      component.handleActiveAgentChange('other', 'agent');
      expect(keyed('agentic-cursor-agent')).toContain('is-faded');
      expect(keyed('agentic-cursor-other')).not.toContain('is-faded');

      // Switched away while at work: it shows until it is done, then fades 3.5s later as usual.
      cursors[1].activeAction = 'addObject';
      component.activeAgentId = 'agent';
      component.handleActiveAgentChange('agent', 'other');
      expect(keyed('agentic-cursor-other')).not.toContain('is-faded');
      cursors[1].activeAction = null;
      expect(keyed('agentic-cursor-other')).not.toContain('is-faded');
      jest.advanceTimersByTime(3_500);
      expect(keyed('agentic-cursor-other')).toContain('is-faded');
    });

    it("fades a collaborator's agent that shares the active agent's ID", () => {
      cursors = [];
      const remote = { ...createCursor(), key: 'r:7:agent', clientId: 7, isRemote: true };
      (component.core as any).remoteAgentManager = { getAll: () => [remote], onChange: () => () => undefined, onFrame: () => () => undefined };
      component.activeAgentId = 'agent';
      component.render();
      jest.advanceTimersByTime(3_500);
      expect(cursorClasses()).toContain('is-faded');
    });

    it('takes the delay from --upmade-agentic-cursor-fade-delay, and never fades with none', () => {
      let delay = '2s';
      component.host = {} as HTMLElement;
      const original = globalThis.getComputedStyle;
      globalThis.getComputedStyle = (() => ({ getPropertyValue: (name: string) => (name === '--upmade-agentic-cursor-fade-delay' ? delay : '') })) as any;
      cursors = [createCursor()];
      component.render();
      jest.advanceTimersByTime(2_000);
      expect(cursorClasses()).toContain('is-faded');

      delay = 'none';
      cursors = [createCursor({ id: 'other' })];
      component.render();
      jest.advanceTimersByTime(60_000);
      expect(cursorClasses()).not.toContain('is-faded');
      globalThis.getComputedStyle = original;
    });

    it('stops its timer on disconnect', () => {
      cursors = [createCursor()];
      component.render();
      component.disconnectedCallback();
      jest.advanceTimersByTime(3_500);
      expect(component.version).toBe(0);
    });
  });

  describe('caret', () => {
    /** World points of the drawn carets' tops, by object ID, as the core's caret manager measures them. */
    let caretPoints: Map<string, { x: number; y: number }>;
    let setAgentCarets: jest.Mock;
    const render = () => component.render() as unknown as VNode;
    const cursorClasses = (root = render()) => byClass(root, 'agentic-cursor')[0].$attrs$!.class.split(' ');
    const lastCarets = () => setAgentCarets.mock.calls.at(-1)?.[0];

    beforeEach(() => {
      jest.useFakeTimers();
      jest.setSystemTime(0);
      caretPoints = new Map([['note', { x: 30, y: 20 }]]);
      setAgentCarets = jest.fn();
      (component.core as any).textCaretManager = { getCaretPoint: (id: string) => caretPoints.get(id) ?? null, setAgentCarets };
    });

    afterEach(() => {
      component.disconnectedCallback();
      jest.useRealTimers();
    });

    it("shows the labels at the caret's top-right and hides the arrow, while the core draws the caret in the agent's color", () => {
      cursors = [createCursor({ caret: { objectId: 'note', isTyping: true, key: 1 }, status: 'Writing' })];
      const root = render();

      const top = UpmadeViewportOverlayHelper.worldToScreen(state, 30, 20);
      const label = byClass(root, 'agentic-caret-label')[0];
      expect(label.$key$).toBe('agentic-caret-label-agent');
      expect(label.$attrs$!.style.transform).toBe(`translate(${top.x}px, ${top.y}px)`);
      expect(byClass(label, 'cursor-label-text')[0].$children$?.[0]).toMatchObject({ $text$: 'Writing' });
      expect(cursorClasses(root)).toContain('is-at-caret');
      expect(byClass(byClass(root, 'agentic-cursor')[0], 'agentic-cursor-labels')).toHaveLength(0);
      expect(lastCarets()).toEqual([{ key: 'agent', objectId: 'note', color: '#7C3AED', isTyping: true, isFaded: false, isLabelAtCaret: true }]);
    });

    it('puts the labels at the caret rather than above the selection, and back above it once the caret is gone', () => {
      isRotatable.mockReturnValue(false);
      objects.set('note', createObject('note', 10, 0, 10, 5));
      const cursor = createCursor({ selectedObjectIds: ['note'], caret: { objectId: 'note', isTyping: false, key: 1 } });
      cursors = [cursor];

      let root = render();
      expect(byClass(root, 'agentic-caret-label')).toHaveLength(1);
      expect(byClass(root, 'agentic-selection-label')).toHaveLength(0);

      // The next action clears the caret: a frame re-renders the labels above the selection.
      cursor.caret = undefined;
      const versionBefore = component.version;
      frameListener!();
      flushWrites();
      expect(component.version).toBe(versionBefore + 1);
      root = render();
      expect(byClass(root, 'agentic-caret-label')).toHaveLength(0);
      expect(byClass(root, 'agentic-selection-label')).toHaveLength(1);
      expect(cursorClasses(root)).not.toContain('is-at-caret');
      expect(lastCarets()).toEqual([]);
    });

    it('keeps the labels at the arrow while the caret is not drawn, e.g. with the text off screen', () => {
      cursors = [createCursor({ caret: { objectId: 'elsewhere', isTyping: true, key: 1 } })];
      const root = render();
      expect(byClass(root, 'agentic-caret-label')).toHaveLength(0);
      expect(cursorClasses(root)).not.toContain('is-at-caret');
      expect(byClass(byClass(root, 'agentic-cursor')[0], 'agentic-cursor-labels')).toHaveLength(1);
      expect(lastCarets()).toEqual([expect.objectContaining({ objectId: 'elsewhere', isLabelAtCaret: false })]);
    });

    it('moves the labels with the caret on each frame without re-rendering', () => {
      cursors = [createCursor({ caret: { objectId: 'note', isTyping: true, key: 1 } })];
      const label = byClass(render(), 'agentic-caret-label')[0];
      const element = { style: { transform: '' } };
      (label.$attrs$!.ref as (el: unknown) => void)(element);

      caretPoints.set('note', { x: 34, y: 20 });
      const versionBefore = component.version;
      frameListener!();
      flushWrites();

      const top = UpmadeViewportOverlayHelper.worldToScreen(state, 34, 20);
      expect(element.style.transform).toBe(`translate(${top.x}px, ${top.y}px)`);
      expect(component.version).toBe(versionBefore);
    });

    it('fades the caret 3.5s after the typing, even for the active agent with a status; the labels then leave it', () => {
      isRotatable.mockReturnValue(false);
      objects.set('note', createObject('note', 10, 0, 10, 5));
      const cursor = createCursor({ selectedObjectIds: ['note'], status: 'Writing', caret: { objectId: 'note', isTyping: true, key: 1 } });
      cursors = [cursor];
      component.activeAgentId = 'agent';
      render();

      // Never while it types, and the 3.5s count from when it is done, even without a frame meanwhile.
      const versionTyping = component.version;
      jest.advanceTimersByTime(60_000);
      expect(component.version).toBe(versionTyping);

      cursor.caret = { objectId: 'note', isTyping: false, key: 1 };
      let root = render();
      expect(byClass(root, 'agentic-caret-label')).toHaveLength(1);
      const versionDone = component.version;
      jest.advanceTimersByTime(3_499);
      expect(component.version).toBe(versionDone);
      root = render();
      expect(lastCarets()[0].isFaded).toBe(false);
      expect(byClass(root, 'agentic-caret-label')).toHaveLength(1);
      jest.advanceTimersByTime(1);
      expect(component.version).toBe(versionDone + 1);
      root = render();
      expect(lastCarets()[0]).toMatchObject({ isFaded: true, isLabelAtCaret: false });
      expect(byClass(root, 'agentic-caret-label')).toHaveLength(0);
      expect(byClass(root, 'agentic-selection-label')).toHaveLength(1);
      expect(cursorClasses(root)).not.toContain('is-at-caret');
      // The active agent with a status itself does not fade.
      expect(cursorClasses(root)).not.toContain('is-faded');
    });

    it('re-renders when the caret is due to fade', () => {
      cursors = [createCursor({ status: 'Writing', caret: { objectId: 'note', isTyping: false, key: 1 } })];
      render();
      const versionBefore = component.version;
      jest.advanceTimersByTime(3_499);
      expect(component.version).toBe(versionBefore);
      jest.advanceTimersByTime(1);
      expect(component.version).toBe(versionBefore + 1);
    });

    it('leaves out the outline of the text its caret shows the labels in, which would run along the caret, until it fades', () => {
      isRotatable.mockReturnValue(false);
      objects.set('note', createObject('note', 10, 0, 10, 5));
      objects.set('b', createObject('b', 40, 0, 10, 5));
      cursors = [createCursor({ selectedObjectIds: ['note', 'b'], caret: { objectId: 'note', isTyping: false, key: 1 } })];
      const outlined = (root: VNode) => byClass(root, 'agentic-selection').map(node => node.$key$);

      expect(outlined(render())).toEqual(['agentic-selection-agent:object:b']);

      // Once the caret fades, the labels and the outline are back on the whole selection, through a re-render.
      jest.advanceTimersByTime(3_500);
      expect(outlined(render())).toEqual(['agentic-selection-agent:group']);
    });

    it('shows the agent at its arrow while its caret is off screen, e.g. at the end of a long text', () => {
      caretPoints.set('note', { x: 30, y: 5_000 });
      cursors = [createCursor({ status: 'Writing', caret: { objectId: 'note', isTyping: true, key: 1 } })];
      const root = render();

      expect(byClass(root, 'agentic-caret-label')).toHaveLength(0);
      expect(cursorClasses(root)).not.toContain('is-at-caret');
      expect(byClass(byClass(root, 'agentic-cursor')[0], 'agentic-cursor-labels')).toHaveLength(1);
      expect(lastCarets()).toEqual([expect.objectContaining({ objectId: 'note', isLabelAtCaret: false })]);
    });

    it('hides the edge indicator of an agent off screen while its labels show at its caret on screen', () => {
      cursors = [createCursor({ position: { x: 5_000, y: 10 }, caret: { objectId: 'note', isTyping: true, key: 1 } })];
      const root = render();

      expect(byClass(root, 'agentic-caret-label')).toHaveLength(1);
      expect(byClass(root, 'agentic-edge-indicator')[0].$attrs$!.class).toContain('is-idle');
    });

    it('keeps the arrow hidden as the labels move from the faded caret to the idle agent’s selection, until it acts', () => {
      isRotatable.mockReturnValue(false);
      objects.set('note', createObject('note', 10, 0, 10, 5));
      const cursor = createCursor({ selectedObjectIds: ['note'], caret: { objectId: 'note', isTyping: false, key: 1 } });
      cursors = [cursor];
      component.activeAgentId = 'agent';

      let root = render();
      expect(cursorClasses(root)).toEqual(expect.arrayContaining(['is-at-caret', 'is-arrow-hidden']));

      // The idle agent's cursor hides after a moment: the arrow doesn't show again meanwhile.
      jest.advanceTimersByTime(3_500);
      root = render();
      expect(byClass(root, 'agentic-selection-label')).toHaveLength(1);
      expect(cursorClasses(root)).toEqual(expect.arrayContaining(['is-idle', 'is-arrow-hidden']));
      expect(cursorClasses(root)).not.toContain('is-at-caret');
      expect(cursorClasses(render())).toContain('is-arrow-hidden');

      cursor.caret = undefined;
      cursor.queueLength = 1;
      expect(cursorClasses(render())).not.toContain('is-arrow-hidden');
    });

    it('keeps the arrow hidden when the caret goes while the agent idles, e.g. as the person edits the text', () => {
      isRotatable.mockReturnValue(false);
      objects.set('note', createObject('note', 10, 0, 10, 5));
      const cursor = createCursor({ selectedObjectIds: ['note'], caret: { objectId: 'note', isTyping: false, key: 1 } });
      cursors = [cursor];
      render();

      cursor.caret = undefined;
      frameListener!();
      flushWrites();
      const root = render();
      expect(byClass(root, 'agentic-selection-label')).toHaveLength(1);
      expect(cursorClasses(root)).toEqual(expect.arrayContaining(['is-idle', 'is-arrow-hidden']));
    });

    it('fades a new caret 3.5s after it, also one typed in an instant, without a frame seeing the typing', () => {
      const cursor = createCursor({ caret: { objectId: 'note', isTyping: false, key: 1 } });
      cursors = [cursor];
      render();
      jest.advanceTimersByTime(10_000);
      render();
      expect(lastCarets()[0]).toMatchObject({ isFaded: true });

      // Typed again into the same text, all within one frame.
      cursor.caret = { objectId: 'note', isTyping: false, key: 2 };
      let root = render();
      expect(lastCarets()[0]).toMatchObject({ isFaded: false, isLabelAtCaret: true });
      expect(byClass(root, 'agentic-caret-label')).toHaveLength(1);
      jest.advanceTimersByTime(3_499);
      render();
      expect(lastCarets()[0].isFaded).toBe(false);
      jest.advanceTimersByTime(1);
      root = render();
      expect(lastCarets()[0].isFaded).toBe(true);
      expect(byClass(root, 'agentic-caret-label')).toHaveLength(0);
    });

    it('keeps a caret faded once it was seen done, as the next action may show up before it removes the caret', () => {
      const cursor = createCursor({ caret: { objectId: 'note', isTyping: false, key: 1 } });
      cursors = [cursor];
      render();
      jest.advanceTimersByTime(3_500);
      render();

      // A collaborator's agent: its next action arrives queued, the caret is removed with the next update.
      cursor.queueLength = 1;
      const root = render();
      expect(lastCarets()[0]).toMatchObject({ isFaded: true, isLabelAtCaret: false });
      expect(byClass(root, 'agentic-caret-label')).toHaveLength(0);
      cursor.queueLength = 0;
      cursor.isMoving = true;
      render();
      expect(lastCarets()[0].isFaded).toBe(true);

      // Until seen done, the agent's action keeps the caret on, e.g. as it finishes creating a text.
      cursor.caret = { objectId: 'note', isTyping: false, key: 2 };
      render();
      jest.advanceTimersByTime(10_000);
      render();
      expect(lastCarets()[0].isFaded).toBe(false);
      cursor.isMoving = false;
      render();
      jest.advanceTimersByTime(3_500);
      render();
      expect(lastCarets()[0].isFaded).toBe(true);
    });

    it("draws the carets of collaborators' agents by their cursor key, and none after disconnecting", () => {
      cursors = [createCursor({ caret: { objectId: 'note', isTyping: false, key: 1 } })];
      const remote = { ...createCursor({ color: '#0EA5E9', caret: { objectId: 'note', isTyping: true, key: 1 } }), key: 'r:7:agent', clientId: 7, isRemote: true };
      (component.core as any).remoteAgentManager = { getAll: () => [remote], onChange: () => () => undefined, onFrame: () => () => undefined };

      const root = render();
      expect(byClass(root, 'agentic-caret-label').map(node => node.$key$)).toEqual(['agentic-caret-label-agent', 'agentic-caret-label-r:7:agent']);
      expect(lastCarets().map((caret: { key: string; color: string }) => [caret.key, caret.color])).toEqual([
        ['agent', '#7C3AED'],
        ['r:7:agent', '#0EA5E9'],
      ]);

      component.disconnectedCallback();
      expect(lastCarets()).toEqual([]);
    });
  });

  describe('home (the chat box)', () => {
    const classesOf = (key: string) => (flatten(component.render() as unknown as VNode).find(node => node.$key$ === key)!.$attrs$!.class as string).split(' ');

    it('hides a local cursor entirely while it is behind the home, and shows it once it comes out', () => {
      // The cursor at world (10, 10) is drawn at (25, 20).
      let homeRect: { left: number; top: number; right: number; bottom: number } | null = { left: 0, top: 0, right: 100, bottom: 100 };
      (component.core as any).agentManager = { getHomeRect: () => homeRect };
      const cursor = createCursor();
      cursors = [cursor];
      expect(classesOf('agentic-cursor-agent')).toContain('is-behind-home');

      // Out from behind it: a frame re-renders it visible.
      cursor.position = { x: 200, y: 200 };
      const versionBefore = component.version;
      frameListener!();
      flushWrites();
      expect(component.version).toBe(versionBefore + 1);
      expect(classesOf('agentic-cursor-agent')).not.toContain('is-behind-home');

      cursor.position = { x: 10, y: 10 };
      homeRect = null;
      expect(classesOf('agentic-cursor-agent')).not.toContain('is-behind-home');
    });

    it("hides a cursor only behind its own chip, not elsewhere over the chat box", () => {
      // The cursor at world (10, 10) is drawn at (25, 20). Its chip is at the left of the chat box, another's further right.
      const chips: Record<string, { left: number; top: number; right: number; bottom: number }> = {
        agent: { left: 0, top: 0, right: 40, bottom: 40 },
        other: { left: 60, top: 0, right: 100, bottom: 40 },
      };
      const getHomeRect = jest.fn((agentId?: string) => (agentId ? chips[agentId] : { left: 0, top: 0, right: 200, bottom: 200 }));
      (component.core as any).agentManager = { getHomeRect };
      const cursor = createCursor();
      cursors = [cursor];
      expect(classesOf('agentic-cursor-agent')).toContain('is-behind-home');
      expect(getHomeRect).toHaveBeenCalledWith('agent');

      // Over the other agent's chip and over the rest of the chat box: visible.
      cursor.position = { x: 60, y: 10 };
      expect(classesOf('agentic-cursor-agent')).not.toContain('is-behind-home');
      cursor.position = { x: 150, y: 150 };
      expect(classesOf('agentic-cursor-agent')).not.toContain('is-behind-home');
    });

    it("never hides collaborators' agents behind this editor's home", () => {
      (component.core as any).agentManager = { getHomeRect: () => ({ left: 0, top: 0, right: 100, bottom: 100 }) };
      cursors = [];
      const remote = { ...createCursor(), key: 'r:7:agent', clientId: 7, isRemote: true };
      (component.core as any).remoteAgentManager = { getAll: () => [remote], onChange: () => () => undefined, onFrame: () => () => undefined };
      expect(classesOf('agentic-cursor-r:7:agent')).not.toContain('is-behind-home');
    });
  });

  describe("collaborators' agents sent home", () => {
    let remote: any;
    let remotes: any[];
    const render = () => component.render() as unknown as VNode;
    const keyed = (root: VNode, key: string) => flatten(root).find(node => node.$key$ === key);
    const classesOf = (node: VNode | undefined) => ((node?.$attrs$?.class as string | undefined) ?? '').split(' ');

    beforeEach(() => {
      jest.useFakeTimers();
      jest.setSystemTime(0);
      objects.set('a', createObject('a', 10, 0, 10, 5));
      cursors = [];
      remote = { ...createCursor({ selectedObjectIds: ['a'], activeAction: 'moveObject' }), key: 'r:7:agent', clientId: 7, isRemote: true };
      remotes = [remote];
      (component.core as any).remoteAgentManager = { generation: 0, getAll: () => remotes, onChange: () => () => undefined, onFrame: () => () => undefined };
    });

    afterEach(() => {
      component.disconnectedCallback();
      jest.useRealTimers();
    });

    it('lets elements drawn once the fade-in is under way join it where it is', () => {
      render();
      remote.home = true;
      render();
      jest.advanceTimersByTime(600);
      delete remote.home;
      expect(keyed(render(), 'agentic-cursor-r:7:agent')!.$attrs$!.style['--agentic-cursor-return-delay']).toBe('0ms');

      // Leaving the view halfway through: its edge indicator joins the fade halfway.
      jest.advanceTimersByTime(250);
      remote.position = { x: 5000, y: 10 };
      const indicator = byClass(render(), 'agentic-edge-indicator')[0];
      expect(indicator.$attrs$!.class).toContain('is-returning');
      expect(indicator.$attrs$!.style['--agentic-cursor-return-delay']).toBe('-250ms');
    });

    it('fades its caret out with it, its labels staying at the caret meanwhile, then drops the caret', () => {
      const setAgentCarets = jest.fn();
      (component.core as any).textCaretManager = { getCaretPoint: (id: string) => (id === 'a' ? { x: 20, y: 0 } : null), setAgentCarets };
      remote.caret = { objectId: 'a', isTyping: false, key: 1 };
      render();
      expect(setAgentCarets.mock.calls.at(-1)[0]).toEqual([expect.objectContaining({ key: 'r:7:agent', isFaded: false, isLabelAtCaret: true })]);

      remote.home = true;
      const root = render();
      expect(byClass(root, 'agentic-caret-label')[0].$attrs$!.class).toContain('is-home');
      expect(setAgentCarets.mock.calls.at(-1)[0]).toEqual([expect.objectContaining({ key: 'r:7:agent', isFaded: true, isLabelAtCaret: true })]);

      jest.advanceTimersByTime(600);
      render();
      expect(setAgentCarets.mock.calls.at(-1)[0]).toEqual([]);
    });

    it('forgets agents still fading out going home on a workspace switch', () => {
      render();
      remote.home = true;
      render();
      remotes = [];
      (component.core as any).remoteAgentManager.generation = 1;
      expect(keyed(render(), 'agentic-cursor-r:7:agent')).toBeUndefined();
    });

    it('fades the cursor, its labels and outlines out where they are over 600ms, then drops them, and fades it in where it is back', () => {
      render();
      // Its owner sent it home: the remote manager keeps it where it was shown last.
      remote.home = true;
      let root = render();
      expect(classesOf(keyed(root, 'agentic-cursor-r:7:agent'))).toEqual(expect.arrayContaining(['is-home']));
      expect(classesOf(keyed(root, 'agentic-cursor-r:7:agent'))).not.toContain('is-faded');
      expect(byClass(root, 'agentic-selection-label')[0].$attrs$!.class).toContain('is-home');
      expect(byClass(root, 'agentic-selection')[0].$attrs$!.class).toContain('is-home');

      // Faded out: a re-render drops it all, and frames leave it alone.
      const versionBefore = component.version;
      jest.advanceTimersByTime(599);
      expect(component.version).toBe(versionBefore);
      jest.advanceTimersByTime(1);
      expect(component.version).toBe(versionBefore + 1);
      root = render();
      expect(keyed(root, 'agentic-cursor-r:7:agent')).toBeUndefined();
      expect(byClass(root, 'agentic-selection-label')).toHaveLength(0);
      expect(byClass(root, 'agentic-selections')).toHaveLength(0);
      frameListener!();
      flushWrites();
      expect(component.version).toBe(versionBefore + 1);

      // Back where its first flight out ended: it fades in there.
      delete remote.home;
      remote.position = { x: 100, y: 10 };
      root = render();
      const back = keyed(root, 'agentic-cursor-r:7:agent');
      expect(classesOf(back)).toContain('is-returning');
      expect(classesOf(back)).not.toContain('is-home');
      expect(back!.$attrs$!.style.transform).toBe('translate(205px, 20px)');
      expect(byClass(root, 'agentic-selection')[0].$attrs$!.class).toContain('is-returning');
      jest.advanceTimersByTime(600);
      expect(classesOf(keyed(render(), 'agentic-cursor-r:7:agent'))).not.toContain('is-returning');
    });

    it('fades the edge indicator of an agent off screen too', () => {
      remote.position = { x: 5000, y: 10 };
      render();
      remote.home = true;
      expect(byClass(render(), 'agentic-edge-indicator')[0].$attrs$!.class).toContain('is-home');
    });

    it('hides an agent first seen at home at once', () => {
      remote.home = true;
      expect(keyed(render(), 'agentic-cursor-r:7:agent')).toBeUndefined();
      expect(byClass(render(), 'agentic-selections')).toHaveLength(0);

      // Once back, it fades in.
      delete remote.home;
      expect(classesOf(keyed(render(), 'agentic-cursor-r:7:agent'))).toContain('is-returning');
    });

    it('keeps fading out an agent that its owner removes meanwhile', () => {
      render();
      remote.home = true;
      render();
      remotes = [];
      jest.advanceTimersByTime(300);
      expect(classesOf(keyed(render(), 'agentic-cursor-r:7:agent'))).toContain('is-home');
      jest.advanceTimersByTime(300);
      expect(keyed(render(), 'agentic-cursor-r:7:agent')).toBeUndefined();

      // Gone for good: it does not come back if an agent with the same key shows up later.
      remotes = [{ ...remote, home: undefined }];
      expect(classesOf(keyed(render(), 'agentic-cursor-r:7:agent'))).not.toContain('is-returning');
    });

    it('takes the duration from --upmade-agentic-cursor-fade-duration', () => {
      component.host = {} as HTMLElement;
      const original = globalThis.getComputedStyle;
      globalThis.getComputedStyle = (() => ({ getPropertyValue: (name: string) => (name === '--upmade-agentic-cursor-fade-duration' ? '1s' : '') })) as any;
      try {
        render();
        remote.home = true;
        render();
        jest.advanceTimersByTime(600);
        expect(keyed(render(), 'agentic-cursor-r:7:agent')).toBeDefined();
        jest.advanceTimersByTime(400);
        expect(keyed(render(), 'agentic-cursor-r:7:agent')).toBeUndefined();
      } finally {
        globalThis.getComputedStyle = original;
      }
    });
  });

  describe('label actions', () => {
    const removeAction = { id: 'remove', icon: 'x', label: 'Remove agent' };

    it('renders the buttons of a local agent after the name, marked as overlay controls', () => {
      cursors = [createCursor({ cursorActions: [removeAction] })];
      const [label] = byClass(component.render() as unknown as VNode, 'cursor-label');
      const buttons = byClass(label, 'cursor-label-action');

      expect(label.$attrs$!.class).toContain('has-actions');
      expect(buttons).toHaveLength(1);
      expect(buttons[0].$attrs$!['aria-label']).toBe('Remove agent');
      expect(buttons[0].$attrs$!['data-upmade-overlay-control']).toBe('');
      // Name first, then the buttons.
      expect(label.$children$!.map(child => child.$attrs$?.class)).toEqual(['cursor-label-icon cursor-label-dot', 'cursor-label-text', 'cursor-label-action']);
    });

    const clickX = (agentManager: { sendHome: jest.Mock; remove: jest.Mock }) => {
      const emitCursorLabelAction = jest.fn();
      Object.assign(component.core as any, { agentManager, engine: { emitCursorLabelAction } });
      cursors = [createCursor({ cursorActions: [removeAction] })];
      const [button] = byClass(component.render() as unknown as VNode, 'cursor-label-action');
      const element = { blur: jest.fn(), getBoundingClientRect: () => ({ x: 1 }) };
      (button.$attrs$!.onClick as (event: unknown) => void)({ currentTarget: element, detail: 1, stopPropagation: jest.fn() });
      return emitCursorLabelAction;
    };

    it('sends the agent home when the X is clicked and emits cursorLabelAction', () => {
      const agentManager = { sendHome: jest.fn(() => true), remove: jest.fn() };
      const emitCursorLabelAction = clickX(agentManager);

      expect(agentManager.sendHome).toHaveBeenCalledWith('agent');
      expect(agentManager.remove).not.toHaveBeenCalled();
      expect(emitCursorLabelAction).toHaveBeenCalledWith({ actionId: 'remove', cursorKind: 'agent', agentId: 'agent', anchorRect: { x: 1 } });
    });

    it('removes the agent when the X is clicked and there is no home', () => {
      const agentManager = { sendHome: jest.fn(() => false), remove: jest.fn() };
      clickX(agentManager);

      expect(agentManager.remove).toHaveBeenCalledWith('agent');
    });

    it("shows no buttons on collaborators' agents", () => {
      cursors = [];
      const remote = { ...createCursor({ cursorActions: [removeAction] }), key: 'r:7:agent', clientId: 7, isRemote: true };
      (component.core as any).remoteAgentManager = { getAll: () => [remote], onChange: () => () => undefined, onFrame: () => () => undefined };
      expect(byClass(component.render() as unknown as VNode, 'cursor-label-action')).toHaveLength(0);
    });
  });

  describe('status', () => {
    const labelOf = () => {
      const root = component.render() as unknown as VNode;
      const labels = byClass(root, 'cursor-label');
      expect(labels).toHaveLength(1);
      const [text] = byClass(labels[0], 'cursor-label-text');
      return { label: labels[0], text, value: (text.$children$?.[0] as { $text$?: string } | undefined)?.$text$ };
    };

    it('shows a single label with the name while the agent has no status', () => {
      cursors = [createCursor()];
      const { label, value } = labelOf();
      expect(value).toBe('Agent');
      expect(label.$attrs$!.class).not.toContain('has-status');
      expect(byClass(component.render() as unknown as VNode, 'agentic-cursor-status')).toHaveLength(0);
    });

    it('shows the status in place of the name, and the name again once it is cleared', () => {
      cursors = [createCursor({ status: 'Thinking…' })];
      let { label, text, value } = labelOf();
      expect(value).toBe('Thinking…');
      expect(label.$attrs$!.class).toContain('has-status');
      expect(label.$attrs$!.title).toBe('Agent: Thinking…');
      expect(text.$key$).toBe('status');

      cursors = [createCursor({ status: undefined })];
      ({ label, text, value } = labelOf());
      expect(value).toBe('Agent');
      expect(text.$key$).toBe('name');
    });

    it('keeps the text element when the status text changes, so it does not fade in again', () => {
      cursors = [createCursor({ status: 'One' })];
      const first = labelOf().text;
      cursors = [createCursor({ status: 'Two' })];
      const second = labelOf().text;

      expect(first.$key$).toBe('status');
      expect(second.$key$).toBe('status');
    });

    it('shows the status of an agent without a name', () => {
      cursors = [createCursor({ name: undefined, status: 'Working' })];
      const { label, value } = labelOf();
      expect(value).toBe('Working');
      expect(label.$attrs$!.title).toBe('Working');
    });
  });
});
