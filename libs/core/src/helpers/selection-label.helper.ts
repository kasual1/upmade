import type { UpmadeCore } from '../classes/core/core.class';
import type { UpmadeBaseObject } from '../classes/objects/base-object.class';
import type { UpmadePoint } from '../interfaces/point.interface';

/**
 * World point at the top-left corner of the axis-aligned box around the given objects (rotation included).
 * A cursor whose owner has these objects selected shows its name label here instead of following the pointer.
 * Returns `null` when no object is given.
 */
export function getSelectionTopLeft(objects: Iterable<UpmadeBaseObject<any> | null | undefined>): UpmadePoint | null {
  let minX = Infinity;
  let minY = Infinity;
  for (const object of objects) {
    if (!object) continue;
    const polygon = object.rotatedPolygon;
    for (const corner of [polygon.topLeft, polygon.topRight, polygon.bottomRight, polygon.bottomLeft]) {
      if (corner.x < minX) minX = corner.x;
      if (corner.y < minY) minY = corner.y;
    }
  }
  return Number.isFinite(minX) && Number.isFinite(minY) ? { x: minX, y: minY } : null;
}

/**
 * World point where an agent's labels sit while it has these objects selected: the selection's top-left corner, lifted
 * above the titlebar of a selected object whose top edge is the selection's top. `null` when no object is given.
 */
export function getSelectionLabelPoint(core: UpmadeCore, objects: (UpmadeBaseObject<any> | null | undefined)[]): UpmadePoint | null {
  const topLeft = getSelectionTopLeft(objects);
  if (!topLeft) {
    return null;
  }
  const titlebars = core.objectTitlebarManager;
  const scale = core.store?.state?.scale || 1;
  let lift = 0;
  if (titlebars?.isEnabled) {
    const tolerance = 1 / scale;
    for (const object of objects) {
      if (!object || Math.abs(object.rotatedBoundingBox.y - topLeft.y) > tolerance) continue;
      lift = Math.max(lift, titlebars.getTitlebarLift(object));
    }
  }
  return { x: topLeft.x, y: topLeft.y - lift / scale };
}
