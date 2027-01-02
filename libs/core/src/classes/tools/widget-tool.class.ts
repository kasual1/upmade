import { UpmadeEventHelper } from '../../helpers/event.helper';
import type { UpmadeWidgetDefinition } from '../../interfaces/widget.interface';
import { UpmadeWidgetObject, type UpmadeWidgetCreateOptions } from '../objects/widget-object.class';
import { UpmadeBaseTool } from './base-tool.class';

/** How far the pointer has to move, in screen pixels, before a press is a drag and no longer a click. */
const DRAG_THRESHOLD = 5;

/** Smallest size a drag gives a widget that declares none, in pixels. */
const MIN_SIZE = 80;

type Point = { x: number; y: number };

interface Press {
  event: PointerEvent;
  /** Where the pointer was pressed on the board. */
  point: Point;
  definition: UpmadeWidgetDefinition;
}

/**
 * Places a widget: a click puts it around the pointer in its own size, a drag gives it the size that was dragged, but
 * never less than its minimum. Selects it and switches to the selection tool then.
 */
export class UpmadeWidgetTool extends UpmadeBaseTool {
  override toolType = 'widget' as const;

  /** The `id` of the widget to place. The first one that the insert menus offer when empty. */
  widget: string = '';

  private _press: Press | null = null;

  /** The widget on the board, once the press is a drag. */
  private _object: UpmadeWidgetObject | null = null;

  override onDeactivate(): void {
    this.cancel();
  }

  override handlePointerDown(event: PointerEvent): void {
    if (event.cancelable) {
      event.preventDefault();
    }
    if (this._core.store.state.pointers.size > 1) {
      // A second finger: the first one started a pinch.
      this.cancel();
      return;
    }
    if (event.pointerType === 'mouse' && !UpmadeEventHelper.isLeftClick(event)) {
      return;
    }
    const definition = this.findDefinition();
    if (!definition) {
      this.activateSelectionTool();
      return;
    }
    this._press = { event, point: this.toWorld(event), definition };
  }

  override handlePointerMove(event: PointerEvent): void {
    if (event.cancelable) {
      event.preventDefault();
    }
    const press = this._press;
    if (press?.event.pointerId !== event.pointerId) {
      return;
    }
    const { clientX, clientY } = press.event;
    if (this._object || Math.hypot(event.clientX - clientX, event.clientY - clientY) >= DRAG_THRESHOLD) {
      this.drag(press, this.toWorld(event));
    }
  }

  override handlePointerUp(event: PointerEvent): void {
    if (event.cancelable) {
      event.preventDefault();
    }
    const press = this._press;
    if (press?.event.pointerId !== event.pointerId) {
      return;
    }
    if (event.type === 'pointercancel') {
      this.cancel();
      return;
    }

    const dragged = this._object;
    this._press = null;
    this._object = null;
    this.finish(dragged ?? this.insertAround(press), dragged !== null);
  }

  private findDefinition(): UpmadeWidgetDefinition | undefined {
    const { widgetRegistry } = this._core;
    const registered = this.widget ? widgetRegistry.get(this.widget) : widgetRegistry.getAll().find(({ options }) => options.insertable !== false);
    return registered?.definition;
  }

  /** Scale of the new object: with a locked drawing scale it zooms with the board, otherwise it is as large on every zoom. */
  private get objectScale(): number {
    const { lockDrawingScale, scale } = this._core.store.state;
    return lockDrawingScale ? 1 : scale;
  }

  private toWorld({ clientX, clientY }: PointerEvent): Point {
    const { store } = this._core;
    const { scale, translateX, translateY } = store.state;
    return { x: (clientX - store.offsetX - translateX) / scale, y: (clientY - store.offsetY - translateY) / scale };
  }

  private drag({ point: start, definition }: Press, end: Point): void {
    const { objectScale } = this;
    const { minWidth = MIN_SIZE, minHeight = MIN_SIZE } = definition.size;
    const width = Math.max(minWidth, Math.abs(end.x - start.x) * objectScale);
    const height = Math.max(minHeight, Math.abs(end.y - start.y) * objectScale);
    // The corner where the drag started stays in place, also when the minimum is larger than what was dragged.
    const x = end.x < start.x ? start.x - width / objectScale : start.x;
    const y = end.y < start.y ? start.y - height / objectScale : start.y;

    if (this._object) {
      this._object.resize(x, y, width, height);
    } else {
      this._object = this.insert(definition, { x, y, width, height });
      this._core.store.objects.setActiveDrawingObject(this._object.id);
    }
    this._core.rerender();
  }

  private insertAround({ point, definition }: Press): UpmadeWidgetObject {
    const { objectScale } = this;
    const { width, height } = definition.size;
    return this.insert(definition, { x: point.x - width / objectScale / 2, y: point.y - height / objectScale / 2 });
  }

  private insert(definition: UpmadeWidgetDefinition, options: UpmadeWidgetCreateOptions): UpmadeWidgetObject {
    const object = UpmadeWidgetObject.create(this._core, definition, options);
    object.scale = this.objectScale;
    this._core.store.objects.insert(object);
    return object;
  }

  private finish(object: UpmadeWidgetObject, wasDragged: boolean): void {
    const { engine, objectAppearManager, store } = this._core;
    store.objects.setActiveDrawingObject(null);
    engine.emitObjectsChange();
    engine.emitObjectsAdded([object]);
    this._core.selectObjects([object]);
    if (!wasDragged) {
      // The selection frame appears with the widget, so it is never shown around one that hasn't loaded.
      const { selectionGroup } = store;
      objectAppearManager.mark(selectionGroup ? [object, selectionGroup] : [object]);
    }
    this.activateSelectionTool();
    store.objects.stopUndoCapturing();
    this._core.rerender();
  }

  /** Ends the press. What was dragged leaves the board without an undo step. */
  private cancel(): void {
    const object = this._object;
    this._press = null;
    this._object = null;
    if (object) {
      this._core.store.objects.discard(object.id);
      this._core.rerender();
    }
  }

  private activateSelectionTool(): void {
    this._core.store.setState('activeTool', this._core.toolRegistry.getTool('selection'));
  }
}
