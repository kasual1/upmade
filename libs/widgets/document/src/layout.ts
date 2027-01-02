import type { DocumentElement, PageSizeName } from './types';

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
