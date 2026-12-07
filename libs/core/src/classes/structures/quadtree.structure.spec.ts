import { UpmadeQuadtree } from './quadtree.structure';
import { UpmadeBoundingBox } from '../../interfaces/bounding-box.interface';

interface MockObject {
  id: string;
  rotatedBoundingBox: UpmadeBoundingBox;
}

const createObject = (id: string, x: number, y: number, width: number, height: number): MockObject => ({
  id,
  rotatedBoundingBox: { x, y, z: 0, width, height },
});

const WORLD_BOUNDS: UpmadeBoundingBox = { x: 0, y: 0, z: 0, width: 100, height: 100 };

describe('UpmadeQuadtree', () => {
  let tree: UpmadeQuadtree<any>;

  beforeEach(() => {
    tree = new UpmadeQuadtree(WORLD_BOUNDS);
  });

  describe('constructor', () => {
    it('should initialize with size 0', () => {
      expect(tree.size).toBe(0);
    });

    it('should accept a custom capacity', () => {
      const smallTree = new UpmadeQuadtree(WORLD_BOUNDS, 2);
      expect(smallTree.size).toBe(0);
    });
  });

  describe('insert', () => {
    it('should insert an object within bounds', () => {
      const obj = createObject('a', 10, 10, 20, 20);

      const result = tree.insert(obj);

      expect(result).toBe(true);
      expect(tree.size).toBe(1);
    });

    it('should reject an object outside bounds', () => {
      const obj = createObject('a', 200, 200, 10, 10);

      const result = tree.insert(obj);

      expect(result).toBe(false);
      expect(tree.size).toBe(0);
    });

    it('should insert multiple objects', () => {
      tree.insert(createObject('a', 10, 10, 5, 5));
      tree.insert(createObject('b', 60, 60, 5, 5));
      tree.insert(createObject('c', 10, 60, 5, 5));

      expect(tree.size).toBe(3);
    });

    it('should subdivide when capacity is exceeded', () => {
      const smallTree = new UpmadeQuadtree<any>(WORLD_BOUNDS, 2);

      smallTree.insert(createObject('a', 10, 10, 5, 5));
      smallTree.insert(createObject('b', 60, 10, 5, 5));
      // Third insert triggers subdivision
      smallTree.insert(createObject('c', 10, 60, 5, 5));

      expect(smallTree.size).toBe(3);
    });

    it('should reject object that does not intersect any child after subdivision', () => {
      const smallTree = new UpmadeQuadtree<any>(WORLD_BOUNDS, 1);

      smallTree.insert(createObject('a', 10, 10, 5, 5));
      // Forces subdivision, then tries to insert in children - object outside bounds
      const result = smallTree.insert(createObject('b', 200, 200, 5, 5));

      expect(result).toBe(false);
    });
  });

  describe('query', () => {
    it('should return empty array for empty tree', () => {
      const results = tree.query({ x: 0, y: 0, z: 0, width: 50, height: 50 });

      expect(results).toEqual([]);
    });

    it('should return objects that intersect the query range', () => {
      const obj = createObject('a', 10, 10, 20, 20);
      tree.insert(obj);

      const results = tree.query({ x: 0, y: 0, z: 0, width: 50, height: 50 });

      expect(results).toHaveLength(1);
      expect(results[0].id).toBe('a');
    });

    it('should not return objects outside the query range', () => {
      tree.insert(createObject('a', 80, 80, 10, 10));

      const results = tree.query({ x: 0, y: 0, z: 0, width: 50, height: 50 });

      expect(results).toEqual([]);
    });

    it('should return only matching objects from mixed set', () => {
      tree.insert(createObject('a', 10, 10, 5, 5));
      tree.insert(createObject('b', 80, 80, 5, 5));
      tree.insert(createObject('c', 20, 20, 5, 5));

      const results = tree.query({ x: 0, y: 0, z: 0, width: 50, height: 50 });

      const ids = results.map((r: any) => r.id).sort();
      expect(ids).toEqual(['a', 'c']);
    });

    it('should return objects from children after subdivision', () => {
      const smallTree = new UpmadeQuadtree<any>(WORLD_BOUNDS, 2);

      smallTree.insert(createObject('a', 10, 10, 5, 5));
      smallTree.insert(createObject('b', 60, 10, 5, 5));
      smallTree.insert(createObject('c', 10, 60, 5, 5));

      const results = smallTree.query({ x: 0, y: 0, z: 0, width: 50, height: 50 });

      expect(results.some((r: any) => r.id === 'a')).toBe(true);
    });

    it('should not return results when query range is outside tree bounds', () => {
      tree.insert(createObject('a', 10, 10, 5, 5));

      const results = tree.query({ x: 200, y: 200, z: 0, width: 50, height: 50 });

      expect(results).toEqual([]);
    });
  });

  describe('remove', () => {
    it('should remove an object by predicate', () => {
      tree.insert(createObject('a', 10, 10, 5, 5));
      tree.insert(createObject('b', 20, 20, 5, 5));

      const removed = tree.remove(o => o.id === 'a');

      expect(removed).toBe(1);
      expect(tree.size).toBe(1);
    });

    it('should return 0 when predicate matches nothing', () => {
      tree.insert(createObject('a', 10, 10, 5, 5));

      const removed = tree.remove(o => o.id === 'nonexistent');

      expect(removed).toBe(0);
      expect(tree.size).toBe(1);
    });

    it('should remove objects from child nodes after subdivision', () => {
      const smallTree = new UpmadeQuadtree<any>(WORLD_BOUNDS, 2);

      smallTree.insert(createObject('a', 10, 10, 5, 5));
      smallTree.insert(createObject('b', 60, 10, 5, 5));
      smallTree.insert(createObject('c', 10, 60, 5, 5));

      const removed = smallTree.remove(o => o.id === 'c');

      expect(removed).toBe(1);
      expect(smallTree.size).toBe(2);
    });

    it('should update size correctly after removing from empty tree', () => {
      const removed = tree.remove(o => o.id === 'a');

      expect(removed).toBe(0);
      expect(tree.size).toBe(0);
    });
  });

  describe('update', () => {
    it('should update an existing object in the root node', () => {
      const obj = createObject('a', 10, 10, 5, 5);
      tree.insert(obj);

      const updated = createObject('a', 30, 30, 10, 10);
      const result = tree.update(updated);

      expect(result).toBe(true);
      const all = tree.allObjects();
      expect(all[0].rotatedBoundingBox.x).toBe(30);
    });

    it('should return false when object is not found', () => {
      tree.insert(createObject('a', 10, 10, 5, 5));

      const result = tree.update(createObject('nonexistent', 10, 10, 5, 5));

      expect(result).toBe(false);
    });

    it('should update an object in child nodes after subdivision', () => {
      const smallTree = new UpmadeQuadtree<any>(WORLD_BOUNDS, 2);

      smallTree.insert(createObject('a', 10, 10, 5, 5));
      smallTree.insert(createObject('b', 60, 10, 5, 5));
      smallTree.insert(createObject('c', 10, 60, 5, 5));

      const updated = createObject('c', 10, 60, 20, 20);
      const result = smallTree.update(updated);

      expect(result).toBe(true);
    });
  });

  describe('reindex', () => {
    it('should reindex an object into a different query region after a large move', () => {
      const smallTree = new UpmadeQuadtree<any>(WORLD_BOUNDS, 2);
      smallTree.insert(createObject('a', 10, 10, 5, 5));
      smallTree.insert(createObject('b', 60, 10, 5, 5));
      smallTree.insert(createObject('c', 10, 60, 5, 5));

      const result = smallTree.reindex(createObject('a', 80, 80, 5, 5));

      expect(result).toBe(true);
      const oldRegion = smallTree.query({ x: 0, y: 0, z: 0, width: 50, height: 50 }).map((o: any) => o.id);
      const newRegion = smallTree.query({ x: 70, y: 70, z: 0, width: 30, height: 30 }).map((o: any) => o.id);
      expect(oldRegion).not.toContain('a');
      expect(newRegion).toContain('a');
    });

    it('should keep tree size stable after reindex', () => {
      tree.insert(createObject('a', 10, 10, 5, 5));
      tree.insert(createObject('b', 20, 20, 5, 5));
      tree.insert(createObject('c', 30, 30, 5, 5));

      const result = tree.reindex(createObject('a', 40, 40, 5, 5));

      expect(result).toBe(true);
      expect(tree.size).toBe(3);
    });

    it('should return false when object does not exist', () => {
      tree.insert(createObject('a', 10, 10, 5, 5));

      const result = tree.reindex(createObject('missing', 40, 40, 5, 5));

      expect(result).toBe(false);
      expect(tree.size).toBe(1);
    });
  });

  describe('filter', () => {
    it('should return objects matching the predicate', () => {
      tree.insert(createObject('a', 10, 10, 5, 5));
      tree.insert(createObject('b', 20, 20, 5, 5));
      tree.insert(createObject('c', 30, 30, 5, 5));

      const results = tree.filter(o => o.id === 'a' || o.id === 'c');

      const ids = results.map((r: any) => r.id).sort();
      expect(ids).toEqual(['a', 'c']);
    });

    it('should return empty array when nothing matches', () => {
      tree.insert(createObject('a', 10, 10, 5, 5));

      const results = tree.filter(o => o.id === 'nonexistent');

      expect(results).toEqual([]);
    });

    it('should filter across child nodes after subdivision', () => {
      const smallTree = new UpmadeQuadtree<any>(WORLD_BOUNDS, 2);

      smallTree.insert(createObject('a', 10, 10, 5, 5));
      smallTree.insert(createObject('b', 60, 10, 5, 5));
      smallTree.insert(createObject('c', 10, 60, 5, 5));

      const results = smallTree.filter(o => o.id !== 'b');

      const ids = results.map((r: any) => r.id).sort();
      expect(ids).toEqual(['a', 'c']);
    });
  });

  describe('allObjects', () => {
    it('should return empty array for empty tree', () => {
      expect(tree.allObjects()).toEqual([]);
    });

    it('should return all inserted objects', () => {
      tree.insert(createObject('a', 10, 10, 5, 5));
      tree.insert(createObject('b', 60, 60, 5, 5));

      const all = tree.allObjects();

      expect(all).toHaveLength(2);
      const ids = all.map((o: any) => o.id).sort();
      expect(ids).toEqual(['a', 'b']);
    });

    it('should collect objects from child nodes after subdivision', () => {
      const smallTree = new UpmadeQuadtree<any>(WORLD_BOUNDS, 2);

      smallTree.insert(createObject('a', 10, 10, 5, 5));
      smallTree.insert(createObject('b', 60, 10, 5, 5));
      smallTree.insert(createObject('c', 10, 60, 5, 5));
      smallTree.insert(createObject('d', 60, 60, 5, 5));

      const all = smallTree.allObjects();

      expect(all).toHaveLength(4);
    });
  });

  describe('reset', () => {
    it('should clear all objects and reset size', () => {
      tree.insert(createObject('a', 10, 10, 5, 5));
      tree.insert(createObject('b', 60, 60, 5, 5));

      tree.reset();

      expect(tree.size).toBe(0);
      expect(tree.allObjects()).toEqual([]);
    });

    it('should allow inserting after reset', () => {
      tree.insert(createObject('a', 10, 10, 5, 5));
      tree.reset();

      tree.insert(createObject('b', 20, 20, 5, 5));

      expect(tree.size).toBe(1);
      expect(tree.allObjects()[0].id).toBe('b');
    });
  });

  describe('edge cases', () => {
    it('should handle objects at the boundary edge', () => {
      // Object touching the right/bottom edge exactly - should NOT intersect
      const edgeObj = createObject('edge', 100, 100, 10, 10);

      const result = tree.insert(edgeObj);

      expect(result).toBe(false);
    });

    it('should handle objects overlapping the boundary', () => {
      const obj = createObject('overlap', 90, 90, 20, 20);

      const result = tree.insert(obj);

      expect(result).toBe(true);
    });

    it('should handle zero-size objects at origin', () => {
      const obj = createObject('zero', 0, 0, 0, 0);

      // Zero-width/height won't intersect due to strict inequality checks
      const result = tree.insert(obj);

      expect(result).toBe(false);
    });

    it('should maintain correct size through mixed operations', () => {
      tree.insert(createObject('a', 10, 10, 5, 5));
      tree.insert(createObject('b', 20, 20, 5, 5));
      tree.insert(createObject('c', 30, 30, 5, 5));

      expect(tree.size).toBe(3);

      tree.remove(o => o.id === 'b');

      expect(tree.size).toBe(2);

      tree.insert(createObject('d', 40, 40, 5, 5));

      expect(tree.size).toBe(3);
    });
  });
});

