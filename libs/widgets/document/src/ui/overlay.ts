import type { DocumentElement } from '../types';
import { elementBounds, unionRect, type BoxHandle, type Rect, type SnapGuide } from '../layout';
import { h } from './dom';

const HANDLES: readonly BoxHandle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
const CURSORS = ['ns-resize', 'nesw-resize', 'ew-resize', 'nwse-resize'];
const ANGLES: { readonly [handle in BoxHandle]: number } = {
  n: 0,
  ne: 45,
  e: 90,
  se: 135,
  s: 180,
  sw: 225,
  w: 270,
  nw: 315,
};

/** What a handle does: one of the sides and corners, an end of a line, or the turning handle. */
export type HandleName = BoxHandle | 'start' | 'end' | 'rotate';

/** Places an element of the overlay in mm. The stylesheet multiplies with the zoom. */
function place<T extends HTMLElement>(element: T, { x, y, width, height }: Rect, rotation = 0): T {
  const { style } = element;
  style.setProperty('--x', String(x));
  style.setProperty('--y', String(y));
  style.setProperty('--w', String(width));
  style.setProperty('--h', String(height));
  style.rotate = rotation ? `${rotation}deg` : '';
  return element;
}

/** Outlines and handles around the selected elements. */
export function drawSelection(elements: readonly DocumentElement[], isEditing: boolean): HTMLElement[] {
  const outlines = elements.map(element => {
    if (element.kind === 'line') {
      return place(h('div', { className: 'placed' }), { ...element, width: 0, height: 0 });
    }
    return place(h('div', { className: 'placed outline', 'data-kind': element.kind }), element, element.rotation);
  });
  if (elements.length === 1 && !isEditing) {
    outlines[0].append(...drawHandles(elements[0]));
  } else if (elements.length > 1) {
    const bounds = unionRect(elements.map(elementBounds))!;
    outlines.push(place(h('div', { className: 'placed outline is-group' }), bounds));
  }
  return outlines;
}

function drawHandles(element: DocumentElement): HTMLElement[] {
  const create = (name: HandleName, cursor: string) => {
    const handle = h('div', { className: `handle handle-${name}`, 'data-handle': name });
    handle.style.cursor = cursor;
    return handle;
  };
  if (element.kind === 'line') {
    return (['start', 'end'] as const).map(name => {
      const handle = create(name, 'move');
      handle.style.setProperty('--dx', String(name === 'end' ? element.width : 0));
      handle.style.setProperty('--dy', String(name === 'end' ? element.height : 0));
      return handle;
    });
  }
  const turns = Math.round((element.rotation ?? 0) / 45);
  const handles = HANDLES.map(name => create(name, CURSORS[(((ANGLES[name] / 45 + turns) % 4) + 4) % 4]));
  return [...handles, create('rotate', 'grab')];
}

export function drawGuides(guides: readonly SnapGuide[]): HTMLElement[] {
  return guides.map(({ axis, position, from, to }) =>
    place(
      h('div', { className: `placed guide guide-${axis}` }),
      axis === 'x'
        ? { x: position, y: from, width: 0, height: to - from }
        : { x: from, y: position, width: to - from, height: 0 },
    ),
  );
}

export function drawMarquee(rect: Rect): HTMLElement {
  return place(h('div', { className: 'placed marquee' }), rect);
}

/** A small sign below the selection, such as the size while somebody drags a corner. */
export function drawBadge(text: string, bounds: Rect): HTMLElement {
  return place(h('div', { className: 'placed badge-anchor' }, h('span', { className: 'badge' }, text)), bounds);
}
