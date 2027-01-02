import { ThemeHelper } from '../../helpers/theme.helper';
import type { UpmadeTheme } from '../../interfaces/theme.interface';
import type { UpmadeWidgetContext, UpmadeWidgetInput } from '../../interfaces/widget-protocol.interface';
import type { UpmadeCore } from '../core/core.class';
import { UpmadeWidgetFocusHandler } from '../handlers/widget-focus.handler';
import { UpmadeWidgetInputHandler } from '../handlers/widget-input.handler';
import { UpmadeWidgetError } from '../objects/widget-error.class';
import { UpmadeWidgetObject } from '../objects/widget-object.class';
import { UpmadeWidgetSession } from '../objects/widget-session.class';
import type { UpmadeObjectMap } from '../structures/object-map.structure';

/** Keeps the running widgets of the board in step with it: their data, theme, size and everything else they know. */
export class UpmadeWidgetManager {
  private readonly _inputHandler: UpmadeWidgetInputHandler;
  private readonly _focusHandler: UpmadeWidgetFocusHandler;
  private readonly _sessions = new Map<string, UpmadeWidgetSession>();
  private _map: UpmadeObjectMap<any> | null = null;
  private _stopListening: (() => void) | null = null;
  private _theme: { source: UpmadeTheme; value: UpmadeWidgetContext['theme'] } | null = null;
  private _widgetCount: { map: UpmadeObjectMap<any>; revision: number; hasWidgets: boolean } | null = null;

  private _isUpdateScheduled = false;
  private _isConnected = false;

  constructor(private readonly _core: UpmadeCore) {
    this._inputHandler = new UpmadeWidgetInputHandler(_core);
    this._focusHandler = new UpmadeWidgetFocusHandler(_core);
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
      this.watchFocus();
    }
    return session;
  }

  /** All widgets with a session. */
  get running(): UpmadeWidgetObject[] {
    const objects: unknown[] = [...this._sessions.keys()].map(id => this._map?.findById(id));
    return objects.filter(object => object instanceof UpmadeWidgetObject);
  }

  /** The object has lost its iframe. */
  detach(object: UpmadeWidgetObject): void {
    this._inputHandler.cancelDrag(object.id);
    this._sessions.get(object.id)?.detach();
  }

  /** Whether the person uses the widget: it is the only selected object, and the board isn't disabled. */
  isActive(object: UpmadeWidgetObject): boolean {
    return this.mayHaveFocus(object) && !this._core.store.isDisabled;
  }

  /** Whether the person can click into the widget. That still works while the board is disabled, for example by an open menu. */
  mayHaveFocus(object: UpmadeWidgetObject): boolean {
    const selected = this._core.store.selectionGroup?.objects;
    return object.isInteractive && selected?.length === 1 && selected[0].id === object.id;
  }

  handleInput(object: UpmadeWidgetObject, input: Partial<UpmadeWidgetInput>): void {
    this._inputHandler.handle(object, input);
  }

  handlePress(object: UpmadeWidgetObject): void {
    this._inputHandler.handlePress(object);
  }

  hasFocus(object: UpmadeWidgetObject): boolean {
    return this._focusHandler.hasFocus(object);
  }

  handleFocus(object: UpmadeWidgetObject, hasFocus: boolean): void {
    this._focusHandler.handleReport(object, hasFocus);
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
        if (!this.isActive(object)) {
          this._inputHandler.cancelDrag(id);
        }
      } else {
        this.closeSession(id);
      }
    });
  }

  /** Called when the editor is added to the page. */
  connect(): void {
    this._isConnected = true;
    this.watchFocus();
  }

  /** Stops all widgets. Called when the editor is removed from the page. */
  disconnect(): void {
    this._isConnected = false;
    this.closeAll();
    this.watchFocus();
  }

  /** Only while there are widgets, so that no other board has the work. */
  private watchFocus(): void {
    if (this._isConnected && this._sessions.size > 0) {
      this._focusHandler.start();
    } else {
      this._focusHandler.stop();
    }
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
    session?.close();
    this.watchFocus();
  }
}
