import { UpmadeBoundingBox } from '../../interfaces/bounding-box.interface';
import { UpmadeBaseObject } from '../objects/base-object.class';

/**
 * Deepest level a node is subdivided to, counted from the first root node (depth 0).
 * Stops the tree from subdividing without end when many objects share the same spot.
 */
const MAX_DEPTH = 16;

/**
 * Side length of the first root node of an unbounded tree, whatever the size of the first object. A power of two:
 * the root is aligned to a multiple of it, so that growing and subdividing the tree is exact in floating point.
 */
const UNBOUNDED_ROOT_SIZE = 1024;

/**
 * How far from the origin an object of an unbounded tree may extend and still be stored in a node.
 * Objects further out are kept in a list of their own that every query checks, and never move the root.
 */
const UNBOUNDED_LIMIT = 2 ** 50;

/** An object stored in the tree, with its place in the order results are returned in. */
interface QuadtreeEntry<T> {
  object: T;
  /** Increases with every insertion. */
  order: number;
  /** The last query that matched the entry, while that query orders its results. */
  mark: number;
}

/** A rectangular region of the tree. */
interface QuadtreeNode<T> {
  bounds: UpmadeBoundingBox;
  /** Levels below the first root node; negative for roots added above it when an unbounded tree grows. */
  depth: number;
  /**
   * The entries stored at this node: in a leaf, all of them; in an inner node, those whose bounding box fits
   * in no single child. Below the root, every entry's bounding box lies inside the node's bounds.
   */
  entries: QuadtreeEntry<T>[];
  /** Northwest, northeast, southwest and southeast quadrants, or null for a leaf. */
  children: QuadtreeNode<T>[] | null;
  /** Number of entries stored at this node and below it. */
  size: number;
}

/**
 * A quadtree data structure for efficient spatial indexing of objects.
 * Quadtrees recursively subdivide 2D space into four quadrants to enable
 * fast spatial queries like finding all objects within a given region.
 *
 * An object is stored in the smallest node whose bounds contain its whole bounding box, so a
 * query only visits the nodes that overlap the queried range.
 *
 * With finite bounds, the tree accepts objects that overlap them. With bounds that are not finite
 * (for example `x: -Infinity, width: Infinity`), the tree covers the whole plane: it accepts every
 * object and grows its root as objects are added further out.
 *
 * `allObjects`, `filter` and `query` return objects in insertion order; `reindex` moves an object to the end.
 *
 * @template T - The type of objects stored in the quadtree, must extend UpmadeBaseObject
 */
export class UpmadeQuadtree<T extends UpmadeBaseObject<any>> {
  private readonly bounds: UpmadeBoundingBox;
  private readonly capacity: number;
  /** Whether `bounds` are finite. If not, the root is created on the first insert and grows as needed. */
  private readonly isBounded: boolean;
  private root: QuadtreeNode<T> | null = null;
  /** Every stored entry, in insertion order. */
  private readonly stored = new Set<QuadtreeEntry<T>>();
  /**
   * Entries of an unbounded tree that no node can hold: their bounding box is not finite, has a negative size,
   * or extends beyond `UNBOUNDED_LIMIT`. Every query checks them.
   */
  private unplaced: QuadtreeEntry<T>[] = [];
  private nextOrder = 0;
  private queryMark = 0;

  /**
   * Total number of objects in the quadtree (O(1) access).
   * @returns The count of all objects stored in this quadtree
   */
  get size(): number {
    return this.stored.size;
  }

  /**
   * Creates a new quadtree with the specified bounds and capacity.
   *
   * @param bounds - The bounding box defining the spatial region covered by this quadtree;
   *                 bounds that are not finite make the tree cover the whole plane
   * @param capacity - Maximum number of objects a node can hold before subdividing (default: 16)
   */
  constructor(bounds: UpmadeBoundingBox, capacity: number = 16) {
    this.bounds = { ...bounds };
    this.capacity = capacity;
    this.isBounded = isFiniteBox(bounds);
    this.reset();
  }

  /**
   * Resets the quadtree to its initial empty state.
   * Clears all stored objects and removes all child nodes.
   */
  reset(): void {
    this.root = this.isBounded ? createNode<T>(this.bounds, 0) : null;
    this.stored.clear();
    this.unplaced = [];
  }

