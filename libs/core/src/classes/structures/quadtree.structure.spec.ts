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

  describe('some', () => {
    it('should return false for an empty tree without calling the predicate', () => {
      const predicate = jest.fn(() => true);

      expect(tree.some(predicate)).toBe(false);
      expect(predicate).not.toHaveBeenCalled();
    });

    it('should return true when an object matches', () => {
      tree.insert(createObject('a', 10, 10, 5, 5));
      tree.insert(createObject('b', 60, 60, 5, 5));

      expect(tree.some(o => o.id === 'b')).toBe(true);
    });

    it('should return false when nothing matches, after checking every object', () => {
      tree.insert(createObject('a', 10, 10, 5, 5));
      tree.insert(createObject('b', 60, 60, 5, 5));
      tree.insert(createObject('c', 10, 60, 5, 5));
      const predicate = jest.fn(() => false);

      expect(tree.some(predicate)).toBe(false);
      expect(predicate).toHaveBeenCalledTimes(3);
    });

    it('should stop at the first match', () => {
      for (let i = 0; i < 10; i++) {
        tree.insert(createObject(`o${i}`, i * 5, i * 5, 2, 2));
      }
      const predicate = jest.fn(() => true);

      expect(tree.some(predicate)).toBe(true);
      expect(predicate).toHaveBeenCalledTimes(1);
    });

    it('should not call the predicate after the matching object', () => {
      const objects = Array.from({ length: 10 }, (_, i) => createObject(`o${i}`, i * 5, i * 5, 2, 2));
      objects.forEach(o => tree.insert(o));
      const seen: string[] = [];

      const result = tree.some(o => {
        seen.push(o.id);
        return o.id === 'o4';
      });

      expect(result).toBe(true);
      expect(seen[seen.length - 1]).toBe('o4');
      expect(new Set(seen).size).toBe(seen.length);
      expect(seen.length).toBeLessThanOrEqual(objects.length);
    });

    it('should find objects in child nodes after subdivision', () => {
      const smallTree = new UpmadeQuadtree<any>(WORLD_BOUNDS, 2);
      smallTree.insert(createObject('a', 10, 10, 5, 5));
      smallTree.insert(createObject('b', 60, 10, 5, 5));
      smallTree.insert(createObject('c', 10, 60, 5, 5));
      smallTree.insert(createObject('d', 60, 60, 5, 5));

      expect(smallTree.some(o => o.id === 'd')).toBe(true);
      expect(smallTree.some(o => o.id === 'e')).toBe(false);
    });

    it('should not see removed objects', () => {
      tree.insert(createObject('a', 10, 10, 5, 5));
      tree.insert(createObject('b', 60, 60, 5, 5));
      tree.remove(o => o.id === 'a');

      expect(tree.some(o => o.id === 'a')).toBe(false);
      expect(tree.some(o => o.id === 'b')).toBe(true);
    });

    it('should not see objects after reset', () => {
      tree.insert(createObject('a', 10, 10, 5, 5));
      tree.reset();

      expect(tree.some(() => true)).toBe(false);
    });

    it('should agree with filter on an unbounded tree', () => {
      const unbounded = new UpmadeQuadtree<any>({ x: -Infinity, y: -Infinity, z: 0, width: Infinity, height: Infinity });
      for (let i = 0; i < 50; i++) {
        unbounded.insert(createObject(`o${i}`, i * 1000 - 25000, -i * 700, 10, 10));
      }

      for (const id of ['o0', 'o25', 'o49', 'missing']) {
        expect(unbounded.some(o => o.id === id)).toBe(unbounded.filter(o => o.id === id).length > 0);
      }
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

  describe('remove (multiple matches)', () => {
    it('should remove every matching object, including several stored in the same node', () => {
      for (let i = 0; i < 5; i++) {
        tree.insert(createObject(`x${i}`, 10, 10, 1, 1));
      }
      tree.insert(createObject('keep', 60, 60, 1, 1));

      const removed = tree.remove(o => o.id.startsWith('x'));

      expect(removed).toBe(5);
      expect(tree.size).toBe(1);
      expect(tree.allObjects().map((o: any) => o.id)).toEqual(['keep']);
    });
  });

  describe('objects across quadrant boundaries', () => {
    it('should find an object that straddles a quadrant boundary from either side', () => {
      const smallTree = new UpmadeQuadtree<any>(WORLD_BOUNDS, 1);
      smallTree.insert(createObject('filler', 10, 10, 1, 1));
      smallTree.insert(createObject('filler2', 70, 70, 1, 1));
      smallTree.insert(createObject('straddler', 40, 10, 20, 5)); // spans the x = 50 split

      const ids = (range: UpmadeBoundingBox) => smallTree.query(range).map((o: any) => o.id);

      expect(ids({ x: 42, y: 10, z: 0, width: 3, height: 3 })).toEqual(['straddler']);
      expect(ids({ x: 55, y: 10, z: 0, width: 3, height: 3 })).toEqual(['straddler']);
    });

    it('should find an object that extends beyond the bounds where it does so', () => {
      const smallTree = new UpmadeQuadtree<any>(WORLD_BOUNDS, 1);
      smallTree.insert(createObject('a', 10, 10, 1, 1));
      smallTree.insert(createObject('overlap', 90, 90, 20, 20));

      expect(smallTree.query({ x: 105, y: 105, z: 0, width: 2, height: 2 }).map((o: any) => o.id)).toEqual(['overlap']);
    });
  });

  describe('update (repositioning)', () => {
    it('should reposition an object whose bounding box moved out of its node', () => {
      const smallTree = new UpmadeQuadtree<any>(WORLD_BOUNDS, 1);
      const moving = createObject('moving', 10, 10, 2, 2);
      smallTree.insert(moving);
      smallTree.insert(createObject('b', 60, 10, 2, 2));
      smallTree.insert(createObject('c', 10, 60, 2, 2));
      smallTree.insert(createObject('d', 12, 12, 2, 2));

      moving.rotatedBoundingBox = { x: 80, y: 80, z: 0, width: 2, height: 2 };
      expect(smallTree.update(moving)).toBe(true);

      expect(smallTree.query({ x: 75, y: 75, z: 0, width: 10, height: 10 }).map((o: any) => o.id)).toEqual(['moving']);
      expect(smallTree.query({ x: 5, y: 5, z: 0, width: 10, height: 10 }).map((o: any) => o.id)).toEqual(['d']);
      expect(smallTree.size).toBe(4);
    });

    it('should keep an object that moved outside the bounds', () => {
      const obj = createObject('a', 10, 10, 2, 2);
      tree.insert(obj);

      obj.rotatedBoundingBox = { x: 500, y: 500, z: 0, width: 2, height: 2 };
      expect(tree.update(obj)).toBe(true);

      expect(tree.size).toBe(1);
      expect(tree.query({ x: 499, y: 499, z: 0, width: 5, height: 5 }).map((o: any) => o.id)).toEqual(['a']);
    });
  });

  describe('result order', () => {
    it('should return objects in insertion order from allObjects, filter and query', () => {
      const smallTree = new UpmadeQuadtree<any>(WORLD_BOUNDS, 1);
      const ids = ['se', 'nw', 'ne', 'sw', 'center'];
      smallTree.insert(createObject('se', 80, 80, 5, 5));
      smallTree.insert(createObject('nw', 10, 10, 5, 5));
      smallTree.insert(createObject('ne', 80, 10, 5, 5));
      smallTree.insert(createObject('sw', 10, 80, 5, 5));
      smallTree.insert(createObject('center', 45, 45, 10, 10));

      expect(smallTree.allObjects().map((o: any) => o.id)).toEqual(ids);
      expect(smallTree.filter(() => true).map((o: any) => o.id)).toEqual(ids);
      expect(smallTree.query(WORLD_BOUNDS).map((o: any) => o.id)).toEqual(ids);
    });

    it('should move a reindexed object to the end and keep an updated object in place', () => {
      tree.insert(createObject('a', 10, 10, 5, 5));
      tree.insert(createObject('b', 20, 20, 5, 5));
      tree.insert(createObject('c', 30, 30, 5, 5));

      tree.reindex(createObject('a', 70, 70, 5, 5));
      tree.update(createObject('b', 80, 80, 5, 5));

      expect(tree.allObjects().map((o: any) => o.id)).toEqual(['b', 'c', 'a']);
      expect(tree.query(WORLD_BOUNDS).map((o: any) => o.id)).toEqual(['b', 'c', 'a']);
    });
  });

  describe('large results', () => {
    it('should return a query that matches most objects in insertion order', () => {
      const big = new UpmadeQuadtree<any>({ x: -Infinity, y: -Infinity, z: 0, width: Infinity, height: Infinity }, 8);
      const objects = Array.from({ length: 2000 }, (_, i) => createObject(`o${i}`, ((i * 7919) % 2000) * 10, ((i * 104729) % 2000) * 10, 8, 8));
      objects.forEach(o => big.insert(o));
      for (let i = 0; i < 2000; i += 7) {
        objects[i].rotatedBoundingBox = { ...objects[i].rotatedBoundingBox, x: objects[i].rotatedBoundingBox.x + 3000 };
        big.reindex(objects[i]);
      }
      for (let i = 3; i < 2000; i += 11) {
        objects[i].rotatedBoundingBox = { ...objects[i].rotatedBoundingBox, y: objects[i].rotatedBoundingBox.y - 2000 };
        big.update(objects[i]);
      }
      const ids = (list: any[]) => list.map(o => o.id);
      const overlaps = (a: UpmadeBoundingBox, b: UpmadeBoundingBox) =>
        !(a.x >= b.x + b.width || a.x + a.width <= b.x || a.y >= b.y + b.height || a.y + a.height <= b.y);

      const everything = { x: -Infinity, y: -Infinity, z: 0, width: Infinity, height: Infinity };
      const most = { x: -5000, y: -5000, z: 0, width: 25000, height: 18000 };

      expect(ids(big.query(everything))).toEqual(ids(big.allObjects()));
      expect(ids(big.query(most))).toEqual(ids(big.allObjects().filter((o: any) => overlaps(o.rotatedBoundingBox, most))));
    });
  });

  describe('unbounded (infinite bounds, as used by the object map)', () => {
    const UNBOUNDED: UpmadeBoundingBox = { x: -Infinity, y: -Infinity, z: 0, width: Infinity, height: Infinity };
    let unbounded: UpmadeQuadtree<any>;

    beforeEach(() => {
      unbounded = new UpmadeQuadtree<any>(UNBOUNDED, 8);
    });

    it('should accept objects anywhere and find them', () => {
      const objects = [
        createObject('origin', 0, 0, 10, 10),
        createObject('negative', -123456.5, -98765.25, 40, 40),
        createObject('far', 3e7, -2e7, 100, 100),
        createObject('huge', -1e6, -1e6, 2e6, 2e6),
        createObject('point', 512, 512, 0, 0),
      ];
      objects.forEach(o => expect(unbounded.insert(o)).toBe(true));

      expect(unbounded.size).toBe(5);
      expect(unbounded.query({ x: -123460, y: -98770, z: 0, width: 10, height: 10 }).map((o: any) => o.id)).toEqual(['negative', 'huge']);
      expect(unbounded.query({ x: 3e7 + 50, y: -2e7 + 50, z: 0, width: 1, height: 1 }).map((o: any) => o.id)).toEqual(['far']);
      expect(unbounded.query({ x: 500, y: 500, z: 0, width: 20, height: 20 }).map((o: any) => o.id)).toEqual(['huge', 'point']);
    });

    it('should only examine objects near the queried range', () => {
      let reads = 0;
      const countingObject = (id: string, x: number, y: number) => {
        const box = { x, y, z: 0, width: 50, height: 50 };
        return {
          id,
          get rotatedBoundingBox() {
            reads++;
            return box;
          },
        };
      };
      for (let i = 0; i < 20000; i++) {
        unbounded.insert(countingObject(`o${i}`, (i % 200) * 500, Math.floor(i / 200) * 500));
      }

      reads = 0;
      const results = unbounded.query({ x: 10010, y: 10010, z: 0, width: 600, height: 600 });

      expect(results.map((o: any) => o.id).sort()).toEqual(['o4020', 'o4021', 'o4220', 'o4221']);
      expect(reads).toBeLessThan(200);
    });

    it('should hold many objects without deep recursion', () => {
      for (let i = 0; i < 100000; i++) {
        unbounded.insert(createObject(`o${i}`, (i * 7919) % 100000, (i * 104729) % 100000, 20, 20));
      }

      expect(unbounded.size).toBe(100000);
      expect(unbounded.query({ x: -1, y: -1, z: 0, width: 200002, height: 200002 })).toHaveLength(100000);
    });

    it('should handle many objects at the same spot', () => {
      for (let i = 0; i < 5000; i++) {
        unbounded.insert(createObject(`p${i}`, 100, 100, 0, 0));
      }

      expect(unbounded.query({ x: 99, y: 99, z: 0, width: 2, height: 2 })).toHaveLength(5000);
      expect(unbounded.remove(o => o.id.startsWith('p'))).toBe(5000);
      expect(unbounded.size).toBe(0);
    });

    it('should keep objects whose bounding box is not finite or too far out', () => {
      unbounded.insert(createObject('normal', 0, 0, 10, 10));
      unbounded.insert(createObject('nan', NaN, NaN, 10, 10));
      unbounded.insert(createObject('remote', 1e20, 1e20, 10, 10));

      expect(unbounded.size).toBe(3);
      expect(unbounded.allObjects().map((o: any) => o.id)).toEqual(['normal', 'nan', 'remote']);
      expect(unbounded.query({ x: 1e20 - 1e5, y: 1e20 - 1e5, z: 0, width: 2e5, height: 2e5 }).map((o: any) => o.id)).toEqual(['nan', 'remote']);

      const remote = unbounded.allObjects()[2];
      remote.rotatedBoundingBox = { x: 50, y: 50, z: 0, width: 10, height: 10 };
      expect(unbounded.update(remote)).toBe(true);
      expect(unbounded.query({ x: 55, y: 55, z: 0, width: 1, height: 1 }).map((o: any) => o.id)).toEqual(['nan', 'remote']);

      expect(unbounded.remove(o => o.id === 'nan')).toBe(1);
      expect(unbounded.size).toBe(2);
    });

    it('should keep queries fast whatever object comes first', () => {
      const strays = [
        createObject('far', 2e15, 0, 10, 10),
        createObject('wide', 0, 0, 1e10, 1e10),
        createObject('limit', 1, 1, 2 ** 50, 10),
      ];
      for (const stray of strays) {
        let reads = 0;
        const tree = new UpmadeQuadtree<any>(UNBOUNDED, 8);
        tree.insert(stray);
        for (let i = 0; i < 20000; i++) {
          const box = { x: (i % 200) * 500, y: Math.floor(i / 200) * 500, z: 0, width: 50, height: 50 };
          tree.insert({
            id: `o${i}`,
            get rotatedBoundingBox() {
              reads++;
              return box;
            },
          });
        }
        tree.remove(o => o.id === stray.id);

        reads = 0;
        const results = tree.query({ x: 10010, y: 10010, z: 0, width: 600, height: 600 });

        expect(results.map((o: any) => o.id).sort()).toEqual(['o4020', 'o4021', 'o4220', 'o4221']);
        expect(reads).toBeLessThan(200);
      }
    });

    it('should not accumulate nodes while objects are dragged around', () => {
      const countNodes = (node: any): number => 1 + (node.children ?? []).reduce((sum: number, child: any) => sum + countNodes(child), 0);
      for (let i = 0; i < 300; i++) {
        unbounded.insert(createObject(`o${i}`, (i % 20) * 300, Math.floor(i / 20) * 300, 40, 40));
      }
      // A selection of 12 objects close together, more than a node holds
      const dragged = Array.from({ length: 12 }, (_, i) => createObject(`d${i}`, (i % 4) * 12, Math.floor(i / 4) * 12, 10, 10));
      dragged.forEach(o => unbounded.insert(o));
      const initialNodes = countNodes((unbounded as any).root);

      for (let drag = 0; drag < 200; drag++) {
        const dx = (((drag * 7919) % 5000) - 2500) / 30;
        const dy = (((drag * 104729) % 5000) - 2500) / 30;
        for (let frame = 0; frame < 30; frame++) {
          for (const o of dragged) {
            o.rotatedBoundingBox = { ...o.rotatedBoundingBox, x: o.rotatedBoundingBox.x + dx, y: o.rotatedBoundingBox.y + dy };
            unbounded.update(o);
          }
        }
      }

      expect(countNodes((unbounded as any).root)).toBeLessThan(initialNodes * 2);
      expect(unbounded.size).toBe(312);
    });

    it('should start over after reset', () => {
      unbounded.insert(createObject('a', 1e6, 1e6, 10, 10));
      unbounded.reset();
      unbounded.insert(createObject('b', -5, -5, 10, 10));

      expect(unbounded.size).toBe(1);
      expect(unbounded.query({ x: 0, y: 0, z: 0, width: 1, height: 1 }).map((o: any) => o.id)).toEqual(['b']);
    });
  });

  describe('randomized comparison with a linear scan', () => {
    // Small deterministic PRNG so failures are reproducible.
    const prng = (seed: number) => () => {
      seed |= 0;
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const overlaps = (a: UpmadeBoundingBox, b: UpmadeBoundingBox) =>
      !(a.x >= b.x + b.width || a.x + a.width <= b.x || a.y >= b.y + b.height || a.y + a.height <= b.y);

    const scenarios = [
      { name: 'finite bounds, capacity 1', bounds: { x: 0, y: 0, z: 0, width: 1000, height: 1000 }, capacity: 1, spread: 1200, seed: 1 },
      { name: 'finite bounds, capacity 4', bounds: { x: -300, y: 200, z: 0, width: 777.7, height: 333.3 }, capacity: 4, spread: 1500, seed: 2 },
      { name: 'infinite bounds, capacity 8', bounds: { x: -Infinity, y: -Infinity, z: 0, width: Infinity, height: Infinity }, capacity: 8, spread: 200000, seed: 3 },
      { name: 'infinite bounds, capacity 2', bounds: { x: -Infinity, y: -Infinity, z: 0, width: Infinity, height: Infinity }, capacity: 2, spread: 5000, seed: 4 },
    ];

    scenarios.forEach(({ name, bounds, capacity, spread, seed }) => {
      it(`should match a linear scan (${name})`, () => {
        const random = prng(seed);
        const isBounded = Number.isFinite(bounds.width);
        const centerX = isBounded ? bounds.x + bounds.width / 2 : 0;
        const centerY = isBounded ? bounds.y + bounds.height / 2 : 0;
        const randomBox = (): UpmadeBoundingBox => {
          const roll = random();
          if (roll < 0.01) {
            return { x: NaN, y: 0, z: 0, width: 10, height: 10 };
          }
          if (roll < 0.015) {
            return { x: centerX + (random() - 0.5) * spread, y: centerY, z: 0, width: -random() * spread * 0.1, height: 10 };
          }
          if (roll < 0.03 && !isBounded) {
            return { x: (random() - 0.5) * 1e9, y: (random() - 0.5) * 1e9, z: 0, width: 10, height: 10 };
          }
          const size = roll < 0.13 ? 0 : roll < 0.9 ? random() * spread * 0.02 : random() * spread * 0.6;
          return {
            x: centerX + (random() - 0.5) * spread,
            y: centerY + (random() - 0.5) * spread,
            z: 0,
            width: size * random() * 2,
            height: size * random() * 2,
          };
        };

        const tree = new UpmadeQuadtree<any>(bounds, capacity);
        let model: MockObject[] = [];
        let nextId = 0;
        const modelInsert = (object: MockObject): boolean => {
          if (isBounded && !overlaps(object.rotatedBoundingBox, bounds)) {
            return false;
          }
          model.push(object);
          return true;
        };
        const pick = () => model[Math.floor(random() * model.length)];
        const ids = (objects: MockObject[]) => objects.map(o => o.id);

        for (let step = 0; step < 3000; step++) {
          const roll = random();
          if (roll < 0.45 || model.length === 0) {
            const object = createObject(`o${nextId++}`, 0, 0, 0, 0);
            object.rotatedBoundingBox = randomBox();
            expect(tree.insert(object)).toBe(modelInsert(object));
          } else if (roll < 0.6) {
            // Moved in place, then updated
            const object = pick();
            object.rotatedBoundingBox = randomBox();
            expect(tree.update(object)).toBe(true);
          } else if (roll < 0.7) {
            // Replaced by a new instance with the same id
            const object = pick();
            const replacement = createObject(object.id, 0, 0, 0, 0);
            replacement.rotatedBoundingBox = randomBox();
            expect(tree.update(replacement)).toBe(true);
            model[model.indexOf(object)] = replacement;
          } else if (roll < 0.82) {
            const object = pick();
            object.rotatedBoundingBox = randomBox();
            model = model.filter(o => o !== object);
            expect(tree.reindex(object)).toBe(modelInsert(object));
          } else if (roll < 0.97) {
            const object = pick();
            model = model.filter(o => o !== object);
            expect(tree.remove(o => o.id === object.id)).toBe(1);
          } else if (roll < 0.995) {
            const digit = String(Math.floor(random() * 10));
            const before = model.length;
            model = model.filter(o => !o.id.endsWith(digit));
            expect(tree.remove(o => o.id.endsWith(digit))).toBe(before - model.length);
          } else {
            tree.reset();
            model = [];
          }

          expect(tree.size).toBe(model.length);
          if (step % 10 === 0) {
            for (let q = 0; q < 5; q++) {
              let range = randomBox();
              if (q === 0) {
                range.width = 0;
              } else if (q === 1) {
                range = { x: centerX - spread * 2, y: centerY - spread * 2, z: 0, width: spread * 4, height: spread * 4 };
              } else if (q === 2) {
                range = { x: -Infinity, y: -Infinity, z: 0, width: Infinity, height: Infinity };
              }
              const expected = model.filter(o => overlaps(o.rotatedBoundingBox, range));
              expect(ids(tree.query(range))).toEqual(ids(expected));
            }
          }
          if (step % 100 === 0) {
            expect(ids(tree.allObjects())).toEqual(ids(model));
          }
        }
      });
    });
  });
});
