import type { UpmadeWidgetInput } from '../../interfaces/widget-protocol.interface';
import { UpmadeMathHelper } from '../../helpers/math.helper';
import type { UpmadeCore } from '../core/core.class';
import type { UpmadeWidgetObject } from '../objects/widget-object.class';
import { UpmadeBaseHandler } from './base.handler';
import { UpmadeMoveHandler } from './move.handler';

/** Longest distance of one wheel event, in pixels. */
const MAX_WHEEL_DELTA = 2_000;

/** The pointer of drags inside a widget. Browsers never use negative IDs. */
const WIDGET_POINTER_ID = -100;

/**
 * Runs the input that widgets send because browsers don't pass it on from an iframe. Only the one selected widget is
 * heard, so that no other can move the board or undo anything.
 */
export class UpmadeWidgetInputHandler extends UpmadeBaseHandler {
  private readonly _moveHandler: UpmadeMoveHandler;
  /** The widget that is being dragged from inside. */
  private _draggedId: string | null = null;

  constructor(core: UpmadeCore) {
    super(core);
    this._moveHandler = new UpmadeMoveHandler(core);
  }

  handle(object: UpmadeWidgetObject, input: Partial<Record<string, unknown>> & { type?: UpmadeWidgetInput['type'] }): void {
    if (!this._core.widgetManager.isActive(object)) {
      this.cancelDrag(object.id);
      return;
    }

    switch (input.type) {
      case 'leave':
      case 'undo':
      case 'redo':
        if (this._core.widgetManager.hasFocus(object)) {
          this.handleKey(input.type);
        }
        break;
      case 'zoom':
      case 'pan':
        this.handleWheel(object, input.type === 'zoom', input);
        break;
      case 'menu':
        this.handleMenu(object, input);
        break;
      case 'move':
        this.handleMove(object, input);
        break;
    }
  }

  /** Closes the menus of the board and the editor, as a press anywhere else does. An open menu disables the board. */
  handlePress(object: UpmadeWidgetObject): void {
    if (!object.isInteractive) {
      return;
    }
    if (this._core.store.state.isContextMenuVisible) {
      void this._core.engine.hideContextMenu();
    }
    window.dispatchEvent(new CustomEvent('upmade-dismiss-menus'));
    document.dispatchEvent(new CustomEvent('upmadeTooltipCloseAll'));
  }

  /** Ends a drag that started inside the widget, because nothing more will come from it. */
  cancelDrag(objectId: string): void {
    if (this._draggedId === objectId) {
      this._draggedId = null;
      this._moveHandler.cancelPendingDrag();
    }
  }

  private handleKey(type: 'leave' | 'undo' | 'redo'): void {
    if (type === 'leave') {
      this._core.clearSelection();
    } else {
      this._core[type]();
    }
    this._core.rerender();
  }

  /** As an event on the iframe, so that the settings for panning and zooming apply as everywhere else. */
  private handleWheel(object: UpmadeWidgetObject, isZoom: boolean, { x, y, deltaX, deltaY }: Record<string, unknown>): void {
    const readDelta = (value: unknown): number => (UpmadeMathHelper.isFiniteNumber(value) ? Math.min(MAX_WHEEL_DELTA, Math.max(-MAX_WHEEL_DELTA, value)) : 0);
    object.elementRef.dispatchEvent(
      new WheelEvent('wheel', {
        ...this.toClientPoint(object.elementRef, x, y),
        bubbles: true,
        composed: true,
        cancelable: true,
        ctrlKey: isZoom,
        deltaX: isZoom ? 0 : readDelta(deltaX),
        deltaY: readDelta(deltaY),
      }),
    );
  }

  private handleMenu(object: UpmadeWidgetObject, { x, y }: Record<string, unknown>): void {
    object.elementRef.dispatchEvent(
      new MouseEvent('contextmenu', { ...this.toClientPoint(object.elementRef, x, y), bubbles: true, composed: true, cancelable: true, button: 2 }),
    );
  }

  /** Moves the widget as its titlebar does. Only distances count, so the coordinates of the screen are good enough. */
  private handleMove(object: UpmadeWidgetObject, { phase, screenX, screenY }: Record<string, unknown>): void {
    const isDragged = this._draggedId === object.id;
    if (phase === 'end' && isDragged) {
      this._draggedId = null;
      this._moveHandler.handlePointerUp(this.createPointer(0, 0));
    } else if (!UpmadeMathHelper.isFiniteNumber(screenX) || !UpmadeMathHelper.isFiniteNumber(screenY)) {
      return;
    } else if (phase === 'start') {
      this._draggedId = object.id;
      this._moveHandler.handlePointerDown(this.createPointer(screenX, screenY));
    } else if (phase === 'move' && isDragged) {
      this._moveHandler.handlePointerMove(this.createPointer(screenX, screenY));
    }
    this._core.rerender();
  }

  private createPointer(clientX: number, clientY: number): PointerEvent {
    return { pointerType: 'mouse', pointerId: WIDGET_POINTER_ID, button: 0, clientX, clientY, shiftKey: false, ctrlKey: false } as PointerEvent;
  }

  /** From the widget's own pixels to those of the window, never outside the widget. Its center if there is no point. */
  private toClientPoint(iframe: HTMLIFrameElement, x: unknown, y: unknown): { clientX: number; clientY: number } {
    const { left, top, width, height } = iframe.getBoundingClientRect();
    const project = (value: unknown, size: number, drawnSize: number): number => {
      const position = UpmadeMathHelper.isFiniteNumber(value) && size > 0 ? value / size : 0.5;
      return Math.min(1, Math.max(0, position)) * drawnSize;
    };
    return { clientX: left + project(x, iframe.offsetWidth, width), clientY: top + project(y, iframe.offsetHeight, height) };
  }
}
