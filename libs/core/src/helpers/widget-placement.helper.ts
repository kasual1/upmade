import type { UpmadeCore } from '../classes/core/core.class';
import { UpmadeWidgetObject } from '../classes/objects/widget-object.class';

/** Space left around the widget, in screen pixels. */
const MARGIN = 8;

/** The editor's controls that cover parts of the board. */
const EDITOR_CONTROLS = 'upmade-toolbar, upmade-chat-box, upmade-workspace-manager, upmade-zoom-panel, .top-right-buttons';

/** Places widgets that people insert, so that they can see and use them at once. */
export class UpmadeWidgetPlacementHelper {
  /** Smallest size in which a widget that declares none is inserted, in pixels. */
  static readonly MIN_SIZE = 80;

  /** Scale of a new widget: with a locked drawing scale it zooms with the board, otherwise it is as large on every zoom. */
  static getScale(core: UpmadeCore): number {
    const { lockDrawingScale, scale } = core.store.state;
    return lockDrawingScale ? 1 : scale;
  }

  /**
   * Creates a widget around a point of the view, or in its middle. It has its own size, but no more than what is visible
   * of the board, down to its minimum, and is moved so that it lies there with its titlebar.
   * @param point - In screen pixels from the top left corner of the board.
   */
  static createInView(core: UpmadeCore, widget: string, point?: { x: number; y: number }): UpmadeWidgetObject {
    const object = UpmadeWidgetObject.create(core, widget);
    object.scale = UpmadeWidgetPlacementHelper.getScale(core);

    const { scale, translateX, translateY, viewportWidth, viewportHeight } = core.store.state;
    const { MIN_SIZE } = UpmadeWidgetPlacementHelper;
    const { minWidth = MIN_SIZE, minHeight = MIN_SIZE } = object.definition!.size;
    const { x, y } = point ?? { x: viewportWidth / 2, y: viewportHeight / 2 };
    const zoom = scale / object.scale;
    const fit = (size: number, minimum: number, space: number): number => Math.min(size, Math.max(minimum, Math.floor(space / zoom)));
    // What doesn't fit sticks out at the end: the start has the title.
    const place = (center: number, size: number, start: number, end: number): number => Math.max(start, Math.min(center - size / 2, end - size));

    object.width = fit(object.width, minWidth, viewportWidth - 2 * MARGIN);
    const left = place(x, object.width * zoom, MARGIN, viewportWidth - MARGIN);

    const titlebar = core.objectTitlebarManager.getMetrics(getComputedStyle(core.engine.host));
    const free = getFreeRows(core, left, left + object.width * zoom);
    const start = free.top + MARGIN + titlebar.height + titlebar.offset;
    const end = free.bottom - MARGIN;
    object.height = fit(object.height, minHeight, end - start);
    const top = place(y, object.height * zoom, start, end);

    object.translateX = (left - translateX) / scale;
    object.translateY = (top - translateY) / scale;
    return object;
  }
}

/** The part of the board's height that the editor's controls leave free between two columns. */
function getFreeRows({ engine: { host }, store }: UpmadeCore, left: number, right: number): { top: number; bottom: number } {
  const board = host.getBoundingClientRect();
  const rows = { top: 0, bottom: store.state.viewportHeight };
  const controls = Array.from(host.closest('upmade-editor')?.querySelectorAll(EDITOR_CONTROLS) ?? []);
  // The buttons to undo and redo lie above the toolbar.
  for (const control of controls.flatMap(element => [element, ...(element.shadowRoot?.querySelectorAll('upmade-utility-panel') ?? [])])) {
    const rect = control.getBoundingClientRect();
    if (rect.width === 0 || rect.left - board.left >= right || rect.right - board.left <= left) {
      continue;
    }
    if (rect.top - board.top < board.bottom - rect.bottom) {
      rows.top = Math.max(rows.top, rect.bottom - board.top);
    } else {
      rows.bottom = Math.min(rows.bottom, rect.top - board.top);
    }
  }
  return rows;
}
