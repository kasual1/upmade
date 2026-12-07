import { UpmadeBoundingBox } from '../../interfaces/bounding-box.interface';
import { UpmadeBaseObject } from '../objects/base-object.class';

/** Minimal shape of an object the spatial index can hold. */
type UpmadeIndexable = Pick<UpmadeBaseObject<any>, 'id' | 'rotatedBoundingBox'> & { zIndex?: number };

/**
 * Optional behaviour of {@link UpmadeQuadtree}.
 */
export interface UpmadeSpatialIndexOptions<T> {
  /** Side length of a grid cell in world units (default 512). */
  cellSize?: number;
  /**
   * Objects for which this returns true are never put in grid cells: every query tests them against their
   * current bounding box. Meant for the few transient objects whose geometry changes without notifying the
   * index (e.g. selection frames).
   */
  alwaysScan?: (object: T) => boolean;
  /**
   * When given, the index keeps the highest `zIndex` of the objects for which this returns true, as of their
   * last insert/update/reindex, see {@link UpmadeQuadtree.maxZIndex}.
   */
  countsForZIndex?: (object: T) => boolean;
}

/** One indexed object. */
interface UpmadeSpatialEntry<T> {
  object: T;
  /** Insertion order: query results come back in this order, like `allObjects()`. */
  seq: number;
  /** Cell range the object is indexed in (inclusive); unused when `overflow` is true. */
  minCX: number;
  minCY: number;
  maxCX: number;
  maxCY: number;
  /** Kept in the overflow list (scanned on every query) instead of grid cells. */
  overflow: boolean;
  /** Last query that collected this entry, to drop duplicates from multi-cell objects. */
  stamp: number;
  /** zIndex counted for {@link UpmadeQuadtree.maxZIndex} (NaN when not a number), or null when not counted. */
  z: number | null;
}

/** Objects spanning more cells than this go to the overflow list. */
const MAX_CELLS_PER_OBJECT = 64;
/** Cell coordinates are packed into one number; objects beyond this many cells from the origin overflow. */
const CELL_COORD_LIMIT = 2 ** 25;
const CELL_KEY_STRIDE = 2 ** 26;

/**
 * Spatial index of the canvas objects (a uniform hash grid; the class keeps its historical name).
 *
 * Every object is indexed in the grid cells its rotated bounding box overlaps, as of its last `insert`, `update`
 * or `reindex`; objects with non-finite or huge boxes, and objects matching `alwaysScan`, are kept in an overflow
 * list that every query scans. A query collects the entries of the cells the range touches and keeps those whose
 * *current* bounding box intersects the range, so its cost is about O(cells touched + results), and insert, update,
 * reindex and remove by id are O(cells of the object).
 *
 * Callers must tell the index whenever an object's geometry changes (`update`, `reindex` or `refresh`); an object
 * that moved out of its indexed cells without that is not found by queries.
 *
 * Ordering: `allObjects()`, `filter()` and `query()` return objects in insertion order, where `reindex` (and
 * inserting an id again) moves an object to the end and `update` keeps its place.
 *
 * The `bounds` passed to the constructor only limit what can be inserted and queried (an object or range that does
 * not intersect them is rejected), like the former quadtree; the object map uses infinite bounds.
 *
 * @template T - The type of objects stored, must have an id and a rotatedBoundingBox
 */
export class UpmadeQuadtree<T extends UpmadeIndexable> {
  private readonly bounds: UpmadeBoundingBox;
  private readonly cellSize: number;
  private readonly alwaysScan: ((object: T) => boolean) | null;
  private readonly countsForZIndex: ((object: T) => boolean) | null;

  /** All entries by object id, in insertion order. */
  private readonly entries = new Map<string, UpmadeSpatialEntry<T>>();
  /** Grid cells: packed cell key -> entries overlapping the cell. */
  private readonly cells = new Map<number, Set<UpmadeSpatialEntry<T>>>();
  /** Entries not kept in cells, tested by every query. */
  private readonly overflow = new Set<UpmadeSpatialEntry<T>>();

  private seqCounter = 0;
  private queryStamp = 0;
  /** Source of membership revisions, shared by all instances so that two indexes never report the same one. */
  private static revisionCounter = 0;
  private _membershipRevision = ++UpmadeQuadtree.revisionCounter;

  private zMax = -Infinity;
  private zMaxValid = true;
  private zNaNCount = 0;

  /**
   * Total number of objects in the index (O(1) access).
   */
  get size(): number {
    return this.entries.size;
  }

