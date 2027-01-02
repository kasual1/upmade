import { UpmadeUnknownObject } from './unknown-object.class';
import { UpmadeCore } from '../core/core.class';

const core = { store: { state: { activeWorkspace: { id: 'workspace-1' } } } } as unknown as UpmadeCore;

const read = (stored: Record<string, unknown>) => UpmadeUnknownObject.create(core).deserialize<UpmadeUnknownObject>(stored);

describe('UpmadeUnknownObject', () => {
  const stored = () => ({
    __class__: 'UpmadeFutureObject',
    id: 'future-1',
    workspaceId: 'workspace-1',
    name: 'Chart',
    translateX: 10,
    translateY: 20,
    width: 300,
    height: 200,
    scale: 2,
    rotation: 0.5,
    zIndex: 7,
    opacity: 0.8,
    series: [{ values: [1, 2, null] }],
    options: { legend: { position: 'top' } },
  });

  it('reads the geometry of the stored object and keeps the class it was stored under', () => {
    const object = read(stored());

    expect(object.id).toBe('future-1');
    expect(object.__class__).toBe('UpmadeUnknownObject');
    expect(object.storedClass).toBe('UpmadeFutureObject');
    expect(object.boundingBox).toEqual(expect.objectContaining({ x: 10, y: 20 }));
    expect([object.width, object.height, object.scale, object.rotation, object.zIndex, object.opacity]).toEqual([300, 200, 2, 0.5, 7, 0.8]);
    expect(object.name).toBe('Chart');
  });

  it('serializes to the stored value', () => {
    expect(read(stored()).serialize()).toEqual(stored());
  });

  it('serializes what changed on the canvas and nothing else', () => {
    const value = stored();
    const object = read(value);
    object.translateX = 50;
    object.zIndex = 9;
    object.rotation = 1;
    object.isSelected = true;
    object.isMounted = true;

    expect(object.serialize()).toEqual({ ...stored(), translateX: 50, zIndex: 9, rotation: 1 });
    expect(value).toEqual(stored());
  });

  it('can be read again from what it serialized', () => {
    const object = read(stored());
    object.translateY = -5;
    const again = read(object.serialize());

    expect(again.translateY).toBe(-5);
    expect(again.serialize()).toEqual(object.serialize());
  });

  it.each([
    ['nothing', {}],
    ['values of other types', { __class__: 5, id: 7, name: {}, translateX: '10', translateY: null, width: 'wide', height: [], scale: {}, rotation: 'left', zIndex: null, opacity: 'half', padding: '4px' }],
    ['numbers that can not be drawn', { translateX: NaN, translateY: Infinity, width: -5, height: 0, scale: 0, rotation: NaN, zIndex: Infinity, opacity: NaN, padding: -3 }],
  ])('falls back to safe values for a stored object with %s, and saves it as it was', (_label, value) => {
    const object = read(value);

    expect(typeof object.id).toBe('string');
    expect(object.storedClass).toBeUndefined();
    expect(object.name).toBeUndefined();
    const { x, y, width, height } = object.rotatedBoundingBox;
    expect([x, y, width, height].every(Number.isFinite)).toBe(true);
    expect(width).toBeGreaterThan(0);
    expect(height).toBeGreaterThan(0);
    expect(object.transformationMatrix).not.toMatch(/NaN|Infinity|undefined/);
    expect([object.opacity, object.zIndex]).toEqual([1, 0]);
    expect(object.serialize()).toEqual(value);
  });
});