/**
 * Randomized check of the grid index against a brute-force model: the model keeps the insertion order the index
 * documents (insert/reindex move an id to the end, update/refresh keep its place) and answers every query by
 * filtering all objects by their live bounding box.
 */
describe('UpmadeQuadtree (randomized against brute force)', () => {
  interface RandomObject {
    id: string;
    zIndex: number;
    scanned: boolean;
    countsZ: boolean;
    rotatedBoundingBox: UpmadeBoundingBox;
  }

  const INFINITE_BOUNDS: UpmadeBoundingBox = { x: -Infinity, y: -Infinity, z: 0, width: Infinity, height: Infinity };

  /** Small deterministic PRNG (mulberry32). */
  const createRandom = (seed: number) => {
    let a = seed >>> 0;
    return (): number => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  const randomBox = (random: () => number, cellSize: number): UpmadeBoundingBox => {
    const kind = random();
    const coordinate = () => (random() - 0.5) * cellSize * 40;
    if (kind < 0.02) {
      return { x: NaN, y: coordinate(), z: 0, width: 10, height: 10 };
    }
    if (kind < 0.04) {
      return { x: coordinate(), y: coordinate(), z: 0, width: Infinity, height: 10 };
    }
    if (kind < 0.06) {
      // Huge: more cells than one object may occupy in the grid.
      return { x: coordinate(), y: coordinate(), z: 0, width: cellSize * 30, height: cellSize * 30 };
    }
    if (kind < 0.08) {
      return { x: coordinate(), y: coordinate(), z: 0, width: 0, height: random() * cellSize };
    }
    if (kind < 0.1) {
      // Exactly on cell edges.
      const x = Math.round(coordinate() / cellSize) * cellSize;
      const y = Math.round(coordinate() / cellSize) * cellSize;
      return { x, y, z: 0, width: cellSize, height: cellSize };
    }
    if (kind < 0.11) {
      return { x: coordinate(), y: coordinate(), z: 0, width: -random() * cellSize, height: random() * cellSize };
    }
    const scale = kind < 0.7 ? cellSize / 2 : cellSize * 4;
    return { x: coordinate(), y: coordinate(), z: 0, width: random() * scale, height: random() * scale };
  };

  const randomRange = (random: () => number, cellSize: number): UpmadeBoundingBox => {
    const kind = random();
    if (kind < 0.03) {
      return INFINITE_BOUNDS;
    }
    if (kind < 0.05) {
      return { x: NaN, y: 0, z: 0, width: 100, height: 100 };
    }
    if (kind < 0.1) {
      // A point.
      return { x: (random() - 0.5) * cellSize * 40, y: (random() - 0.5) * cellSize * 40, z: 0, width: 0, height: 0 };
    }
    const scale = kind < 0.6 ? cellSize * 3 : cellSize * 25;
    return {
      x: (random() - 0.5) * cellSize * 50,
      y: (random() - 0.5) * cellSize * 50,
      z: 0,
      width: random() * scale,
      height: random() * scale,
    };
  };

  const ids = (objects: RandomObject[]) => objects.map(o => o.id);

  const run = (seed: number, cellSize: number, operations: number) => {
    const random = createRandom(seed);
    const index = new UpmadeQuadtree<RandomObject>(INFINITE_BOUNDS, 8, {
      cellSize,
      alwaysScan: o => o.scanned,
      countsForZIndex: o => o.countsZ,
    });
    // Model: id -> object, in index order.
    let model: RandomObject[] = [];
    let nextId = 0;

    const pick = (): RandomObject | undefined => model[Math.floor(random() * model.length)];
    const replaceInModel = (object: RandomObject, moveToEnd: boolean) => {
      const at = model.findIndex(o => o.id === object.id);
      if (moveToEnd) {
        model.splice(at, 1);
        model.push(object);
      } else {
        model[at] = object;
      }
    };

    for (let step = 0; step < operations; step++) {
      const op = random();
      const target = pick();

      if (op < 0.3 || !target) {
        const object: RandomObject = {
          id: `o${nextId++}`,
          zIndex: Math.floor(random() * 50),
          scanned: random() < 0.05,
          countsZ: random() < 0.9,
          rotatedBoundingBox: randomBox(random, cellSize),
        };
        expect(index.insert(object)).toBe(true);
        model.push(object);
      } else if (op < 0.45) {
        // Move in place, then update with the same instance.
        target.rotatedBoundingBox = randomBox(random, cellSize);
        target.zIndex = Math.floor(random() * 50);
        expect(index.update(target)).toBe(true);
      } else if (op < 0.55) {
        // Update with a new instance (like a remote change).
        const copy = { ...target, rotatedBoundingBox: randomBox(random, cellSize) };
        expect(index.update(copy)).toBe(true);
        replaceInModel(copy, false);
      } else if (op < 0.65) {
        const copy = { ...target, rotatedBoundingBox: randomBox(random, cellSize), zIndex: Math.floor(random() * 50) };
        expect(index.reindex(copy)).toBe(true);
        replaceInModel(copy, true);
      } else if (op < 0.72) {
        target.rotatedBoundingBox = randomBox(random, cellSize);
        expect(index.refresh(target)).toBe(true);
        // A stale instance is not repositioned.
        expect(index.refresh({ ...target })).toBe(false);
      } else if (op < 0.75) {
        // Same id inserted again: replaced and moved to the end.
        const copy = { ...target, rotatedBoundingBox: randomBox(random, cellSize) };
        expect(index.insert(copy)).toBe(true);
        replaceInModel(copy, true);
      } else if (op < 0.85) {
        expect(index.removeById(target.id)).toBe(true);
        expect(index.removeById(target.id)).toBe(false);
        model = model.filter(o => o.id !== target.id);
      } else if (op < 0.88) {
        const threshold = Math.floor(random() * 50);
        const removed = model.filter(o => o.zIndex < threshold && random() < 0.3).map(o => o.id);
        const removedSet = new Set(removed);
        expect(index.remove(o => removedSet.has(o.id))).toBe(removed.length);
        model = model.filter(o => !removedSet.has(o.id));
      } else if (op < 0.9) {
        // Objects that are always scanned may move without telling the index.
        const scanned = model.filter(o => o.scanned);
        if (scanned.length > 0) {
          scanned[Math.floor(random() * scanned.length)].rotatedBoundingBox = randomBox(random, cellSize);
        }
      } else if (op < 0.901) {
        index.reset();
        model = [];
      }

      // Queries, in index order and without duplicates.
      for (let q = 0; q < 3; q++) {
        const range = randomRange(random, cellSize);
        const expected = model.filter(o => UpmadeQuadtree.intersects(o.rotatedBoundingBox, range));
        expect(ids(index.query(range))).toEqual(ids(expected));
      }

      if (step % 25 === 0) {
        expect(index.size).toBe(model.length);
        expect(ids(index.allObjects())).toEqual(ids(model));
        expect(ids(index.filter(o => o.zIndex % 2 === 0))).toEqual(ids(model.filter(o => o.zIndex % 2 === 0)));
        const counted = model.filter(o => o.countsZ).map(o => o.zIndex);
        expect(index.maxZIndex).toBe(Math.max(...counted));
        const probe = pick();
        if (probe) {
          expect(index.get(probe.id)).toBe(probe);
          expect(index.has(probe.id)).toBe(true);
        }
      }
    }

    expect(ids(index.allObjects())).toEqual(ids(model));
  };

  it.each([
    [1, 512],
    [2, 512],
    [3, 64],
    [4, 1000],
    [5, 7],
  ])('matches brute force (seed %i, cell size %i)', (seed, cellSize) => {
    run(seed, cellSize, 1500);
  });

  it('tracks maxZIndex like Math.max, including NaN zIndex values', () => {
    const index = new UpmadeQuadtree<RandomObject>(INFINITE_BOUNDS, 8, { countsForZIndex: o => o.countsZ });
    const box = { x: 0, y: 0, z: 0, width: 10, height: 10 };
    const a: RandomObject = { id: 'a', zIndex: 3, scanned: false, countsZ: true, rotatedBoundingBox: box };
    const b: RandomObject = { id: 'b', zIndex: 9, scanned: false, countsZ: true, rotatedBoundingBox: box };
    const ignored: RandomObject = { id: 'c', zIndex: 99, scanned: false, countsZ: false, rotatedBoundingBox: box };

    expect(index.maxZIndex).toBe(-Infinity);
    index.insert(a);
    index.insert(b);
    index.insert(ignored);
    expect(index.maxZIndex).toBe(9);

    b.zIndex = 2;
    index.update(b);
    expect(index.maxZIndex).toBe(3);

    a.zIndex = NaN;
    index.update(a);
    expect(index.maxZIndex).toBeNaN();

    index.removeById('a');
    expect(index.maxZIndex).toBe(2);
  });

  it('only finds an object moved in place after the index is told', () => {
    const index = new UpmadeQuadtree<RandomObject>(INFINITE_BOUNDS, 8);
    const object: RandomObject = { id: 'a', zIndex: 1, scanned: false, countsZ: true, rotatedBoundingBox: { x: 0, y: 0, z: 0, width: 10, height: 10 } };
    const farRange = { x: 100000, y: 100000, z: 0, width: 10, height: 10 };
    index.insert(object);

    object.rotatedBoundingBox = { x: 100000, y: 100000, z: 0, width: 10, height: 10 };
    expect(index.query(farRange)).toEqual([]);

    index.refresh(object);
    expect(index.query(farRange)).toEqual([object]);
  });

  it('changes membershipRevision only when an id is added or removed', () => {
    const index = new UpmadeQuadtree<RandomObject>(INFINITE_BOUNDS, 8);
    const box = { x: 0, y: 0, z: 0, width: 10, height: 10 };
    const a: RandomObject = { id: 'a', zIndex: 1, scanned: false, countsZ: true, rotatedBoundingBox: box };
    const b: RandomObject = { id: 'b', zIndex: 2, scanned: false, countsZ: true, rotatedBoundingBox: box };
    const changes = (action: () => void) => {
      const before = index.membershipRevision;
      action();
      return index.membershipRevision !== before;
    };

    expect(changes(() => index.insert(a))).toBe(true);
    expect(changes(() => index.insert(b))).toBe(true);
    expect(changes(() => index.insert({ ...a }))).toBe(false);
    expect(changes(() => index.update(a))).toBe(false);
    expect(changes(() => index.refresh(a))).toBe(false);
    expect(changes(() => index.reindex(b))).toBe(false);
    expect(changes(() => index.remove(() => false))).toBe(false);
    expect(changes(() => index.removeById('missing'))).toBe(false);
    expect(changes(() => index.removeById('a'))).toBe(true);
    expect(changes(() => index.remove(o => o.id === 'b'))).toBe(true);
    expect(changes(() => index.reset())).toBe(false);
    index.insert(a);
    expect(changes(() => index.reset())).toBe(true);
  });
});
