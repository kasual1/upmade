import { UPMADE_LIVE_STROKE_FIELD, UPMADE_LIVE_STROKE_MAX_POINTS, UpmadeLiveStroke, UpmadeLiveStrokeHelper } from './live-stroke.helper';
import { ObjectHelper } from './object.helper';
import { UpmadePath } from '../classes/objects/path.class';
import { UpmadeBrushTool } from '../classes/tools/brush-tool.class';
import type { UpmadeCore } from '../classes/core/core.class';
import type { ThemeAwareColor } from '../constants/color-palette.constants';

const FILL: ThemeAwareColor = { light: '#112233', dark: '#ddeeff' };

/** An id like `ObjectHelper.generateUUID()` makes. */
const STROKE_ID = 'Str0keId9xQ4mZ7w';

const createPath = (points: number[][], overrides: Partial<UpmadePath> = {}): UpmadePath => {
  const path = new UpmadePath({ points, translateX: 12, translateY: -34, scale: 2, fill: FILL, strokeWidth: 6 });
  path.id = STROKE_ID;
  path.zIndex = 9;
  path.opacity = 0.5;
  return Object.assign(path, overrides);
};

const validPayload = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: STROKE_ID,
  v: 3,
  zIndex: 9,
  translateX: 12,
  translateY: -34,
  scale: 2,
  strokeWidth: 6,
  fill: { light: '#112233', dark: '#ddeeff' },
  opacity: 0.5,
  points: [0, 0, 10, 5, 20, 15],
  ...overrides,
});

/** A core that throws when a new zIndex is computed, so a path built from a payload must not ask for one. */
const createCore = () => {
  const currentZIndex = jest.fn(() => {
    throw new Error('currentZIndex must not be read');
  });
  const core = { store: {}, user: { id: 'bob' } };
  Object.defineProperty(core.store, 'currentZIndex', { get: currentZIndex });
  return { core: core as unknown as UpmadeCore, currentZIndex };
};

/**
 * Draws a stroke with the real brush tool (mouse) and returns the path as the brush last stored it, before pointer up.
 * The view state is how the stroke's translate and scale are derived.
 */
const drawWithBrush = (clientPoints: number[][], view: { scale: number; translateX: number; translateY: number; lockDrawingScale: boolean }) => {
  const stored = new Map<string, UpmadePath>();
  const core = {
    user: { id: 'alice' },
    store: {
      state: {
        isDrawing: false,
        pointers: new Map(),
        activeWorkspace: { id: 'ws-1' },
        activeTool: null,
        ...view,
      },
      offsetX: 5,
      offsetY: 7,
      currentZIndex: 42,
      objects: {
        insert: (object: UpmadePath) => stored.set(object.id, object),
        update: (object: UpmadePath) => stored.set(object.id, object),
        findById: (id: string) => stored.get(id),
        setActiveDrawingObject: () => undefined,
      },
      onStateChange: () => () => undefined,
    },
  };
  const brush = new UpmadeBrushTool(core as unknown as UpmadeCore);
  brush.color = FILL;
  brush.size = 8;
  brush.opacity = 0.75;
  const event = ([x, y]: number[]) => ({ pointerType: 'mouse', button: 0, clientX: x, clientY: y, cancelable: false }) as unknown as PointerEvent;

  brush.handlePointerDown(event(clientPoints[0]));
  clientPoints.slice(1).forEach(point => brush.handlePointerMove(event(point)));

  expect(stored.size).toBe(1);
  return { path: Array.from(stored.values())[0], core: core as unknown as UpmadeCore };
};

/** Where a point of a path lands on the canvas, as `UpmadePath.getCanvasPoints()` places it (without rotation). */
const canvasPointOf = (path: UpmadePath, index: number): number[] => [
  (path.points[index][0] - path.x) / path.scale + path.translateX,
  (path.points[index][1] - path.y) / path.scale + path.translateY,
];

/** What a collaborator renders and hit-tests a path by. */
const geometryOf = (path: UpmadePath) => ({
  id: path.id,
  workspaceId: path.workspaceId,
  userId: path.userId,
  points: path.points,
  d: path.d,
  x: path.x,
  y: path.y,
  width: path.width,
  height: path.height,
  translateX: path.translateX,
  translateY: path.translateY,
  scale: path.scale,
  strokeWidth: path.strokeWidth,
  fill: path.fill,
  opacity: path.opacity,
  zIndex: path.zIndex,
  rotation: path.rotation,
  isCompleted: path.isCompleted,
});