  /**
   * Changes whenever an object id is added to or removed from the index (insert of a new id, remove, reset), but
   * not when an indexed object is updated, refreshed or reindexed. Unique across instances: another index never
   * reports the same value.
   */
  get membershipRevision(): number {
    return this._membershipRevision;
  }

  /**
   * Creates a new spatial index.
   *
   * @param bounds - Region objects and queries must intersect (use infinite bounds for an unbounded plane)
   * @param _capacity - Unused; kept for compatibility with the former quadtree signature
   * @param options - Optional cell size, always-scanned objects and zIndex tracking
   */
  constructor(bounds: UpmadeBoundingBox, _capacity: number = 16, options: UpmadeSpatialIndexOptions<T> = {}) {
    this.bounds = bounds;
    this.cellSize = options.cellSize ?? 512;
    this.alwaysScan = options.alwaysScan ?? null;
    this.countsForZIndex = options.countsForZIndex ?? null;
  }

  /**
   * Removes every object.
   */
  reset(): void {
    if (this.entries.size > 0) {
      this._membershipRevision = ++UpmadeQuadtree.revisionCounter;
    }
    this.entries.clear();
    this.cells.clear();
    this.overflow.clear();
    this.zMax = -Infinity;
    this.zMaxValid = true;
    this.zNaNCount = 0;
  }

  /**
   * Inserts an object at the end of the insertion order. An object with the same id that is already indexed is
   * replaced (and moves to the end).
   *
   * @param object - The object to insert
   * @returns `true` if inserted, `false` if its bounding box does not intersect the index bounds
   */
  insert(object: T): boolean {
    const box = object.rotatedBoundingBox;
    if (!UpmadeQuadtree.intersects(box, this.bounds)) {
      return false;
    }

    const previous = this.entries.get(object.id);
    if (previous) {
      this.removeEntry(previous);
    } else {
      this._membershipRevision = ++UpmadeQuadtree.revisionCounter;
    }
    this.addEntry(object, box);
    return true;
  }

  /** Adds an entry for `object` at the end of the insertion order; its id must not be indexed. */
  private addEntry(object: T, box: UpmadeBoundingBox): void {
    const entry: UpmadeSpatialEntry<T> = {
      object,
      seq: ++this.seqCounter,
      minCX: 0,
      minCY: 0,
      maxCX: -1,
      maxCY: -1,
      overflow: false,
      stamp: 0,
      z: null,
    };
    this.entries.set(object.id, entry);
    this.place(entry, box);
    this.addZ(entry);
  }

  /**
   * Replaces the indexed object with the same id and moves it to the cells of its current bounding box,
   * keeping its place in the insertion order.
   *
   * @param object - The updated object with the same ID as the one to replace
   * @returns `true` if the object was found and updated, `false` otherwise
   */
  update(object: T): boolean {
    const entry = this.entries.get(object.id);
    if (!entry) {
      return false;
    }
    entry.object = object;
    this.reposition(entry);
    return true;
  }

  /**
   * Moves an indexed object to the cells of its current bounding box, keeping its place in the insertion order,
   * if `object` is the instance that is indexed. Use after changing the geometry of an indexed object in place.
   *
   * @param object - The object whose geometry changed
   * @returns `true` if the object is indexed and was repositioned
   */
  refresh(object: T): boolean {
    const entry = this.entries.get(object.id);
    if (!entry || entry.object !== object) {
      return false;
    }
    this.reposition(entry);
    return true;
  }

  /**
   * Removes the object with the same id and inserts `object` at the end of the insertion order.
   *
   * @param object - The updated object to reindex
   * @returns `true` if the object was found and reinserted, `false` otherwise
   */
  reindex(object: T): boolean {
    const entry = this.entries.get(object.id);
    if (!entry) {
      return false;
    }
    this.removeEntry(entry);
    const box = object.rotatedBoundingBox;
    if (!UpmadeQuadtree.intersects(box, this.bounds)) {
      this._membershipRevision = ++UpmadeQuadtree.revisionCounter;
      return false;
    }
    this.addEntry(object, box);
    return true;
  }

  /**
   * Removes all objects that match the predicate.
   *
   * @param predicate - A function that returns `true` for objects that should be removed
   * @returns The number of objects removed
   */
  remove(predicate: (object: T) => boolean): number {
    const matches: UpmadeSpatialEntry<T>[] = [];
    for (const entry of this.entries.values()) {
      if (predicate(entry.object)) {
        matches.push(entry);
      }
    }
    for (const entry of matches) {
      this.removeEntry(entry);
    }
    if (matches.length > 0) {
      this._membershipRevision = ++UpmadeQuadtree.revisionCounter;
    }
    return matches.length;
  }