  /**
   * Inserts an object into the quadtree, in the smallest node that contains its bounding box.
   * A node that holds more objects than its capacity is subdivided.
   *
   * @param object - The object to insert, must have a rotatedBoundingBox property
   * @returns `true` if the object was inserted, `false` if the tree has finite bounds that the object does not intersect
   */
  insert(object: T): boolean {
    const box = object.rotatedBoundingBox;
    if (this.isBounded && !intersects(box, this.bounds)) {
      return false;
    }

    const entry: QuadtreeEntry<T> = { object, order: this.nextOrder++, mark: 0 };
    this.stored.add(entry);
    this.place(entry, box);
    return true;
  }

  /**
   * Updates an existing object in the quadtree by matching its ID.
   * Replaces the stored reference with the given one and keeps the object's place in the result order.
   * If the object's bounding box no longer fits the node it is stored in, the object is stored again
   * where it belongs now, so queries keep finding it. It is kept even if it moved outside finite bounds.
   *
   * @param object - The updated object with the same ID as the one to replace
   * @returns `true` if the object was found and updated, `false` otherwise
   */
  update(object: T): boolean {
    if (this.root !== null) {
      const box = object.rotatedBoundingBox;
      const path: QuadtreeNode<T>[] = [];
      const index = this.find(object.id, box, path);
      if (index !== -1) {
        const holder = path[path.length - 1];
        const entry = holder.entries[index];
        entry.object = object;

        if (!this.fits(path, box)) {
          this.detach(path, index);
          this.place(entry, box);
        }
        return true;
      }
    }

    const unplacedIndex = indexOfId(this.unplaced, object.id);
    if (unplacedIndex === -1) {
      return false;
    }
    const entry = this.unplaced[unplacedIndex];
    entry.object = object;
    const box = object.rotatedBoundingBox;
    if (isPlaceable(box) && this.growToContain(box)) {
      this.unplaced.splice(unplacedIndex, 1);
      this.insertInto(this.root!, entry, box);
    }
    return true;
  }

  /**
   * Reindexes an existing object by removing it from its current node and
   * reinserting it based on its latest bounding box.
   *
   * @param object - The updated object to reindex
   * @returns `true` if the object was found and reinserted, `false` otherwise
   */
  reindex(object: T): boolean {
    const removed = this.remove(o => o.id === object.id);
    if (removed === 0) {
      return false;
    }

    return this.insert(object);
  }

  /**
   * Removes all objects from the quadtree that match the given predicate.
   * Checks every object, wherever it is stored.
   *
   * @param predicate - A function that returns `true` for objects that should be removed
   * @returns The total number of objects removed from the quadtree
   */
  remove(predicate: (object: T) => boolean): number {
    const matches: QuadtreeEntry<T>[] = [];
    for (const entry of this.stored) {
      if (predicate(entry.object)) {
        matches.push(entry);
      }
    }
    for (const entry of matches) {
      this.removeEntry(entry);
    }
    return matches.length;
  }

  /**
   * Finds all objects whose bounding boxes intersect with the given range.
   * This is the primary spatial query method for efficient object retrieval.
   * Like the skipping of nodes, the result relies on each object's place in the tree being current:
   * call `update` or `reindex` after an object's bounding box changes.
   *
   * @param range - The bounding box to query against
   * @returns An array of all objects that intersect with the given range, in insertion order
   */
  query(range: UpmadeBoundingBox): T[] {
    const found: QuadtreeEntry<T>[] = [];
    for (const entry of this.unplaced) {
      if (intersects(entry.object.rotatedBoundingBox, range)) {
        found.push(entry);
      }
    }
    if (this.root !== null) {
      // The root is searched whatever the range: with finite bounds it also holds objects that extend beyond them.
      this.queryInto(this.root, range, found);
    }

    const count = found.length;
    const results: T[] = new Array(count);
    if (count > 64 && count * Math.log2(count) > this.stored.size) {
      // Picking many matches out of the entries, which are in insertion order, is cheaper than sorting them.
      const mark = ++this.queryMark;
      for (const entry of found) {
        entry.mark = mark;
      }
      let i = 0;
      for (const entry of this.stored) {
        if (entry.mark === mark) {
          results[i++] = entry.object;
        }
      }
      return results;
    }

    found.sort(byOrder);
    for (let i = 0; i < count; i++) {
      results[i] = found[i].object;
    }
    return results;
  }

