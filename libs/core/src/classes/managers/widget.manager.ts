import { ThemeHelper } from '../../helpers/theme.helper';
import type { UpmadeTheme } from '../../interfaces/theme.interface';
import type { UpmadeWidgetContext, UpmadeWidgetInput } from '../../interfaces/widget-protocol.interface';
import type { UpmadeCore } from '../core/core.class';
import { UpmadeWidgetInputHandler } from '../handlers/widget-input.handler';
import { UpmadeWidgetError } from '../objects/widget-error.class';
import { UpmadeWidgetObject } from '../objects/widget-object.class';
import { UpmadeWidgetSession } from '../objects/widget-session.class';
import type { UpmadeObjectMap } from '../structures/object-map.structure';

/** How often it is checked whether the focus has moved from one widget to another, which browsers don't report. */
const FOCUS_CHECK_INTERVAL = 100;

/** A widget that takes the focus more often than this within the time, in milliseconds, is stopped. */
const MAX_FOCUS_THEFTS = 10;
const FOCUS_THEFT_TIME = 5_000;

/**
 * Keeps the running widgets of the board in step with it: their data, theme, size and everything else they know. Also
 * makes sure that only the widget the person uses has the keyboard.
 */
export class UpmadeWidgetManager {
  private readonly _inputHandler: UpmadeWidgetInputHandler;
  private readonly _sessions = new Map<string, UpmadeWidgetSession>();
  private _map: UpmadeObjectMap<any> | null = null;
  private _stopListening: (() => void) | null = null;
  private _theme: { source: UpmadeTheme; value: UpmadeWidgetContext['theme'] } | null = null;
  private _widgetCount: { map: UpmadeObjectMap<any>; revision: number; hasWidgets: boolean } | null = null;

  private _isUpdateScheduled = false;

  private _isConnected = false;
  /** The element that has just lost the focus, until the current event has been handled. */
  private _lastFocused: HTMLElement | null = null;
  private _focusedWidgetId: string | null = null;
  private _focusTimer: ReturnType<typeof setInterval> | undefined;
  private readonly _focusThefts = new Map<string, number[]>();

  constructor(private readonly _core: UpmadeCore) {
    this._inputHandler = new UpmadeWidgetInputHandler(_core);
  }

  /** Whether there are widgets on the board. */
  get hasWidgets(): boolean {
    const map = this._core.store.objects;
    if (!map) {
      return false;
    }
    if (this._widgetCount?.map !== map || this._widgetCount.revision !== map.revision) {
      const hasWidgets = map.allObjects().some(object => object instanceof UpmadeWidgetObject);
      this._widgetCount = { map, revision: map.revision, hasWidgets };
    }
    return this._widgetCount.hasWidgets;
  }

  /** The current theme as widgets know it. The same object until the theme changes. */
  get theme(): UpmadeWidgetContext['theme'] {
    const { themeManager } = this._core;
    const source = themeManager.getThemeByName(themeManager.currentTheme);
    if (this._theme?.source !== source) {
      this._theme = { source, value: ThemeHelper.toWidgetTheme(source) };
    }
    return this._theme.value;
  }

  /**
   * A widget of the board by its object or ID. Objects are replaced by synced changes, so the current one is returned.
   * Throws an `UpmadeWidgetError` if it is no longer there.
   */
  getWidget(widget: UpmadeWidgetObject | string): UpmadeWidgetObject {
    const id = typeof widget === 'string' ? widget : widget.id;
    const object = this._core.store.objects?.findById(id);
    if (object instanceof UpmadeWidgetObject) {
      return object;
    }
    throw new UpmadeWidgetError({ code: 'gone', message: `There is no widget "${id}" on the board.` });
  }

  /** The running widget of an object. Created with the first call and kept until the object is removed. */
  getSession(object: UpmadeWidgetObject): UpmadeWidgetSession {
    this.followMap();
    let session = this._sessions.get(object.id);
    if (!session) {
      session = new UpmadeWidgetSession(this._core, this._map!, object.id);
      this._sessions.set(object.id, session);
    }
    return session;
  }

  /** The object has lost its iframe. */
  detach(object: UpmadeWidgetObject): void {
    this._inputHandler.cancelDrag(object.id);
    this._sessions.get(object.id)?.detach();
  }

  /** Whether the person uses the widget: it is the only selected object, and the board isn't disabled. */
  isActive(object: UpmadeWidgetObject): boolean {
    const selected = this._core.store.selectionGroup?.objectIds;
    return object.isInteractive && !this._core.store.isDisabled && selected?.length === 1 && selected[0] === object.id;
  }

