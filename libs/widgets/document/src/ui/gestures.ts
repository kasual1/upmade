import { newId } from '@upmade/widget/client';
import { labelAt } from '../labels';
import {
  elementBounds,
  handleDirection,
  intersects,
  PX_PER_MM,
  resizeBox,
  round,
  snap,
  unionRect,
  type BoxHandle,
  type Rect,
  type SnapGuide,
  type SnapLine,
} from '../layout';
import type { DocumentElement, DocumentLine, DocumentPage, DocumentPatch } from '../types';
import type { Clipboard } from './clipboard';
import { openElementMenu, openPageMenu } from './context-menu';
import { IS_MAC } from './dom';
import type { Editor } from './editor';
import { drawBadge, drawGuides, drawMarquee, type HandleName } from './overlay';
import type { PageView } from './page-view';
import type { PagesView } from './pages-view';
import { MIN_SIZE } from './properties-bar';

/** In pixels on the screen. */
const SNAP_DISTANCE = 6;
const DRAG_DISTANCE = 4;
const SCROLL_ZONE = 28;
const SCROLL_STEP = 12;
/** How long a finger rests on something before its menu opens, in milliseconds. */
const LONG_PRESS = 500;

/** Where a click does what the browser does with it. */
const NATIVE = '.page-header, .add-page, .is-editing';

interface Gesture {
  /** Called for every movement after the pointer has left its starting place. */
  move(event: PointerEvent): void;
  /** `isClick` is false after a movement, or if the browser scrolls instead. */
  end?(event: PointerEvent, isClick: boolean): unknown;
}