  /**
   * Removes the object with the given id.
   *
   * @param id - The id of the object to remove
   * @returns `true` if an object was removed
   */
  removeById(id: string): boolean {
    const entry = this.entries.get(id);
    if (!entry) {
      return false;
    }
    this.removeEntry(entry);
    this._membershipRevision = ++UpmadeQuadtree.revisionCounter;
    return true;
  }

  /**
   * Returns the indexed object with the given id.
   */
  get(id: string): T | undefined {
    return this.entries.get(id)?.object;
  }

  /**
   * Whether an object with the given id is indexed.
   */
  has(id: string): boolean {
    return this.entries.has(id);
  }

  /**
   * Highest zIndex of the objects counted by `countsForZIndex`, as of their last insert/update/reindex/refresh:
   * `-Infinity` when there are none, `NaN` when one of them has a zIndex that is not a number (like `Math.max`).
   */
  get maxZIndex(): number {
    if (this.zNaNCount > 0) {
      return NaN;
    }
    if (!this.zMaxValid) {
      let max = -Infinity;
      for (const entry of this.entries.values()) {
        if (entry.z !== null && entry.z > max) {
          max = entry.z;
        }
      }
      this.zMax = max;
      this.zMaxValid = true;
    }
    return this.zMax;
  }

  /**
   * Finds all objects whose current bounding boxes intersect the given range, in insertion order.
   *
   * @param range - The bounding box to query against
   * @returns The matching objects, without duplicates
   */
  query(range: UpmadeBoundingBox): T[] {
    const results: T[] = [];
    if (!UpmadeQuadtree.intersects(range, this.bounds) || this.entries.size === 0) {
      return results;
    }

    const size = this.cellSize;
    const x2 = range.x + range.width;
    const y2 = range.y + range.height;
    const minCX = Math.floor(Math.min(range.x, x2) / size);
    const maxCX = Math.floor(Math.max(range.x, x2) / size);
    const minCY = Math.floor(Math.min(range.y, y2) / size);
    const maxCY = Math.floor(Math.max(range.y, y2) / size);
    const cellCount = (maxCX - minCX + 1) * (maxCY - minCY + 1);

    // Ranges that touch more cells than there are objects (or are not finite) are cheaper to scan.
    if (!(cellCount <= this.entries.size) || minCX < -CELL_COORD_LIMIT || maxCX >= CELL_COORD_LIMIT || minCY < -CELL_COORD_LIMIT || maxCY >= CELL_COORD_LIMIT) {
      for (const entry of this.entries.values()) {
        if (UpmadeQuadtree.intersects(entry.object.rotatedBoundingBox, range)) {
          results.push(entry.object);
        }
      }
      return results;
    }

    const stamp = ++this.queryStamp;
    const found: UpmadeSpatialEntry<T>[] = [];
    for (let cx = minCX; cx <= maxCX; cx++) {
      const base = (cx + CELL_COORD_LIMIT) * CELL_KEY_STRIDE + CELL_COORD_LIMIT;
      for (let cy = minCY; cy <= maxCY; cy++) {
        const bucket = this.cells.get(base + cy);
        if (bucket === undefined) {
          continue;
        }
        for (const entry of bucket) {
          if (entry.stamp === stamp) {
            continue;
          }
          entry.stamp = stamp;
          if (UpmadeQuadtree.intersects(entry.object.rotatedBoundingBox, range)) {
            found.push(entry);
          }
        }
      }
    }
    for (const entry of this.overflow) {
      if (UpmadeQuadtree.intersects(entry.object.rotatedBoundingBox, range)) {
        found.push(entry);
      }
    }

    found.sort(UpmadeQuadtree.compareSeq);
    for (let i = 0; i < found.length; i++) {
      results.push(found[i].object);
    }
    return results;
  }

  /**
   * Returns all objects that satisfy the predicate, in insertion order.
   *
   * @param predicate - A function that returns `true` for objects to include in results
   */
  filter(predicate: (object: T) => boolean): T[] {
    const results: T[] = [];
    for (const entry of this.entries.values()) {
      if (predicate(entry.object)) {
        results.push(entry.object);
      }
    }
    return results;
  }

  /**
   * Returns all objects, in insertion order.
   */
  allObjects(): T[] {
    const results: T[] = new Array(this.entries.size);
    let i = 0;
    for (const entry of this.entries.values()) {
      results[i++] = entry.object;
    }
    return results;
  }