  /**
   * Filters all objects in the quadtree using a custom predicate function.
   * Unlike `query`, this method checks all objects regardless of spatial location.
   *
   * @param predicate - A function that returns `true` for objects to include in results
   * @returns An array of all objects that satisfy the predicate, in insertion order
   */
  filter(predicate: (object: T) => boolean): T[] {
    const results: T[] = [];
    for (const entry of this.stored) {
      if (predicate(entry.object)) {
        results.push(entry.object);
      }
    }
    return results;
  }

  /**
   * Checks whether any object in the quadtree satisfies a predicate. Stops at the first match.
   *
   * @param predicate - A function that returns `true` for a matching object
   * @returns `true` if at least one object matches, `false` otherwise
   */
  some(predicate: (object: T) => boolean): boolean {
    for (const entry of this.stored) {
      if (predicate(entry.object)) {
        return true;
      }
    }
    return false;
  }

  /**
   * Retrieves all objects stored in the quadtree.
   *
   * @returns An array containing all objects in the quadtree, in insertion order
   */
  allObjects(): T[] {
    const results: T[] = new Array(this.stored.size);
    let i = 0;
    for (const entry of this.stored) {
      results[i++] = entry.object;
    }
    return results;
  }

  /**
   * Stores an entry in the node its bounding box belongs to, or with the unplaced entries.
   * Does not add it to `stored`.
   *
   * @param entry - The entry to store
   * @param box - The entry's current bounding box
   */
  private place(entry: QuadtreeEntry<T>, box: UpmadeBoundingBox): void {
    if (this.isBounded) {
      // What fits in no child stays in the root, including bounding boxes that extend beyond the bounds.
      this.insertInto(this.root!, entry, box);
    } else if (isPlaceable(box) && this.growToContain(box)) {
      this.insertInto(this.root!, entry, box);
    } else {
      this.unplaced.push(entry);
    }
  }

  /**
   * Walks down from `start` to the smallest node that contains the bounding box and stores the entry there,
   * subdividing that node if it is a leaf that holds more entries than the capacity.
   *
   * @param start - The node to start from; it must contain the bounding box unless it is the root
   * @param entry - The entry to store
   * @param box - The entry's current bounding box
   */
  private insertInto(start: QuadtreeNode<T>, entry: QuadtreeEntry<T>, box: UpmadeBoundingBox): void {
    let node = start;
    for (;;) {
      node.size++;
      if (node.children === null) {
        node.entries.push(entry);
        if (node.entries.length > this.capacity && node.depth < MAX_DEPTH) {
          this.subdivide(node);
        }
        return;
      }

      const child = childContaining(node, box);
      if (child === null) {
        node.entries.push(entry);
        return;
      }
      node = child;
    }
  }

  /**
   * Subdivides a leaf into four child quadrants and moves every entry that fits in a child down into it.
   * Creates children for: Northwest (NW), Northeast (NE), Southwest (SW), Southeast (SE).
   *
   * @param node - The leaf to subdivide
   */
  private subdivide(node: QuadtreeNode<T>): void {
    node.children = createQuadrants(node);
    const entries = node.entries;
    node.entries = [];
    for (const entry of entries) {
      const box = entry.object.rotatedBoundingBox;
      const child = childContaining(node, box);
      if (child === null) {
        node.entries.push(entry);
      } else {
        // Already counted in `node.size`; `insertInto` counts it in the child and below.
        this.insertInto(child, entry, box);
      }
    }
  }

  /**
   * Turns an inner node back into a leaf that holds every entry of its subtree.
   *
   * @param node - The inner node to collapse
   */
  private collapse(node: QuadtreeNode<T>): void {
    const pending = node.children!;
    node.children = null;
    while (pending.length > 0) {
      const descendant = pending.pop()!;
      for (const entry of descendant.entries) {
        node.entries.push(entry);
      }
      if (descendant.children !== null) {
        for (const child of descendant.children) {
          pending.push(child);
        }
      }
    }
  }

