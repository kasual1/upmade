import { UpmadePath } from '../classes/objects/path.class';
import { UpmadeCore } from '../classes/core/core.class';
import { ThemeAwareColor } from '../constants/color-palette.constants';

/** Awareness field holding the stroke a client is drawing, see `UpmadeLiveStroke`. */
export const UPMADE_LIVE_STROKE_FIELD = 'pendingStroke';

/** The most points a live stroke shares; a longer stroke shows its first points until it is committed. */
export const UPMADE_LIVE_STROKE_MAX_POINTS = 5000;

/**
 * What a receiver accepts. Ids are those `ObjectHelper.generateUUID()` makes (letters and digits), so they can not
 * collide with other DOM ids in the canvas, such as line markers (`arrow-end-…`). zIndex is a CSS integer,
 * coordinates stay far below where paths overflow, and colors have one value per theme plus a label.
 */
const ID_PATTERN = /^[0-9A-Za-z]{8,64}$/;
const MAX_Z_INDEX = 2147483647;
const MAX_COORDINATE = 1e9;
const MIN_SCALE = 1e-6;
const MAX_SCALE = 1e6;
const MAX_STROKE_WIDTH = 10000;
const MAX_COLOR_LENGTH = 128;
const MAX_COLOR_KEYS = 16;

/**
 * A brush stroke while it is drawn, as a client shares it with collaborators through awareness
 * (field `pendingStroke`). Collaborators show it until the finished stroke reaches them through Yjs.
 * It holds only what the path is built from: no `d`, `options` or bounds, which are derived from the points.
 */
export interface UpmadeLiveStroke {
  id: string;
  /** Counts the changes of the stroke, so receivers can skip a state they already show. */
  v: number;
  zIndex: number;
  translateX: number;
  translateY: number;
  scale: number;
  strokeWidth: number;
  fill: ThemeAwareColor;
  opacity: number;
  /** The points as one flat list, x0, y0, x1, y1, …, rounded to 2 decimals. */
  points: number[];
  /**
   * Set when the stroke has more than `UPMADE_LIVE_STROKE_MAX_POINTS` points and only the first ones are shared:
   * its shared end is then not where the collaborator's pointer is.
   */
  truncated?: true;
}

/** Sent in place of the stroke when it is given up (e.g. the start of a pinch), so receivers drop it at once. */
export interface UpmadeDiscardedLiveStroke {
  id: string;
  discarded: true;
}

/** Converts brush strokes to and from the payload collaborators see while they are drawn. */
export class UpmadeLiveStrokeHelper {
  /**
   * Builds the payload for a stroke being drawn. Points are rounded to 2 decimals, which moves them by at most
   * 0.005 world units, and only the first `UPMADE_LIVE_STROKE_MAX_POINTS` are included.
   *
   * A path is placed by its translate and the bounds of its points (`x`, `y`), which the receiver computes from the
   * shared points. The translate is shifted by how much those bounds differ from the path's own, so every shared point
   * lands where it is on the sender's canvas, also when later points (not shared) extend the bounds.
   *
   * @param path - The stroke
   * @param version - Its change count, see `UpmadeLiveStroke.v`
   */
  static toPayload(path: UpmadePath, version: number): UpmadeLiveStroke {
    const count = Math.min(path.points.length, UPMADE_LIVE_STROKE_MAX_POINTS);
    const points = new Array<number>(count * 2);
    let minX = Infinity;
    let minY = Infinity;
    for (let i = 0; i < count; i++) {
      const point = path.points[i];
      const x = Math.round(point[0] * 100) / 100;
      const y = Math.round(point[1] * 100) / 100;
      points[i * 2] = x;
      points[i * 2 + 1] = y;
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
    }
    // The bounds the receiver computes (see UpmadePath.updateDimensions()) minus the path's own.
    const shiftX = count > 0 ? minX - path.strokeWidth / 2 - path.x : 0;
    const shiftY = count > 0 ? minY - path.strokeWidth / 2 - path.y : 0;
    const payload: UpmadeLiveStroke = {
      id: path.id,
      v: version,
      zIndex: path.zIndex,
      translateX: shiftX === 0 ? path.translateX : path.translateX + shiftX / path.scale,
      translateY: shiftY === 0 ? path.translateY : path.translateY + shiftY / path.scale,
      scale: path.scale,
      strokeWidth: path.strokeWidth,
      fill: path.fill,
      opacity: path.opacity,
      points,
    };
    if (count < path.points.length) {
      payload.truncated = true;
    }
    return payload;
  }

  /**
   * Whether two payloads of a stroke show the same, apart from their version. Used to keep sharing the previous one
   * (with its version, so receivers skip it) once a stroke has more points than are shared.
   */
  static isSameStroke(a: UpmadeLiveStroke, b: UpmadeLiveStroke): boolean {
    if (
      a.id !== b.id ||
      a.zIndex !== b.zIndex ||
      a.translateX !== b.translateX ||
      a.translateY !== b.translateY ||
      a.scale !== b.scale ||
      a.strokeWidth !== b.strokeWidth ||
      a.opacity !== b.opacity ||
      a.truncated !== b.truncated ||
      a.points.length !== b.points.length
    ) {
      return false;
    }
    const fillKeys = Object.keys(a.fill);
    if (fillKeys.length !== Object.keys(b.fill).length || fillKeys.some(key => a.fill[key] !== b.fill[key])) {
      return false;
    }
    for (let i = 0; i < a.points.length; i++) {
      if (a.points[i] !== b.points[i]) {
        return false;
      }
    }
    return true;
  }

