import type { DocumentElement, DocumentPage, PageMargins, PageSizeName } from './types';

/** CSS pixels per millimetre and per point. */
export const PX_PER_MM = 96 / 25.4;
export const PX_PER_PT = 96 / 72;
export const PT_PER_MM = 72 / 25.4;

export interface Size {
  width: number;
  height: number;
}

export interface Rect extends Size {
  x: number;
  y: number;
}

/** Portrait sizes in mm. */
export const PAGE_SIZES: { readonly [name in PageSizeName]: Size } = {
  a3: { width: 297, height: 420 },
  a4: { width: 210, height: 297 },
  a5: { width: 148, height: 210 },
  letter: { width: 215.9, height: 279.4 },
  legal: { width: 215.9, height: 355.6 },
};

export const PAGE_SIZE_TITLES: { readonly [name in PageSizeName]: string } = {
  a3: 'A3',
  a4: 'A4',
  a5: 'A5',
  letter: 'Letter',
  legal: 'Legal',
};

/** Which preset a page has, or null for a size of its own. */
export function findPageSize(page: Size): { name: PageSizeName; landscape: boolean } | null {
  const short = Math.min(page.width, page.height);
  const long = Math.max(page.width, page.height);
  for (const name of Object.keys(PAGE_SIZES) as PageSizeName[]) {
    const size = PAGE_SIZES[name];
    if (Math.abs(size.width - short) < 0.1 && Math.abs(size.height - long) < 0.1) {
      return { name, landscape: page.width > page.height };
    }
  }
  return null;
}

/** Rounds to a hundredth of a millimetre, so that stored numbers stay short. */
export function round(value: number): number {
  return Math.round(value * 100) / 100;
}

/** The size of `content` once it touches `box`: from inside with `contain`, from outside with `cover`. */
export function fitInto(content: Size, box: Size, fit: 'contain' | 'cover' = 'contain'): Size {
  const ratios = [box.width / content.width, box.height / content.height];
  const scale = fit === 'contain' ? Math.min(...ratios) : Math.max(...ratios);
  return { width: content.width * scale, height: content.height * scale };
}

/** The upright box around an element, with its rotation and the direction of a line taken into account. */
export function elementBounds(element: DocumentElement): Rect {
  const { x, y, width, height } = element;
  if (element.kind === 'line') {
    return { x: Math.min(x, x + width), y: Math.min(y, y + height), width: Math.abs(width), height: Math.abs(height) };
  }
  const angle = ((element.rotation ?? 0) * Math.PI) / 180;
  const cos = Math.abs(Math.cos(angle));
  const sin = Math.abs(Math.sin(angle));
  const boundsWidth = width * cos + height * sin;
  const boundsHeight = width * sin + height * cos;
  return {
    x: x + (width - boundsWidth) / 2,
    y: y + (height - boundsHeight) / 2,
    width: boundsWidth,
    height: boundsHeight,
  };
}

/** The smallest box around all `rects`, or null without any. */
export function unionRect(rects: readonly Rect[]): Rect | null {
  if (!rects.length) {
    return null;
  }
  const x = Math.min(...rects.map(rect => rect.x));
  const y = Math.min(...rects.map(rect => rect.y));
  return {
    x,
    y,
    width: Math.max(...rects.map(rect => rect.x + rect.width)) - x,
    height: Math.max(...rects.map(rect => rect.y + rect.height)) - y,
  };
}

/** A side or a corner of a box, by the points of the compass. */
export type BoxHandle = 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw';

/** Which way a handle points: -1 is left or up, 1 is right or down. */
export function handleDirection(handle: BoxHandle): { x: -1 | 0 | 1; y: -1 | 0 | 1 } {
  return {
    x: handle.includes('e') ? 1 : handle.includes('w') ? -1 : 0,
    y: handle.includes('s') ? 1 : handle.includes('n') ? -1 : 0,
  };
}

/**
 * The box after one of its handles was dragged by (dx, dy) on the page. The opposite side stays where it is, also if
 * the box is turned. `keepRatio` only matters for corners.
 */