  /**
   * Makes the root of an unbounded tree large enough to contain the bounding box: creates it if there is none,
   * and doubles it toward the box (the old root becomes one of the new root's quadrants) until it contains it.
   *
   * @param box - A bounding box with finite values and no negative size
   * @returns `true` if the root contains the box, `false` if the box extends beyond `UNBOUNDED_LIMIT`
   *          (or, in theory, its coordinates are too large to compute exactly)
   */
  private growToContain(box: UpmadeBoundingBox): boolean {
    if (!isPlaceable(box) || !isWithinLimit(box)) {
      return false;
    }
    if (this.root === null) {
      const x = Math.floor(box.x / UNBOUNDED_ROOT_SIZE) * UNBOUNDED_ROOT_SIZE;
      const y = Math.floor(box.y / UNBOUNDED_ROOT_SIZE) * UNBOUNDED_ROOT_SIZE;
      this.root = createNode<T>({ x, y, z: this.bounds.z, width: UNBOUNDED_ROOT_SIZE, height: UNBOUNDED_ROOT_SIZE }, 0);
    }

    // Terminates: the box lies within the limit, and the root doubles toward it.
    while (!contains(this.root.bounds, box)) {
      const { x, y, z, width: size } = this.root.bounds;
      const growsLeft = box.x < x;
      const growsUp = box.y < y;
      const bounds = { x: growsLeft ? x - size : x, y: growsUp ? y - size : y, z, width: size * 2, height: size * 2 };
      if (!contains(bounds, this.root.bounds)) {
        // Only possible if the coordinates are too large to compute exactly.
        return false;
      }

      const root = createNode<T>(bounds, this.root.depth - 1);
      root.children = createQuadrants(root);
      root.children[(growsUp ? 2 : 0) + (growsLeft ? 1 : 0)] = this.root;
      root.size = this.root.size;
      this.root = root;
    }
    return true;
  }

  /**
   * Whether a bounding box still belongs in the last node of `path`: inside every node of the path,
   * except the root of a bounded tree, which holds whatever fits in no child.
   *
   * @param path - The nodes from the root down to the node that stores the entry
   * @param box - The entry's current bounding box
   */
  private fits(path: QuadtreeNode<T>[], box: UpmadeBoundingBox): boolean {
    for (const node of path) {
      if (node === this.root && this.isBounded) {
        continue;
      }
      if (!contains(node.bounds, box)) {
        return false;
      }
    }
    return true;
  }

  /**
   * Finds an entry in the subtree of `node`.
   *
   * @param node - The node to search from
   * @param target - The entry, or the ID of the object whose entry to find
   * @param near - If given, only children that touch this bounding box are searched
   * @param path - Receives the nodes from `node` down to the node that stores the entry
   * @returns The entry's index in the last node of `path`, or -1 if there is none
   */
  private locate(
    node: QuadtreeNode<T>,
    target: string | QuadtreeEntry<T>,
    near: UpmadeBoundingBox | null,
    path: QuadtreeNode<T>[],
  ): number {
    path.push(node);
    const index = typeof target === 'string' ? indexOfId(node.entries, target) : node.entries.indexOf(target);
    if (index !== -1) {
      return index;
    }
    if (node.children !== null) {
      for (const child of node.children) {
        if (child.size > 0 && (near === null || touches(child.bounds, near))) {
          const found = this.locate(child, target, near, path);
          if (found !== -1) {
            return found;
          }
        }
      }
    }
    path.pop();
    return -1;
  }

  /**
   * Finds an entry in the tree. Searches the nodes that touch the object's current bounding box first:
   * after a small move (e.g. a drag step), the object is still stored in one of them.
   *
   * @param target - The entry, or the ID of the object whose entry to find
   * @param box - The object's current bounding box
   * @param path - Receives the nodes from the root down to the node that stores the entry
   * @returns The entry's index in the last node of `path`, or -1 if the tree does not hold it
   */
  private find(target: string | QuadtreeEntry<T>, box: UpmadeBoundingBox, path: QuadtreeNode<T>[]): number {
    if (this.root === null) {
      return -1;
    }
    if (isFiniteBox(box)) {
      const index = this.locate(this.root, target, box, path);
      if (index !== -1) {
        return index;
      }
      path.length = 0;
    }
    return this.locate(this.root, target, null, path);
  }