  handleInput(object: UpmadeWidgetObject, input: Partial<UpmadeWidgetInput>): void {
    this._inputHandler.handle(object, input);
  }

  /** Tells all running widgets what has changed around them. Called after every render. */
  update(): void {
    if (this._sessions.size === 0) {
      return;
    }
    this.followMap();
    this._sessions.forEach((session, id) => {
      const object = this._map!.findById(id);
      if (object instanceof UpmadeWidgetObject) {
        session.update(object);
      } else {
        this.closeSession(id);
      }
    });
  }

  /** Starts to watch the focus. Called when the editor is added to the page. */
  connect(): void {
    if (this._isConnected) {
      return;
    }
    this._isConnected = true;
    window.addEventListener('focusout', this.handleFocusOut, true);
    window.addEventListener('blur', this.handleWindowBlur);
  }

  /** Stops all widgets. Called when the editor is removed from the page. */
  disconnect(): void {
    this._isConnected = false;
    window.removeEventListener('focusout', this.handleFocusOut, true);
    window.removeEventListener('blur', this.handleWindowBlur);
    clearInterval(this._focusTimer);
    this._focusTimer = undefined;
    this._focusedWidgetId = null;
    this.closeAll();
  }

  /** Listens to the data of the board that is open. The widgets of another one are closed. */
  private followMap(): void {
    const map = this._core.store.objects as UpmadeObjectMap<any>;
    if (map === this._map) {
      return;
    }
    this.closeAll();
    this._map = map;
    this._stopListening = map.onWidgetDataChange(event => {
      this._sessions.get(event.objectId)?.handleDataChange(event);
      this.scheduleUpdate();
    });
  }

  /** What can be undone changes with the data, and not every change of data is followed by a render. */
  private scheduleUpdate(): void {
    if (!this._isUpdateScheduled) {
      this._isUpdateScheduled = true;
      queueMicrotask(() => {
        this._isUpdateScheduled = false;
        this.update();
      });
    }
  }

  private closeAll(): void {
    [...this._sessions.keys()].forEach(id => this.closeSession(id));
    this._stopListening?.();
    this._stopListening = null;
    this._map = null;
  }

  private closeSession(id: string): void {
    const session = this._sessions.get(id);
    this._sessions.delete(id);
    this._focusThefts.delete(id);
    session?.close();
  }

  private readonly handleFocusOut = (event: FocusEvent): void => {
    const [element] = event.composedPath();
    this._lastFocused = element instanceof HTMLElement ? element : null;
    setTimeout(() => (this._lastFocused = null));
  };

  /** The window loses the focus to an iframe, or to another window. */
  private readonly handleWindowBlur = (): void => {
    const previous = this._lastFocused;
    // The iframe is the active element only once the event has been handled.
    setTimeout(() => {
      this._focusedWidgetId = null;
      this.checkFocus(previous);
    });
  };

  /**
   * Takes the focus back from a widget the person doesn't use, which could otherwise read what they type, and gives it
   * to the element or widget that had it.
   */
  private checkFocus(previous: HTMLElement | null): void {
    const widget = this.findFocusedWidget();
    if (!widget) {
      clearInterval(this._focusTimer);
      this._focusTimer = undefined;
      return;
    }
    this._focusTimer ??= setInterval(() => this.checkFocus(null), FOCUS_CHECK_INTERVAL);
    if (this.isActive(widget)) {
      this._focusedWidgetId = widget.id;
      return;
    }

    widget.elementRef.blur();
    const previousWidget = this._focusedWidgetId === null ? undefined : this._map?.findById(this._focusedWidgetId);
    const target = previous ?? (previousWidget instanceof UpmadeWidgetObject && this.isActive(previousWidget) ? previousWidget.elementRef : null);
    target?.focus({ preventScroll: true });
    this.countFocusTheft(widget);
  }

  private findFocusedWidget(): UpmadeWidgetObject | null {
    const focused = this._core.engine.host?.shadowRoot?.activeElement;
    if (focused?.tagName !== 'IFRAME') {
      return null;
    }
    for (const id of this._sessions.keys()) {
      const object = this._map?.findById(id);
      if (object instanceof UpmadeWidgetObject && object.elementRef === focused) {
        return object;
      }
    }
    return null;
  }

  private countFocusTheft({ id }: UpmadeWidgetObject): void {
    const now = performance.now();
    const thefts = (this._focusThefts.get(id) ?? []).filter(time => now - time < FOCUS_THEFT_TIME);
    thefts.push(now);
    this._focusThefts.set(id, thefts);
    if (thefts.length > MAX_FOCUS_THEFTS) {
      this._focusThefts.delete(id);
      this._sessions.get(id)?.stop('it kept taking the keyboard focus');
    }
  }
}