  /** The value shared in place of a stroke that was given up, see `UpmadeDiscardedLiveStroke`. */
  static toDiscarded(id: string): UpmadeDiscardedLiveStroke {
    return { id, discarded: true };
  }

  /**
   * The id of a stroke a collaborator gave up, if `value` says so (see `toDiscarded()`).
   * @returns The id, or `null` if `value` is not a discarded stroke
   */
  static parseDiscarded(value: unknown): string | null {
    if (!value || typeof value !== 'object') {
      return null;
    }
    const { id, discarded } = value as Record<string, unknown>;
    return discarded === true && typeof id === 'string' && ID_PATTERN.test(id) ? id : null;
  }

  /**
   * Checks a payload received from a collaborator. Awareness states come from any connected client,
   * read-only ones too, so everything is checked before a path is built from it.
   *
   * @param value - The awareness field's value
   * @returns The payload, or `null` if the field is empty or malformed
   */
  static parse(value: unknown): UpmadeLiveStroke | null {
    if (!value || typeof value !== 'object') {
      return null;
    }
    const payload = value as Record<string, unknown>;
    const { id, v, zIndex, translateX, translateY, scale, strokeWidth, fill, opacity, points, truncated } = payload;

    if (typeof id !== 'string' || !ID_PATTERN.test(id)) {
      return null;
    }
    if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0) {
      return null;
    }
    if (typeof zIndex !== 'number' || !Number.isInteger(zIndex) || Math.abs(zIndex) > MAX_Z_INDEX) {
      return null;
    }
    if (!isCoordinate(translateX) || !isCoordinate(translateY)) {
      return null;
    }
    if (!isFiniteNumber(scale) || scale < MIN_SCALE || scale > MAX_SCALE) {
      return null;
    }
    if (truncated !== undefined && truncated !== true) {
      return null;
    }
    if (!isFiniteNumber(strokeWidth) || strokeWidth <= 0 || strokeWidth > MAX_STROKE_WIDTH) {
      return null;
    }
    if (!isFiniteNumber(opacity) || opacity < 0 || opacity > 1) {
      return null;
    }
    const color = parseColor(fill);
    if (!color) {
      return null;
    }
    if (!Array.isArray(points) || points.length < 2 || points.length % 2 !== 0 || points.length > UPMADE_LIVE_STROKE_MAX_POINTS * 2) {
      return null;
    }
    for (let i = 0; i < points.length; i++) {
      if (!isCoordinate(points[i])) {
        return null;
      }
    }

    const parsed: UpmadeLiveStroke = {
      id,
      v,
      zIndex,
      translateX,
      translateY,
      scale,
      strokeWidth,
      fill: color,
      opacity,
      points: points as number[],
    };
    if (truncated) {
      parsed.truncated = true;
    }
    return parsed;
  }

  /**
   * Builds the path a payload describes, as the brush builds each state of a stroke. Unlike reviving a serialized
   * path, it does not compute a new zIndex, which scans every object of the workspace.
   *
   * @param core - The core the path is shown in
   * @param payload - A payload checked by `parse()`
   * @param owner - The workspace and the user (the collaborator) the stroke belongs to
   */
  static toPath(core: UpmadeCore, payload: UpmadeLiveStroke, owner: { workspaceId?: string | null; userId?: string }): UpmadePath {
    const pairs: number[][] = new Array(payload.points.length / 2);
    for (let i = 0; i < pairs.length; i++) {
      pairs[i] = [payload.points[i * 2], payload.points[i * 2 + 1]];
    }
    const path = new UpmadePath({
      points: pairs,
      scale: payload.scale,
      fill: payload.fill,
      strokeWidth: payload.strokeWidth,
    });
    // The payload holds the translate the sender's path ended up with. Given to the constructor, it would be offset
    // by the points' bounds a second time; the bounds and `d` do not depend on it.
    path.translateX = payload.translateX;
    path.translateY = payload.translateY;
    path._core = core;
    path.id = payload.id;
    if (owner.workspaceId) {
      path.workspaceId = owner.workspaceId;
    }
    path.userId = owner.userId;
    path.zIndex = payload.zIndex;
    // The constructor does not take the opacity from the config.
    path.opacity = payload.opacity;
    path.isCompleted = false;
    return path;
  }
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isCoordinate(value: unknown): value is number {
  return isFiniteNumber(value) && Math.abs(value) <= MAX_COORDINATE;
}

/** A copy of a theme-aware color with only string values, or `null` if it is not one. */
function parseColor(value: unknown): ThemeAwareColor | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  const entries = Object.entries(value as Record<string, unknown>);
  if (entries.length > MAX_COLOR_KEYS) {
    return null;
  }
  const color: Record<string, string> = {};
  for (const [key, entry] of entries) {
    if (typeof entry !== 'string' || entry.length > MAX_COLOR_LENGTH || key.length > MAX_COLOR_LENGTH) {
      return null;
    }
    color[key] = entry;
  }
  if (color['light'] === undefined || color['dark'] === undefined) {
    return null;
  }
  return color as ThemeAwareColor;
}