  /**
   * Removes a stored entry.
   *
   * @param entry - The entry to remove
   */
  private removeEntry(entry: QuadtreeEntry<T>): void {
    this.stored.delete(entry);
    const unplacedIndex = this.unplaced.indexOf(entry);
    if (unplacedIndex !== -1) {
      this.unplaced.splice(unplacedIndex, 1);
      return;
    }

    const path: QuadtreeNode<T>[] = [];
    const index = this.find(entry, entry.object.rotatedBoundingBox, path);
    if (index !== -1) {
      this.detach(path, index);
    }
  }

  /**
   * Takes an entry out of the node that stores it. Collapses the highest node on its path that then
   * holds no more than half the capacity.
   *
   * @param path - The nodes from the root down to the node that stores the entry
   * @param index - The entry's index in the last node of `path`
   */
  private detach(path: QuadtreeNode<T>[], index: number): void {
    const holder = path[path.length - 1];
    holder.entries[index] = holder.entries[holder.entries.length - 1];
    holder.entries.pop();
    for (const node of path) {
      node.size--;
    }
    for (const node of path) {
      if (node.children !== null && node.size <= this.capacity / 2) {
        this.collapse(node);
        return;
      }
    }
  }

  /**
   * Collects the entries in the subtree of `node` that intersect the range,
   * skipping children that do not overlap it.
   *
   * @param node - The node to search
   * @param range - The bounding box to query against
   * @param found - The array to collect matching entries into
   */
  private queryInto(node: QuadtreeNode<T>, range: UpmadeBoundingBox, found: QuadtreeEntry<T>[]): void {
    if (node !== this.root && coversInterior(range, node.bounds)) {
      // Below the root, every entry lies inside its node's bounds, so every one of them intersects the range.
      collectSubtree(node, found);
      return;
    }

    for (const entry of node.entries) {
      if (intersects(entry.object.rotatedBoundingBox, range)) {
        found.push(entry);
      }
    }
    if (node.children !== null) {
      for (const child of node.children) {
        if (child.size > 0 && intersects(child.bounds, range)) {
          this.queryInto(child, range, found);
        }
      }
    }
  }
}

/**
 * Creates an empty leaf.
 *
 * @param bounds - The node's bounds
 * @param depth - The node's depth
 */
function createNode<T>(bounds: UpmadeBoundingBox, depth: number): QuadtreeNode<T> {
  return { bounds, depth, entries: [], children: null, size: 0 };
}

/**
 * Creates the four empty quadrants of a node: Northwest (NW), Northeast (NE), Southwest (SW), Southeast (SE).
 *
 * @param node - The node to divide
 */
function createQuadrants<T>(node: QuadtreeNode<T>): QuadtreeNode<T>[] {
  const { x, y, z, width, height } = node.bounds;
  const halfWidth = width / 2;
  const halfHeight = height / 2;
  const depth = node.depth + 1;

  return [
    createNode({ x, y, z, width: halfWidth, height: halfHeight }, depth), // Northwest
    createNode({ x: x + halfWidth, y, z, width: halfWidth, height: halfHeight }, depth), // Northeast
    createNode({ x, y: y + halfHeight, z, width: halfWidth, height: halfHeight }, depth), // Southwest
    createNode({ x: x + halfWidth, y: y + halfHeight, z, width: halfWidth, height: halfHeight }, depth), // Southeast
  ];
}

/**
 * Returns the child of an inner node that contains the bounding box, or null if none does.
 *
 * @param node - An inner node
 * @param box - The bounding box to place
 */
function childContaining<T>(node: QuadtreeNode<T>, box: UpmadeBoundingBox): QuadtreeNode<T> | null {
  for (const child of node.children!) {
    if (contains(child.bounds, box)) {
      return child;
    }
  }
  return null;
}

/**
 * Checks whether two bounding boxes intersect (overlap) each other.
 * Uses axis-aligned bounding box (AABB) collision detection.
 *
 * @param a - The first bounding box
 * @param b - The second bounding box
 * @returns `true` if the bounding boxes overlap, `false` otherwise
 */
function intersects(a: UpmadeBoundingBox, b: UpmadeBoundingBox): boolean {
  return !(
    a.x >= b.x + b.width || // a is completely to the right of b
    a.x + a.width <= b.x || // a is completely to the left of b
    a.y >= b.y + b.height || // a is completely below b
    a.y + a.height <= b.y // a is completely above b
  );
}