/** Selecting, moving, resizing and turning elements with a mouse, a pen or a finger, and the menus for them. */
export function connectGestures(
  editor: Editor,
  pages: PagesView,
  clipboard: Clipboard,
): { readonly isActive: boolean } {
  const workspace = pages.root;
  /** Ends the current gesture as it is. */
  let cancel: (() => void) | undefined;

  workspace.addEventListener('pointerdown', event => {
    const target = event.target as Element;
    const isForMenu = event.button !== 0 || (IS_MAC && event.ctrlKey);
    if (isForMenu || !event.isPrimary || !editor.isEditable || cancel) {
      return;
    }
    const isScrollbar =
      target === workspace && (event.offsetX >= workspace.clientWidth || event.offsetY >= workspace.clientHeight);
    if (isScrollbar || target.closest(NATIVE)) {
      return;
    }
    const gesture = findGesture(event, target);
    if (gesture) {
      track(event, gesture);
    }
  });

  // The focus is set by hand, on the selected element instead of the page under it.
  workspace.addEventListener('mousedown', event => {
    if (editor.isEditable && !(event.target as Element).closest(NATIVE)) {
      event.preventDefault();
    }
  });

  workspace.addEventListener('dblclick', event => {
    const view = pages.pageAt(event);
    // The event's target is always the workspace, because it has captured the pointer.
    const target = document.elementFromPoint(event.clientX, event.clientY);
    if (view && editor.isEditable && !target?.closest('.element, [data-handle]')) {
      addText(view, event);
    }
  });

  workspace.addEventListener('contextmenu', event => {
    if (showMenu(event)) {
      event.preventDefault();
    }
  });

  return {
    get isActive() {
      return !!cancel;
    },
  };

  /** Opens the menu for the element or the page that somebody points at. Returns whether there is one. */
  function showMenu(event: MouseEvent): boolean {
    const target = event.target as Element;
    const frame = target.closest('.page-frame');
    const view = frame && pages.get(pages.pageOf(frame)!);
    if (!view || !editor.isEditable || target.closest(NATIVE)) {
      return false;
    }
    cancel?.();
    const anchor = { x: event.clientX, y: event.clientY };
    const isSelected = target.closest('[data-handle], .element[aria-selected=true]');
    const element = isSelected ? null : pickElement(event, target);
    if (element) {
      editor.select(view.id, [element.dataset['id']!]);
    } else if (isSelected) {
      editor.stopEditing();
    } else {
      editor.select(view.id, []);
    }
    pages.focus();
    if (editor.selection) {
      openElementMenu(editor, clipboard, anchor);
    } else {
      openPageMenu(editor, clipboard, anchor, () => addText(view, event));
    }
    return true;
  }

  /** Opens a new text where somebody has pointed. On a label sheet it fills the label. */
  function addText(view: PageView, event: MouseEvent): void {
    const { x, y } = view.toPage(event);
    const page = editor.data.pages[view.id];
    const label = page.labels && labelAt(page.labels, x, y);
    editor.currentPage = view.id;
    if (label) {
      editor.insertText(label, findLabelStyle(page));
    } else {
      editor.insertText({
        x: round(x),
        y: round(y - 3),
        width: round(Math.max(10, Math.min(80, page.width - x))),
        height: 6,
      });
    }
  }

  function findGesture(event: PointerEvent, target: Element): Gesture | null {
    const handle = target.closest<HTMLElement>('[data-handle]')?.dataset['handle'] as HandleName | undefined;
    if (handle) {
      return createHandleGesture(handle, event);
    }
    const root = pickElement(event, target);
    const view = pages.pageAt(event);
    if (!root || !view) {
      return createMarquee(event, view);
    }
    const id = root.dataset['id']!;
    const wasSelected = editor.selection?.page === view.id && editor.selection.elements.includes(id);
    const wasOnly = wasSelected && editor.selection!.elements.length === 1;
    const isAdding = isAddingTo(event);
    const others = editor.selection?.page === view.id ? editor.selection.elements : [];
    const select = (elements: readonly string[]) => {
      editor.select(view.id, elements);
      pages.focus();
    };
    if (event.pointerType === 'touch' && !wasSelected) {
      // A finger that moves here scrolls the pages.
      return { move: () => undefined, end: (_, isClick) => isClick && select([id]) };
    }
    if (isAdding && wasSelected) {
      select(others.filter(other => other !== id));
      return null;
    }
    if (!wasSelected) {
      select(isAdding ? [...others, id] : [id]);
    }
    const gesture = createMove(event, view);
    return {
      move: gesture.move,
      end(last, isClick) {
        gesture.end!(last, isClick);
        if (isClick && wasOnly) {
          editor.edit(last);
        } else if (isClick && wasSelected) {
          select([id]);
        }
      },
    };
  }

  /** What is under the pointer. Looks through empty frames, unless there is nothing else. */
  function pickElement(event: MouseEvent, target: Element): HTMLElement | null {
    const first = target.closest<HTMLElement>('.element');
    if (!first || first.dataset['kind'] !== 'rect' || first.style.backgroundColor) {
      return first;
    }
    const below = document
      .elementsFromPoint(event.clientX, event.clientY)
      .map(element => element.closest<HTMLElement>('.element'))
      .find(element => element && (element.dataset['kind'] !== 'rect' || element.style.backgroundColor));
    return below ?? first;
  }

  function track(start: PointerEvent, gesture: Gesture): void {
    const { pointerId } = start;
    let hasMoved = false;
    let last = start;
    let frame = 0;
    workspace.setPointerCapture(pointerId);
    const rest = setTimeout(() => {
      if (start.pointerType === 'touch' && !hasMoved && showMenu(start)) {
        // Otherwise the browser clicks on the menu when the finger lets go.
        workspace.addEventListener('touchend', event => event.preventDefault(), { once: true });
      }
    }, LONG_PRESS);

    const scroll = () => {
      const { top, bottom } = workspace.getBoundingClientRect();
      const step =
        last.clientY < top + SCROLL_ZONE ? -SCROLL_STEP : last.clientY > bottom - SCROLL_ZONE ? SCROLL_STEP : 0;
      const before = workspace.scrollTop;
      workspace.scrollTop += step;
      if (workspace.scrollTop !== before) {
        gesture.move(last);
      }
      frame = requestAnimationFrame(scroll);
    };
    const move = (event: PointerEvent) => {
      if (event.pointerId !== pointerId) {
        return;
      }
      last = event;
      if (!hasMoved && Math.hypot(event.clientX - start.clientX, event.clientY - start.clientY) < DRAG_DISTANCE) {
        return;
      }
      if (!hasMoved) {
        hasMoved = true;
        workspace.classList.add('is-dragging');
        frame = requestAnimationFrame(scroll);
      }
      gesture.move(event);
    };
    const end = (event: PointerEvent) => {
      if (event.pointerId === pointerId) {
        finish(!hasMoved && event.type === 'pointerup');
      }
    };
    const finish = (isClick: boolean) => {
      clearTimeout(rest);
      cancelAnimationFrame(frame);
      workspace.classList.remove('is-dragging');
      workspace.removeEventListener('pointermove', move);
      workspace.removeEventListener('pointerup', end);
      workspace.removeEventListener('pointercancel', end);
      cancel = undefined;
      gesture.end?.(last, isClick);
    };
    cancel = () => finish(false);
    workspace.addEventListener('pointermove', move);
    workspace.addEventListener('pointerup', end);
    workspace.addEventListener('pointercancel', end);
  }

  function createMove(start: PointerEvent, view: PageView): Gesture {
    const group = newId();
    const origin = view.toPage(start);
    const elements = editor.selected;
    const ids = new Set(elements.map(([id]) => id));
    const bounds = unionRect(elements.map(([, element]) => elementBounds(element)))!;
    const targets = findTargets(editor.data.pages[view.id], ids);
    return {
      move(event) {
        view.root.classList.add('is-source');
        const point = view.toPage(event);
        let dx = point.x - origin.x;
        let dy = point.y - origin.y;
        if (event.shiftKey) {
          [dx, dy] = Math.abs(dx) > Math.abs(dy) ? [dx, 0] : [0, dy];
        }
        const snapped = snapTo({ ...bounds, x: bounds.x + dx, y: bounds.y + dy }, targets, event);
        dx += event.shiftKey && !dx ? 0 : snapped.dx;
        dy += event.shiftKey && !dy ? 0 : snapped.dy;
        const present = editor.data.pages[view.id]?.elements ?? {};
        const moved = elements
          .filter(([id]) => Object.hasOwn(present, id))
          .map(([id, { x, y }]) => [id, { x: round(x + dx), y: round(y + dy) }]);
        if (moved.length) {
          editor.update({ pages: { [view.id]: { elements: Object.fromEntries(moved) } } }, { group });
        }
        view.feedback.replaceChildren(...drawGuides(snapped.guides));
      },
      end(event, isClick) {
        view.root.classList.remove('is-source');
        view.feedback.replaceChildren();
        if (isClick || !editor.selection) {
          return;
        }
        const target = pages.pageAt(event);
        if (target && target !== view) {
          const from = view.frame.getBoundingClientRect();
          const to = target.frame.getBoundingClientRect();
          const scale = pages.zoom * PX_PER_MM;
          const shift = { dx: (from.left - to.left) / scale, dy: (from.top - to.top) / scale };
          editor.moveSelectionTo(target.id, shift, group);
        }
        editor.keepOnPage(group);
      },
    };
  }

  function createHandleGesture(handle: HandleName, start: PointerEvent): Gesture | null {
    const view = editor.selection && pages.get(editor.selection.page);
    const [selected] = editor.selected;
    if (!view || !selected) {
      return null;
    }
    const [id, element] = selected;
    const group = newId();
    const origin = view.toPage(start);
    const targets = findTargets(editor.data.pages[view.id], new Set([id]));
    const calculate =
      element.kind === 'line'
        ? (event: PointerEvent, delta: Shift) => dragLineEnd(element, handle as 'start' | 'end', delta, targets, event)
        : handle === 'rotate'
          ? (event: PointerEvent) => turn(element, view.toPage(event), event.shiftKey)
          : (event: PointerEvent, delta: Shift) => resize(element, handle as BoxHandle, delta, targets, event);
    return {
      move(event) {
        const point = view.toPage(event);
        const { change, guides = [], badge } = calculate(event, { dx: point.x - origin.x, dy: point.y - origin.y });
        if (!editor.data.pages[view.id]?.elements[id]) {
          return;
        }
        editor.update({ pages: { [view.id]: { elements: { [id]: change } } } } as DocumentPatch, { group });
        const bounds = elementBounds({ ...element, ...change } as DocumentElement);
        view.feedback.replaceChildren(...drawGuides(guides), drawBadge(badge, bounds));
      },
      end(last, isClick) {
        view.feedback.replaceChildren();
        // The handles cover the edge of the text, but a click there means the text.
        if (isClick && document.elementsFromPoint(last.clientX, last.clientY).includes(view.find(id)!)) {
          editor.edit(last);
          return;
        }
        void editor.fitTexts(group);
      },
    };
  }

  function resize(
    element: Exclude<DocumentElement, DocumentLine>,
    handle: BoxHandle,
    delta: Shift,
    targets: readonly Rect[],
    event: PointerEvent,
  ): Change {
    const keepRatio = (element.kind === 'image') !== event.shiftKey;
    const options = { keepRatio, minimum: MIN_SIZE };
    const { x, y } = handleDirection(handle);
    const isScaled = keepRatio && x !== 0 && y !== 0;
    let box = resizeBox(element, handle, delta, options);
    let guides: SnapGuide[] = [];
    if (!element.rotation) {
      const edge = (side: number): SnapLine[] => (side ? [side > 0 ? 'end' : 'start'] : []);
      const snapped = snapTo(box, targets, event, { x: edge(x), y: isScaled ? [] : edge(y) });
      const width = box.width + x * snapped.dx;
      const height = isScaled ? (width * element.height) / element.width : box.height + y * snapped.dy;
      const exact = { dx: x * (width - element.width), dy: y * (height - element.height) };
      box = resizeBox(element, handle, exact, options);
      guides = snapped.guides;
    }
    return { change: box, guides, badge: `${format(box.width)} × ${format(box.height)} mm` };
  }

  function dragLineEnd(
    line: DocumentLine,
    end: 'start' | 'end',
    delta: Shift,
    targets: readonly Rect[],
    event: PointerEvent,
  ): Change {
    const fixed = end === 'start' ? { x: line.x + line.width, y: line.y + line.height } : { x: line.x, y: line.y };
    const moved = end === 'start' ? { x: line.x, y: line.y } : { x: line.x + line.width, y: line.y + line.height };
    let point = { x: moved.x + delta.dx, y: moved.y + delta.dy };
    let guides: SnapGuide[] = [];
    if (event.shiftKey) {
      const angle = Math.round(Math.atan2(point.y - fixed.y, point.x - fixed.x) / (Math.PI / 12)) * (Math.PI / 12);
      const length = Math.hypot(point.x - fixed.x, point.y - fixed.y);
      point = { x: fixed.x + Math.cos(angle) * length, y: fixed.y + Math.sin(angle) * length };
    } else {
      const ends = [...targets, { ...fixed, width: 0, height: 0 }];
      const snapped = snapTo({ ...point, width: 0, height: 0 }, ends, event, { x: ['start'], y: ['start'] });
      point = { x: point.x + snapped.dx, y: point.y + snapped.dy };
      guides = snapped.guides;
    }
    const from = end === 'start' ? point : fixed;
    const to = end === 'start' ? fixed : point;
    const change = { x: round(from.x), y: round(from.y), width: round(to.x - from.x), height: round(to.y - from.y) };
    return { change, guides, badge: `${format(Math.hypot(change.width, change.height))} mm` };
  }

  function turn(element: DocumentElement, point: { x: number; y: number }, isStepwise: boolean): Change {
    const center = { x: element.x + element.width / 2, y: element.y + element.height / 2 };
    // The handle is below the element, where the angle is 0.
    const angle = (Math.atan2(point.y - center.y, point.x - center.x) * 180) / Math.PI - 90;
    const quarter = Math.round(angle / 90) * 90;
    const exact = Math.abs(angle - quarter) < 3 ? quarter : Math.round(angle);
    const rotation = (((isStepwise ? Math.round(angle / 15) * 15 : exact) + 540) % 360) - 180;
    return { change: { rotation }, badge: `${rotation}°` };
  }

  function createMarquee(start: PointerEvent, view: PageView | undefined): Gesture | null {
    const isAdding = isAddingTo(start);
    const clear = () => {
      if (!isAdding) {
        editor.clearSelection();
      }
      if (view) {
        editor.currentPage = view.id;
        editor.refresh();
      }
      pages.focus();
    };
    if (start.pointerType === 'touch') {
      return { move: () => undefined, end: (_, isClick) => isClick && clear() };
    }
    clear();
    const page = view ?? pages.pageNear(start);
    if (!page) {
      return null;
    }
    const before = editor.selection?.page === page.id ? editor.selection.elements : [];
    const origin = page.toPage(start);
    return {
      move(event) {
        const point = page.toPage(event);
        const rect = {
          x: Math.min(origin.x, point.x),
          y: Math.min(origin.y, point.y),
          width: Math.abs(point.x - origin.x),
          height: Math.abs(point.y - origin.y),
        };
        const touched = Object.entries(editor.data.pages[page.id]?.elements ?? {})
          .filter(([, element]) => intersects(rect, withThickness(elementBounds(element))))
          .map(([id]) => id);
        editor.select(page.id, [...new Set([...before, ...touched])]);
        page.feedback.replaceChildren(drawMarquee(rect));
      },
      end(_, isClick) {
        page.feedback.replaceChildren();
        if (!isClick) {
          pages.focus();
        }
      },
    };
  }

  function snapTo(rect: Rect, targets: readonly Rect[], event: PointerEvent, lines?: Parameters<typeof snap>[3]) {
    const isOff = event.ctrlKey || event.metaKey || event.altKey;
    return snap(rect, isOff ? [] : targets, SNAP_DISTANCE / (pages.zoom * PX_PER_MM), lines);
  }

  function format(value: number): string {
    return value.toLocaleString(editor.widget.context.locale, { maximumFractionDigits: 1 });
  }
}