describe('UpmadeLiveStrokeHelper', () => {
  it('uses the pendingStroke awareness field', () => {
    expect(UPMADE_LIVE_STROKE_FIELD).toBe('pendingStroke');
  });

  describe('toPayload', () => {
    it('lists the points flat, rounded to 2 decimals', () => {
      const path = createPath([
        [1.234, -5.678],
        [10.1049, 3.999],
        [-0.001, 7],
      ]);

      expect(UpmadeLiveStrokeHelper.toPayload(path, 0).points).toEqual([1.23, -5.68, 10.1, 4, -0, 7]);
    });

    it('does not change the points of the path', () => {
      const path = createPath([[1.234, -5.678]]);

      UpmadeLiveStrokeHelper.toPayload(path, 0);

      expect(path.points).toEqual([[1.234, -5.678]]);
    });

    it('copies the id, version, zIndex, translate, scale and style', () => {
      const path = createPath([[0, 0]]);
      path.translateX = 12;
      path.translateY = -34;

      const payload = UpmadeLiveStrokeHelper.toPayload(path, 7);

      expect({ ...payload, points: undefined }).toEqual({
        id: STROKE_ID,
        v: 7,
        zIndex: 9,
        translateX: 12,
        translateY: -34,
        scale: 2,
        strokeWidth: 6,
        fill: FILL,
        opacity: 0.5,
        points: undefined,
      });
    });

    it('holds only what the path is built from', () => {
      const payload = UpmadeLiveStrokeHelper.toPayload(createPath([[0, 0]]), 0);

      expect(Object.keys(payload).sort()).toEqual(['fill', 'id', 'opacity', 'points', 'scale', 'strokeWidth', 'translateX', 'translateY', 'v', 'zIndex']);
    });

    it('includes at most the first UPMADE_LIVE_STROKE_MAX_POINTS points', () => {
      const points = Array.from({ length: UPMADE_LIVE_STROKE_MAX_POINTS + 10 }, (_, i) => [i, -i]);

      const payload = UpmadeLiveStrokeHelper.toPayload(createPath(points), 0);

      expect(payload.points).toHaveLength(UPMADE_LIVE_STROKE_MAX_POINTS * 2);
      expect(payload.points.slice(-2)).toEqual([UPMADE_LIVE_STROKE_MAX_POINTS - 1, -(UPMADE_LIVE_STROKE_MAX_POINTS - 1)]);
    });

    it('marks a stroke whose points were cut as truncated', () => {
      const points = Array.from({ length: UPMADE_LIVE_STROKE_MAX_POINTS + 1 }, (_, i) => [i, -i]);

      const payload = UpmadeLiveStrokeHelper.toPayload(createPath(points), 0);

      expect(payload.truncated).toBe(true);
      expect(Object.keys(payload).sort()).toEqual(['fill', 'id', 'opacity', 'points', 'scale', 'strokeWidth', 'translateX', 'translateY', 'truncated', 'v', 'zIndex']);
    });

    it('includes all points of a stroke at the limit, without marking it as truncated', () => {
      const points = Array.from({ length: UPMADE_LIVE_STROKE_MAX_POINTS }, (_, i) => [i, i]);

      const payload = UpmadeLiveStrokeHelper.toPayload(createPath(points), 0);

      expect(payload.points).toHaveLength(UPMADE_LIVE_STROKE_MAX_POINTS * 2);
      expect(payload).not.toHaveProperty('truncated');
    });

    it('produces a payload that parse() accepts', () => {
      const payload = UpmadeLiveStrokeHelper.toPayload(createPath([[0, 0]]), 0);

      expect(UpmadeLiveStrokeHelper.parse(payload)).toEqual(payload);
    });

    it('produces a truncated payload that parse() accepts, through JSON', () => {
      const points = Array.from({ length: UPMADE_LIVE_STROKE_MAX_POINTS + 3 }, (_, i) => [i, i / 2]);
      const payload = UpmadeLiveStrokeHelper.toPayload(createPath(points), 4);

      const parsed = UpmadeLiveStrokeHelper.parse(JSON.parse(JSON.stringify(payload)));

      expect(parsed).toEqual(payload);
      expect(parsed?.truncated).toBe(true);
    });

    it('keeps the translate of a stroke whose shared points are where its bounds are', () => {
      const path = createPath([
        [0, 0],
        [10, 5],
      ]);

      const payload = UpmadeLiveStrokeHelper.toPayload(path, 0);

      expect(payload.translateX).toBe(path.translateX);
      expect(payload.translateY).toBe(path.translateY);
    });

    it('places the shared points of a truncated stroke where the sender draws them, when later points extend its bounds', () => {
      // The first points run right and down; the cut ones run far left and up, so the path's bounds start there.
      const shared = Array.from({ length: UPMADE_LIVE_STROKE_MAX_POINTS }, (_, i) => [100 + i / 10, 200 + i / 20]);
      const cut = [
        [-500, -800],
        [-900, -300],
      ];
      const path = createPath([...shared, ...cut]);
      expect(path.x).toBe(-900 - 3);
      expect(path.y).toBe(-800 - 3);

      const wire = JSON.parse(JSON.stringify(UpmadeLiveStrokeHelper.toPayload(path, 7)));
      const built = UpmadeLiveStrokeHelper.toPath(createCore().core, UpmadeLiveStrokeHelper.parse(wire)!, {});

      expect(built.points).toHaveLength(UPMADE_LIVE_STROKE_MAX_POINTS);
      for (const i of [0, 1, 2500, UPMADE_LIVE_STROKE_MAX_POINTS - 1]) {
        const [builtX, builtY] = canvasPointOf(built, i);
        const [drawnX, drawnY] = canvasPointOf(path, i);
        expect(builtX).toBeCloseTo(drawnX, 6);
        expect(builtY).toBeCloseTo(drawnY, 6);
      }
    });

    it('places the shared points of a truncated stroke where the sender draws them, when its rounded points move the bounds', () => {
      const shared = Array.from({ length: UPMADE_LIVE_STROKE_MAX_POINTS }, (_, i) => [50.004 + i, 70.996 - i / 1000]);
      const path = createPath([...shared, [10000.123, 10000.456]]);

      const built = UpmadeLiveStrokeHelper.toPath(createCore().core, UpmadeLiveStrokeHelper.toPayload(path, 1), {});

      for (const i of [0, 17, UPMADE_LIVE_STROKE_MAX_POINTS - 1]) {
        const [builtX, builtY] = canvasPointOf(built, i);
        const [drawnX, drawnY] = canvasPointOf(path, i);
        expect(Math.abs(builtX - drawnX)).toBeLessThanOrEqual(0.005 / path.scale + 1e-9);
        expect(Math.abs(builtY - drawnY)).toBeLessThanOrEqual(0.005 / path.scale + 1e-9);
      }
    });
  });

  describe('isSameStroke', () => {
    const payload = (overrides: Partial<UpmadeLiveStroke> = {}): UpmadeLiveStroke => ({
      ...(UpmadeLiveStrokeHelper.parse(validPayload()) as UpmadeLiveStroke),
      ...overrides,
    });

    it('is true for payloads that differ only in their version', () => {
      expect(UpmadeLiveStrokeHelper.isSameStroke(payload({ v: 1 }), payload({ v: 2 }))).toBe(true);
    });

    it('is true for equal payloads that do not share their fill and points', () => {
      const a = payload();
      const b = JSON.parse(JSON.stringify(a)) as UpmadeLiveStroke;

      expect(b.fill).not.toBe(a.fill);
      expect(b.points).not.toBe(a.points);
      expect(UpmadeLiveStrokeHelper.isSameStroke(a, b)).toBe(true);
    });

    it('is true for truncated payloads that differ only in their version', () => {
      expect(UpmadeLiveStrokeHelper.isSameStroke(payload({ v: 1, truncated: true }), payload({ v: 9, truncated: true }))).toBe(true);
    });

    it.each<[string, Partial<UpmadeLiveStroke>]>([
      ['id', { id: 'OtherStroke0001' }],
      ['zIndex', { zIndex: 10 }],
      ['translateX', { translateX: 12.5 }],
      ['translateY', { translateY: -33 }],
      ['scale', { scale: 1 }],
      ['strokeWidth', { strokeWidth: 7 }],
      ['opacity', { opacity: 0.6 }],
      ['truncated', { truncated: true }],
      ['fill value', { fill: { light: '#112233', dark: '#000000' } }],
      ['fill keys', { fill: { light: '#112233', dark: '#ddeeff', label: 'Ink' } }],
      ['point count', { points: [0, 0, 10, 5] }],
    ])('is false when the %s differs', (_label, overrides) => {
      expect(UpmadeLiveStrokeHelper.isSameStroke(payload(), payload(overrides))).toBe(false);
      expect(UpmadeLiveStrokeHelper.isSameStroke(payload(overrides), payload())).toBe(false);
    });

    it('is false when fills have the same number of keys but different ones', () => {
      const a = payload({ fill: { light: '#112233', dark: '#ddeeff', sepia: '#704214' } });
      const b = payload({ fill: { light: '#112233', dark: '#ddeeff', label: '#704214' } });

      expect(UpmadeLiveStrokeHelper.isSameStroke(a, b)).toBe(false);
      expect(UpmadeLiveStrokeHelper.isSameStroke(b, a)).toBe(false);
    });

    it.each([0, 1, 4, 5])('is false when only the coordinate at index %i differs', index => {
      const points = [0, 0, 10, 5, 20, 15];
      points[index] += 0.01;

      expect(UpmadeLiveStrokeHelper.isSameStroke(payload(), payload({ points }))).toBe(false);
    });
  });

  describe('toDiscarded and parseDiscarded', () => {
    it('marks a stroke as given up', () => {
      expect(UpmadeLiveStrokeHelper.toDiscarded(STROKE_ID)).toEqual({ id: STROKE_ID, discarded: true });
    });

    it('reads the id back, through JSON as awareness sends it', () => {
      const wire = JSON.parse(JSON.stringify(UpmadeLiveStrokeHelper.toDiscarded(STROKE_ID)));

      expect(UpmadeLiveStrokeHelper.parseDiscarded(wire)).toBe(STROKE_ID);
    });

    it('reads the id of a marker for a stroke the brush started', () => {
      const id = ObjectHelper.generateUUID();

      expect(UpmadeLiveStrokeHelper.parseDiscarded(UpmadeLiveStrokeHelper.toDiscarded(id))).toBe(id);
    });

    it.each([
      ['undefined', undefined],
      ['null', null],
      ['false', false],
      ['a string', STROKE_ID],
      ['a number', 42],
      ['an array', [STROKE_ID, true]],
      ['a missing discarded flag', { id: STROKE_ID }],
      ['a false discarded flag', { id: STROKE_ID, discarded: false }],
      ['a string discarded flag', { id: STROKE_ID, discarded: 'true' }],
      ['a numeric discarded flag', { id: STROKE_ID, discarded: 1 }],
      ['a missing id', { discarded: true }],
      ['a numeric id', { id: 12345678, discarded: true }],
      ['an id that is too short', { id: 'abc1234', discarded: true }],
      ['an id that is too long', { id: 'a'.repeat(65), discarded: true }],
      ['an id with a dash', { id: 'arrow-end-abc', discarded: true }],
    ])('returns null for %s', (_label, value) => {
      expect(UpmadeLiveStrokeHelper.parseDiscarded(value)).toBeNull();
    });

    it('returns null for a stroke that is being drawn', () => {
      expect(UpmadeLiveStrokeHelper.parseDiscarded(validPayload())).toBeNull();
    });

    it('is not mistaken for a stroke by parse()', () => {
      expect(UpmadeLiveStrokeHelper.parse(UpmadeLiveStrokeHelper.toDiscarded(STROKE_ID))).toBeNull();
    });
  });

  describe('parse', () => {
    it('accepts a valid payload', () => {
      expect(UpmadeLiveStrokeHelper.parse(validPayload())).toEqual(validPayload());
    });

    it('accepts a color with more themes and a label', () => {
      const fill = { light: '#000', dark: '#fff', sepia: '#704214', label: 'Ink' };

      expect(UpmadeLiveStrokeHelper.parse(validPayload({ fill }))?.fill).toEqual(fill);
    });

    it('accepts a single point and the bounds of the ranges', () => {
      expect(UpmadeLiveStrokeHelper.parse(validPayload({ points: [1, 2] }))).not.toBeNull();
      expect(UpmadeLiveStrokeHelper.parse(validPayload({ v: 0, opacity: 0 }))).not.toBeNull();
      expect(UpmadeLiveStrokeHelper.parse(validPayload({ opacity: 1, strokeWidth: 10000 }))).not.toBeNull();
      expect(UpmadeLiveStrokeHelper.parse(validPayload({ points: new Array(UPMADE_LIVE_STROKE_MAX_POINTS * 2).fill(1) }))).not.toBeNull();
    });

    it('accepts negative and fractional coordinates and a negative zIndex', () => {
      const payload = validPayload({ zIndex: -3, translateX: -1e6, translateY: 0.25, points: [-1.5, 2.25] });

      expect(UpmadeLiveStrokeHelper.parse(payload)).toEqual(payload);
    });

    it('accepts the ids ObjectHelper.generateUUID() makes', () => {
      for (let i = 0; i < 20; i++) {
        const id = ObjectHelper.generateUUID();

        expect(id).toHaveLength(16);
        expect(UpmadeLiveStrokeHelper.parse(validPayload({ id }))?.id).toBe(id);
      }
    });

    it.each([
      ['8', 'aB3dE5gH'],
      ['64', 'aZ09'.repeat(16)],
      ['digits only', '0123456789'],
    ])('accepts an id of %s characters', (_label, id) => {
      expect(UpmadeLiveStrokeHelper.parse(validPayload({ id }))?.id).toBe(id);
    });

    it.each([
      ['2147483647', 2147483647],
      ['-2147483647', -2147483647],
      ['0', 0],
    ])('accepts the zIndex %s', (_label, zIndex) => {
      expect(UpmadeLiveStrokeHelper.parse(validPayload({ zIndex }))?.zIndex).toBe(zIndex);
    });

    it('accepts coordinates of up to 1e9 in either direction', () => {
      const payload = validPayload({ translateX: 1e9, translateY: -1e9, points: [1e9, -1e9, -1e9, 1e9] });

      expect(UpmadeLiveStrokeHelper.parse(payload)).toEqual(payload);
    });

    it.each([1e-6, 1e6])('accepts the scale %s', scale => {
      expect(UpmadeLiveStrokeHelper.parse(validPayload({ scale }))?.scale).toBe(scale);
    });

    it('accepts and keeps a truncated stroke', () => {
      const parsed = UpmadeLiveStrokeHelper.parse(validPayload({ truncated: true }));

      expect(parsed).toEqual(validPayload({ truncated: true }));
      expect(parsed?.truncated).toBe(true);
    });

    it('does not add truncated to a stroke without it', () => {
      expect(UpmadeLiveStrokeHelper.parse(validPayload())).not.toHaveProperty('truncated');
    });

    it('drops unknown fields', () => {
      const parsed = UpmadeLiveStrokeHelper.parse(validPayload({ extra: 'x', d: 'M0 0' }));

      expect(parsed).not.toHaveProperty('extra');
      expect(parsed).not.toHaveProperty('d');
    });

    it('returns a fill that does not alias the received one', () => {
      const fill = { light: '#000', dark: '#fff' };

      const parsed = UpmadeLiveStrokeHelper.parse(validPayload({ fill }))!;
      fill.light = '#f00';

      expect(parsed.fill).not.toBe(fill);
      expect(parsed.fill.light).toBe('#000');
    });

    it.each([
      ['undefined', undefined],
      ['null', null],
      ['false', false],
      ['0', 0],
      ['a string', 'stroke'],
      ['a number', 42],
    ])('rejects %s', (_label, value) => {
      expect(UpmadeLiveStrokeHelper.parse(value)).toBeNull();
    });

    it.each([
      ['a missing id', { id: undefined }],
      ['an empty id', { id: '' }],
      ['an id of 7 characters', { id: 'aB3dE5g' }],
      ['an id of 65 characters', { id: 'aZ09'.repeat(16) + 'x' }],
      ['an id with a dash', { id: 'stroke-1' }],
      ['an id with an underscore', { id: 'stroke_123' }],
      ['an id with a space', { id: 'stroke 123' }],
      ['an id with non-ASCII letters', { id: 'strökeId123' }],
      ['an id like a line marker', { id: 'arrow-end-abc' }],
      ['an id like an element of the canvas', { id: 'origin' }],
      ['a numeric id', { id: 42 }],
      ['a zIndex above 2147483647', { zIndex: 2147483648 }],
      ['a zIndex below -2147483647', { zIndex: -2147483648 }],
      ['a fractional zIndex', { zIndex: 2.5 }],
      ['a fractional negative zIndex', { zIndex: -2147483646.5 }],
      ['a translateX above 1e9', { translateX: 1e9 + 1 }],
      ['a translateX below -1e9', { translateX: -(1e9 + 1) }],
      ['a translateY above 1e9', { translateY: 1e9 + 1 }],
      ['a translateY below -1e9', { translateY: -(1e9 + 1) }],
      ['a first coordinate above 1e9', { points: [1e9 + 1, 0] }],
      ['a later coordinate below -1e9', { points: [0, 0, 5, -(1e9 + 1)] }],
      ['a scale below 1e-6', { scale: 9e-7 }],
      ['a scale above 1e6', { scale: 1e6 + 1 }],
      ['a false truncated', { truncated: false }],
      ['a numeric truncated', { truncated: 1 }],
      ['a string truncated', { truncated: 'true' }],
      ['a null truncated', { truncated: null }],
      ['a missing version', { v: undefined }],
      ['a negative version', { v: -1 }],
      ['a fractional version', { v: 1.5 }],
      ['an unsafe version', { v: Number.MAX_SAFE_INTEGER + 1 }],
      ['a string version', { v: '1' }],
      ['a NaN zIndex', { zIndex: NaN }],
      ['an infinite zIndex', { zIndex: Infinity }],
      ['a string zIndex', { zIndex: '1' }],
      ['an infinite translateX', { translateX: -Infinity }],
      ['a NaN translateY', { translateY: NaN }],
      ['a missing translateY', { translateY: undefined }],
      ['a zero scale', { scale: 0 }],
      ['a negative scale', { scale: -1 }],
      ['an infinite scale', { scale: Infinity }],
      ['a zero strokeWidth', { strokeWidth: 0 }],
      ['a negative strokeWidth', { strokeWidth: -2 }],
      ['a strokeWidth above 10000', { strokeWidth: 10001 }],
      ['a NaN strokeWidth', { strokeWidth: NaN }],
      ['a negative opacity', { opacity: -0.1 }],
      ['an opacity above 1', { opacity: 1.1 }],
      ['a string opacity', { opacity: '1' }],
      ['missing points', { points: undefined }],
      ['points that are not an array', { points: { 0: 1, 1: 2, length: 2 } }],
      ['no points', { points: [] }],
      ['a single coordinate', { points: [1] }],
      ['an odd number of coordinates', { points: [1, 2, 3] }],
      ['too many points', { points: new Array(UPMADE_LIVE_STROKE_MAX_POINTS * 2 + 2).fill(1) }],
      ['a string coordinate', { points: [1, '2'] }],
      ['a null coordinate', { points: [1, null] }],
      ['a NaN coordinate', { points: [1, NaN] }],
      ['an infinite coordinate', { points: [Infinity, 1] }],
      [
        'nested points',
        {
          points: [
            [1, 2],
            [3, 4],
          ],
        },
      ],
      ['a missing fill', { fill: undefined }],
      ['a string fill', { fill: '#000' }],
      ['an array fill', { fill: ['#000', '#fff'] }],
      ['a fill without light', { fill: { dark: '#fff' } }],
      ['a fill without dark', { fill: { light: '#000' } }],
      ['a fill with a numeric value', { fill: { light: '#000', dark: 0 } }],
      ['a fill with a null value', { fill: { light: '#000', dark: '#fff', sepia: null } }],
      ['a fill with an object value', { fill: { light: '#000', dark: { r: 1 } } }],
      ['a fill value longer than 128 characters', { fill: { light: '#000', dark: 'x'.repeat(129) } }],
      ['a fill key longer than 128 characters', { fill: { light: '#000', dark: '#fff', ['k'.repeat(129)]: '#0f0' } }],
      ['a fill with more than 16 keys', { fill: Object.fromEntries([['light', '#000'], ['dark', '#fff'], ...Array.from({ length: 15 }, (_, i) => [`theme${i}`, '#0f0'])]) }],
    ])('rejects %s', (_label, overrides) => {
      expect(UpmadeLiveStrokeHelper.parse(validPayload(overrides))).toBeNull();
    });

    it('accepts a fill with 16 keys', () => {
      const fill = Object.fromEntries([['light', '#000'], ['dark', '#fff'], ...Array.from({ length: 14 }, (_, i) => [`theme${i}`, '#0f0'])]);

      expect(UpmadeLiveStrokeHelper.parse(validPayload({ fill }))?.fill).toEqual(fill);
    });

    it('rejects a fill with an object under __proto__ without polluting prototypes', () => {
      const fill = JSON.parse('{"light":"#000","dark":"#fff","__proto__":{"polluted":"yes"}}');

      const parsed = UpmadeLiveStrokeHelper.parse(validPayload({ fill }));

      expect(parsed).toBeNull();
      expect(({} as Record<string, unknown>)['polluted']).toBeUndefined();
    });

    it('keeps a plain fill when a __proto__ key holds a string', () => {
      const fill = JSON.parse('{"light":"#000","dark":"#fff","__proto__":"x"}');

      const parsed = UpmadeLiveStrokeHelper.parse(validPayload({ fill }))!;

      expect(Object.getPrototypeOf(parsed.fill)).toBe(Object.prototype);
      expect({ ...parsed.fill }).toEqual({ light: '#000', dark: '#fff' });
    });
  });

  describe('toPath', () => {
    it('builds the points, outline and style of the path the brush draws, without computing a new zIndex', () => {
      const { path: drawn } = drawWithBrush(
        [
          [100, 200],
          [110, 204],
          [130, 230],
          [180, 260],
        ],
        { scale: 1, translateX: -40, translateY: 25, lockDrawingScale: false },
      );
      const { core, currentZIndex } = createCore();
      const create = jest.spyOn(UpmadePath, 'create');

      const built = UpmadeLiveStrokeHelper.toPath(core, UpmadeLiveStrokeHelper.toPayload(drawn, 3), { workspaceId: 'ws-1', userId: 'alice' });

      expect(geometryOf(built)).toEqual(geometryOf(drawn));
      expect(built).toBeInstanceOf(UpmadePath);
      expect(built._core).toBe(core);
      expect(currentZIndex).not.toHaveBeenCalled();
      expect(create).not.toHaveBeenCalled();
      create.mockRestore();
    });

    it('builds the points, outline and style of the path the brush draws when zoomed, with the drawing scale locked or not', () => {
      const clientPoints = [
        [101, 203],
        [117, 209],
        [133, 241],
      ];
      for (const lockDrawingScale of [false, true]) {
        const { path: drawn } = drawWithBrush(clientPoints, { scale: 2, translateX: -40, translateY: 26, lockDrawingScale });
        const payload = UpmadeLiveStrokeHelper.toPayload(drawn, 1);

        const built = UpmadeLiveStrokeHelper.toPath(createCore().core, payload, { workspaceId: 'ws-1', userId: 'alice' });

        expect(geometryOf(built)).toEqual(geometryOf(drawn));
      }
    });

    it('places the path where the brush draws it in a panned and zoomed viewport, through JSON as awareness sends it', () => {
      const clientPoints = [
        [240, 130],
        [262, 151],
        [301, 199],
        [355, 214],
      ];
      const placementOf = (path: UpmadePath) => ({
        translateX: path.translateX,
        translateY: path.translateY,
        x: path.x,
        y: path.y,
        width: path.width,
        height: path.height,
        d: path.d,
        transformationMatrix: path.transformationMatrix,
      });
      for (const lockDrawingScale of [false, true]) {
        const { path: drawn } = drawWithBrush(clientPoints, { scale: 2, translateX: -173, translateY: 291, lockDrawingScale });
        const wire = JSON.parse(JSON.stringify(UpmadeLiveStrokeHelper.toPayload(drawn, 2)));

        const built = UpmadeLiveStrokeHelper.toPath(createCore().core, UpmadeLiveStrokeHelper.parse(wire)!, { workspaceId: 'ws-1', userId: 'alice' });

        expect(drawn.translateX).not.toBe(0);
        expect(drawn.translateY).not.toBe(0);
        expect(drawn.transformationMatrix).toBe(`matrix(${1 / drawn.scale}, 0, 0, ${1 / drawn.scale}, ${drawn.translateX}, ${drawn.translateY})`);
        expect(placementOf(built)).toEqual(placementOf(drawn));
      }
    });

    it('keeps the translate of the payload rather than offsetting it by the bounds of the points', () => {
      const payload = UpmadeLiveStrokeHelper.parse(validPayload({ translateX: 12, translateY: -34, scale: 2, points: [100, 200, 150, 260] }))!;

      const built = UpmadeLiveStrokeHelper.toPath(createCore().core, payload, {});

      expect(built.x).toBe(97);
      expect(built.y).toBe(197);
      expect(built.translateX).toBe(12);
      expect(built.translateY).toBe(-34);
      expect(built.transformationMatrix).toBe('matrix(0.5, 0, 0, 0.5, 12, -34)');
    });

    it('builds the points, outline and style of a single-point stroke like the brush starts one', () => {
      const { path: drawn } = drawWithBrush([[100, 200]], { scale: 1, translateX: 0, translateY: 0, lockDrawingScale: false });

      const built = UpmadeLiveStrokeHelper.toPath(createCore().core, UpmadeLiveStrokeHelper.toPayload(drawn, 0), { workspaceId: 'ws-1', userId: 'alice' });

      expect(geometryOf(built)).toEqual(geometryOf(drawn));
    });

    it('takes the zIndex and opacity from the payload and leaves the stroke uncompleted', () => {
      const payload = UpmadeLiveStrokeHelper.parse(validPayload({ zIndex: 77, opacity: 0.3 }))!;

      const built = UpmadeLiveStrokeHelper.toPath(createCore().core, payload, { workspaceId: 'ws-2', userId: 'carol' });

      expect(built.id).toBe(STROKE_ID);
      expect(built.zIndex).toBe(77);
      expect(built.opacity).toBe(0.3);
      expect(built.isCompleted).toBe(false);
      expect(built.workspaceId).toBe('ws-2');
      expect(built.userId).toBe('carol');
      expect(built.points).toEqual([
        [0, 0],
        [10, 5],
        [20, 15],
      ]);
    });

    it('leaves the workspace and user unset when the owner has none', () => {
      const payload = UpmadeLiveStrokeHelper.parse(validPayload())!;

      const built = UpmadeLiveStrokeHelper.toPath(createCore().core, payload, { workspaceId: null });

      expect(built.workspaceId).toBeUndefined();
      expect(built.userId).toBeUndefined();
    });

    it('does not share the points array of the payload', () => {
      const payload = UpmadeLiveStrokeHelper.parse(validPayload())!;

      const built = UpmadeLiveStrokeHelper.toPath(createCore().core, payload, {});
      payload.points[0] = 999;

      expect(built.points[0]).toEqual([0, 0]);
    });
  });

  describe('round trip', () => {
    it('shows a collaborator the stroke the brush draws, through JSON as awareness sends it', () => {
      // Fractions from a locked drawing scale: the collaborator sees the points rounded to 2 decimals.
      const { path: drawn } = drawWithBrush(
        [
          [100, 200],
          [113, 211],
          [139, 226],
          [170, 290],
        ],
        { scale: 3, translateX: -41, translateY: 17, lockDrawingScale: true },
      );
      const wire = JSON.parse(JSON.stringify({ [UPMADE_LIVE_STROKE_FIELD]: UpmadeLiveStrokeHelper.toPayload(drawn, 5) }));

      const payload = UpmadeLiveStrokeHelper.parse(wire[UPMADE_LIVE_STROKE_FIELD]) as UpmadeLiveStroke;
      const built = UpmadeLiveStrokeHelper.toPath(createCore().core, payload, { workspaceId: drawn.workspaceId, userId: drawn.userId });

      expect(payload.v).toBe(5);
      const roundedPoints = drawn.points.map(([x, y]) => [Math.round(x * 100) / 100, Math.round(y * 100) / 100]);
      expect(built.points).toEqual(roundedPoints);
      for (let i = 0; i < drawn.points.length; i++) {
        expect(Math.abs(built.points[i][0] - drawn.points[i][0])).toBeLessThanOrEqual(0.005 + 1e-9);
        expect(Math.abs(built.points[i][1] - drawn.points[i][1])).toBeLessThanOrEqual(0.005 + 1e-9);
      }
      const reference = new UpmadePath({
        points: roundedPoints,
        translateX: drawn.translateX,
        translateY: drawn.translateY,
        scale: drawn.scale,
        fill: drawn.fill,
        strokeWidth: drawn.strokeWidth,
      });
      expect(built.d).toBe(reference.d);
      expect({ x: built.x, y: built.y, width: built.width, height: built.height }).toEqual({
        x: reference.x,
        y: reference.y,
        width: reference.width,
        height: reference.height,
      });
      const placementFree = (path: UpmadePath) => ({
        ...geometryOf(path),
        points: null,
        d: null,
        x: null,
        y: null,
        width: null,
        height: null,
        translateX: null,
        translateY: null,
      });
      expect(placementFree(built)).toEqual(placementFree(drawn));
      // Every point lands where the sender draws it, give or take the rounding (at most 0.005 world units, divided by the scale).
      for (let i = 0; i < drawn.points.length; i++) {
        const [builtX, builtY] = canvasPointOf(built, i);
        const [drawnX, drawnY] = canvasPointOf(drawn, i);
        expect(Math.abs(builtX - drawnX)).toBeLessThanOrEqual(0.005 / drawn.scale + 1e-9);
        expect(Math.abs(builtY - drawnY)).toBeLessThanOrEqual(0.005 / drawn.scale + 1e-9);
      }
    });

    it('is stable: a built path gives the same points and style again', () => {
      const payload = UpmadeLiveStrokeHelper.parse(validPayload({ points: [0.12, 3.45, 6.78, 9.01] }))!;

      const built = UpmadeLiveStrokeHelper.toPath(createCore().core, payload, {});

      expect(UpmadeLiveStrokeHelper.toPayload(built, payload.v)).toEqual(payload);
    });
  });
});