/**
 * Checks whether `outer` contains `inner`, edges included. A box with a negative size is contained in nothing.
 * If it is contained, every range that intersects `inner` also intersects `outer`, so a query may skip a node
 * whose bounds do not intersect the range; and every range that covers the interior of `outer` intersects
 * `inner`, so a query may take every entry of such a node without checking it.
 *
 * @param outer - The containing bounding box
 * @param inner - The contained bounding box
 */
function contains(outer: UpmadeBoundingBox, inner: UpmadeBoundingBox): boolean {
  return (
    inner.width >= 0 &&
    inner.height >= 0 &&
    inner.x >= outer.x &&
    inner.x + inner.width <= outer.x + outer.width &&
    inner.y >= outer.y &&
    inner.y + inner.height <= outer.y + outer.height
  );
}

/**
 * Checks whether a range reaches beyond every edge of a box. Edges that are NaN (e.g. `-Infinity + Infinity`)
 * count as unbounded, as they do in `intersects`.
 *
 * @param range - The queried range
 * @param box - A node's bounds
 */
function coversInterior(range: UpmadeBoundingBox, box: UpmadeBoundingBox): boolean {
  return (
    !(range.x >= box.x) &&
    !(range.x + range.width <= box.x + box.width) &&
    !(range.y >= box.y) &&
    !(range.y + range.height <= box.y + box.height)
  );
}

/**
 * Adds every entry stored at a node and below it.
 *
 * @param node - The node to collect from
 * @param found - The array to collect the entries into
 */
function collectSubtree<T>(node: QuadtreeNode<T>, found: QuadtreeEntry<T>[]): void {
  for (const entry of node.entries) {
    found.push(entry);
  }
  if (node.children !== null) {
    for (const child of node.children) {
      if (child.size > 0) {
        collectSubtree(child, found);
      }
    }
  }
}

/**
 * Checks whether two bounding boxes overlap or touch, edges included.
 *
 * @param a - The first bounding box
 * @param b - The second bounding box
 */
function touches(a: UpmadeBoundingBox, b: UpmadeBoundingBox): boolean {
  return a.x <= b.x + b.width && b.x <= a.x + a.width && a.y <= b.y + b.height && b.y <= a.y + a.height;
}

/**
 * Returns the index of the entry of the object with the given ID, or -1 if there is none.
 *
 * @param entries - The entries to search
 * @param id - The object ID to look for
 */
function indexOfId<T extends { id: string }>(entries: QuadtreeEntry<T>[], id: string): number {
  for (let i = 0; i < entries.length; i++) {
    if (entries[i].object.id === id) {
      return i;
    }
  }
  return -1;
}

/**
 * Whether a bounding box lies within `UNBOUNDED_LIMIT` of the origin.
 *
 * @param box - A bounding box with finite values
 */
function isWithinLimit(box: UpmadeBoundingBox): boolean {
  const right = box.x + box.width;
  const bottom = box.y + box.height;
  return (
    Math.min(box.x, right) >= -UNBOUNDED_LIMIT &&
    Math.max(box.x, right) <= UNBOUNDED_LIMIT &&
    Math.min(box.y, bottom) >= -UNBOUNDED_LIMIT &&
    Math.max(box.y, bottom) <= UNBOUNDED_LIMIT
  );
}

/**
 * Whether a bounding box can be stored in a node of an unbounded tree: finite, with no negative size.
 *
 * @param box - The bounding box to check
 */
function isPlaceable(box: UpmadeBoundingBox): boolean {
  return isFiniteBox(box) && box.width >= 0 && box.height >= 0;
}

/**
 * Whether a bounding box's position and size are finite numbers.
 *
 * @param box - The bounding box to check
 */
function isFiniteBox(box: UpmadeBoundingBox): boolean {
  return Number.isFinite(box.x) && Number.isFinite(box.y) && Number.isFinite(box.width) && Number.isFinite(box.height);
}

/** Orders entries by insertion. */
function byOrder<T>(a: QuadtreeEntry<T>, b: QuadtreeEntry<T>): number {
  return a.order - b.order;
}