interface Shift {
  dx: number;
  dy: number;
}
interface Change {
  change: Partial<Rect> | { rotation: number };
  guides?: SnapGuide[];
  badge: string;
}

const isAddingTo = (event: PointerEvent) => event.shiftKey || event.ctrlKey || event.metaKey;

/** What others can line up with: the page, its margins and all other elements. */
function findTargets(page: DocumentPage, moved: ReadonlySet<string>): Rect[] {
  const { width, height, margins } = page;
  return [
    { x: 0, y: 0, width, height },
    ...(margins
      ? [
          {
            x: margins.left,
            y: margins.top,
            width: width - margins.left - margins.right,
            height: height - margins.top - margins.bottom,
          },
        ]
      : []),
    ...Object.entries(page.elements)
      .filter(([id]) => !moved.has(id))
      .map(([, element]) => elementBounds(element)),
  ];
}

/** A label that somebody fills by hand looks like the others on the sheet. */
function findLabelStyle(page: DocumentPage): Partial<DocumentElement> {
  const other = Object.values(page.elements).find(element => element.kind === 'text');
  if (other?.kind !== 'text') {
    return { verticalAlign: 'middle', padding: 3 };
  }
  const { fontFamily, fontSize, bold, italic, underline, color, align, verticalAlign, lineHeight, padding } = other;
  const style = { fontFamily, fontSize, bold, italic, underline, color, align, verticalAlign, lineHeight, padding };
  return Object.fromEntries(Object.entries(style).filter(([, value]) => value !== undefined));
}

/** Gives a level line something that can be touched. */
const withThickness = (rect: Rect): Rect => ({
  ...rect,
  width: Math.max(rect.width, 0.1),
  height: Math.max(rect.height, 0.1),
});