  /**
   * Whether two bounding boxes overlap (strictly; boxes that only touch do not). Comparisons with NaN are false,
   * so a box with NaN coordinates intersects everything.
   */
  static intersects(a: UpmadeBoundingBox, b: UpmadeBoundingBox): boolean {
    return !(
      a.x >= b.x + b.width || // a is completely to the right of b
      a.x + a.width <= b.x || // a is completely to the left of b
      a.y >= b.y + b.height || // a is completely below b
      a.y + a.height <= b.y // a is completely above b
    );
  }

  private static compareSeq<T>(a: UpmadeSpatialEntry<T>, b: UpmadeSpatialEntry<T>): number {
    return a.seq - b.seq;
  }

  /** Moves an entry to the cells of its object's current bounding box and refreshes its counted zIndex. */
  private reposition(entry: UpmadeSpatialEntry<T>): void {
    this.removeZ(entry);
    this.unplace(entry);
    this.place(entry, entry.object.rotatedBoundingBox);
    this.addZ(entry);
  }

  private removeEntry(entry: UpmadeSpatialEntry<T>): void {
    this.removeZ(entry);
    this.unplace(entry);
    this.entries.delete(entry.object.id);
  }

  /** Puts an entry in the cells overlapped by `box`, or in the overflow list. */
  private place(entry: UpmadeSpatialEntry<T>, box: UpmadeBoundingBox): void {
    const size = this.cellSize;
    const x2 = box.x + box.width;
    const y2 = box.y + box.height;
    const minCX = Math.floor(Math.min(box.x, x2) / size);
    const maxCX = Math.floor(Math.max(box.x, x2) / size);
    const minCY = Math.floor(Math.min(box.y, y2) / size);
    const maxCY = Math.floor(Math.max(box.y, y2) / size);

    const inGrid =
      minCX >= -CELL_COORD_LIMIT &&
      maxCX < CELL_COORD_LIMIT &&
      minCY >= -CELL_COORD_LIMIT &&
      maxCY < CELL_COORD_LIMIT && // false for NaN and infinite coordinates
      (maxCX - minCX + 1) * (maxCY - minCY + 1) <= MAX_CELLS_PER_OBJECT &&
      !(this.alwaysScan !== null && this.alwaysScan(entry.object));

    if (!inGrid) {
      entry.overflow = true;
      this.overflow.add(entry);
      return;
    }

    entry.overflow = false;
    entry.minCX = minCX;
    entry.minCY = minCY;
    entry.maxCX = maxCX;
    entry.maxCY = maxCY;
    for (let cx = minCX; cx <= maxCX; cx++) {
      const base = (cx + CELL_COORD_LIMIT) * CELL_KEY_STRIDE + CELL_COORD_LIMIT;
      for (let cy = minCY; cy <= maxCY; cy++) {
        const key = base + cy;
        let bucket = this.cells.get(key);
        if (bucket === undefined) {
          bucket = new Set();
          this.cells.set(key, bucket);
        }
        bucket.add(entry);
      }
    }
  }

  /** Takes an entry out of its cells or the overflow list. */
  private unplace(entry: UpmadeSpatialEntry<T>): void {
    if (entry.overflow) {
      this.overflow.delete(entry);
      entry.overflow = false;
      return;
    }
    for (let cx = entry.minCX; cx <= entry.maxCX; cx++) {
      const base = (cx + CELL_COORD_LIMIT) * CELL_KEY_STRIDE + CELL_COORD_LIMIT;
      for (let cy = entry.minCY; cy <= entry.maxCY; cy++) {
        const key = base + cy;
        const bucket = this.cells.get(key);
        if (bucket !== undefined) {
          bucket.delete(entry);
          if (bucket.size === 0) {
            this.cells.delete(key);
          }
        }
      }
    }
    entry.maxCX = entry.minCX - 1;
    entry.maxCY = entry.minCY - 1;
  }

  private addZ(entry: UpmadeSpatialEntry<T>): void {
    if (this.countsForZIndex === null || !this.countsForZIndex(entry.object)) {
      entry.z = null;
      return;
    }
    const z = +(entry.object.zIndex as number);
    entry.z = z;
    if (z !== z) {
      this.zNaNCount++;
    } else if (this.zMaxValid && z > this.zMax) {
      this.zMax = z;
    }
  }

  private removeZ(entry: UpmadeSpatialEntry<T>): void {
    const z = entry.z;
    if (z === null) {
      return;
    }
    entry.z = null;
    if (z !== z) {
      this.zNaNCount--;
    } else if (this.zMaxValid && z >= this.zMax) {
      this.zMaxValid = false;
    }
  }
}