export function resizeBox(
  box: Rect & { rotation?: number },
  handle: BoxHandle,
  { dx, dy }: { dx: number; dy: number },
  { keepRatio = false, minimum = 1 } = {},
): Rect {
  const direction = handleDirection(handle);
  const angle = ((box.rotation ?? 0) * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  let width = Math.max(minimum, box.width + direction.x * (dx * cos + dy * sin));
  let height = Math.max(minimum, box.height + direction.y * (dy * cos - dx * sin));
  if (keepRatio && direction.x && direction.y) {
    const scale = Math.max(width / box.width, height / box.height);
    width = box.width * scale;
    height = box.height * scale;
  }
  const moveX = (direction.x * (width - box.width)) / 2;
  const moveY = (direction.y * (height - box.height)) / 2;
  return {
    x: round(box.x + (box.width - width) / 2 + moveX * cos - moveY * sin),
    y: round(box.y + (box.height - height) / 2 + moveX * sin + moveY * cos),
    width: round(width),
    height: round(height),
  };
}

/** The shift that brings a box back so far that at least `reach` mm of it lie on the page and can be grabbed. */
export function keepReachable(bounds: Rect, page: Size, reach = 3): { dx: number; dy: number } {
  const along = (start: number, size: number, room: number) => {
    const needed = Math.min(reach, size);
    return Math.max(needed - size - start, Math.min(0, room - needed - start));
  };
  return { dx: along(bounds.x, bounds.width, page.width), dy: along(bounds.y, bounds.height, page.height) };
}

/** The margins in mm. Texts also keep away from the edge of a page that has none. */
export function findMargins({ width, height, margins }: DocumentPage): PageMargins {
  const side = round(Math.min(20, width / 10, height / 10));
  return margins ?? { top: side, right: side, bottom: side, left: side };
}

export function intersects(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

/** A line of a box that can snap: its two edges and the line through its middle. */
export type SnapLine = 'start' | 'center' | 'end';

/** A guide to draw: at `position` on its axis, reaching from `from` to `to` on the other one. */
export interface SnapGuide {
  axis: 'x' | 'y';
  position: number;
  from: number;
  to: number;
}

const ALL_LINES: readonly SnapLine[] = ['start', 'center', 'end'];

/**
 * How far to shift `rect` so that it lines up with the nearest of `targets`, and the guides to show for it. While
 * resizing, `lines` limits the search to the edges that move.
 */
export function snap(
  rect: Rect,
  targets: readonly Rect[],
  threshold: number,
  lines: { x?: readonly SnapLine[]; y?: readonly SnapLine[] } = { x: ALL_LINES, y: ALL_LINES },
): { dx: number; dy: number; guides: SnapGuide[] } {
  const dx = nearestShift('x', rect, targets, threshold, lines.x ?? []);
  const dy = nearestShift('y', rect, targets, threshold, lines.y ?? []);
  const snapped = { ...rect, x: rect.x + (dx ?? 0), y: rect.y + (dy ?? 0) };
  return {
    dx: dx ?? 0,
    dy: dy ?? 0,
    guides: [
      ...(dx === null ? [] : findGuides('x', snapped, targets, lines.x ?? [])),
      ...(dy === null ? [] : findGuides('y', snapped, targets, lines.y ?? [])),
    ],
  };
}

function linePosition(axis: 'x' | 'y', rect: Rect, line: SnapLine): number {
  const size = axis === 'x' ? rect.width : rect.height;
  return rect[axis] + (line === 'start' ? 0 : line === 'center' ? size / 2 : size);
}

function nearestShift(
  axis: 'x' | 'y',
  rect: Rect,
  targets: readonly Rect[],
  threshold: number,
  lines: readonly SnapLine[],
): number | null {
  let nearest: number | null = null;
  for (const line of lines) {
    const position = linePosition(axis, rect, line);
    for (const target of targets) {
      for (const targetLine of ALL_LINES) {
        const shift = linePosition(axis, target, targetLine) - position;
        if (Math.abs(shift) <= threshold && (nearest === null || Math.abs(shift) < Math.abs(nearest))) {
          nearest = shift;
        }
      }
    }
  }
  return nearest;
}

function findGuides(axis: 'x' | 'y', rect: Rect, targets: readonly Rect[], lines: readonly SnapLine[]): SnapGuide[] {
  const other = axis === 'x' ? 'y' : 'x';
  const guides = new Map<number, SnapGuide>();
  for (const line of lines) {
    const position = linePosition(axis, rect, line);
    for (const target of targets) {
      if (!ALL_LINES.some(targetLine => Math.abs(linePosition(axis, target, targetLine) - position) < 0.005)) {
        continue;
      }
      const key = round(position);
      const known = guides.get(key);
      guides.set(key, {
        axis,
        position,
        from: Math.min(
          known?.from ?? Infinity,
          linePosition(other, rect, 'start'),
          linePosition(other, target, 'start'),
        ),
        to: Math.max(known?.to ?? -Infinity, linePosition(other, rect, 'end'), linePosition(other, target, 'end')),
      });
    }
  }
  return [...guides.values()];
}
