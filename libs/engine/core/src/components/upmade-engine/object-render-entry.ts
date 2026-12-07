import { UpmadeBaseObject, UpmadeColorHelper, UpmadeCore, UpmadeIframeObject, UpmadeImage, UpmadeShape, UpmadeText } from '@upmade/core';

// The mounts whose repeated calls are known to do nothing (or only what the checks below repeat); any other mount (a
// subclass's override, an app's object) is called on every render, as before.
const BASE_MOUNT = UpmadeBaseObject.prototype.mount;
const SHAPE_MOUNT = UpmadeShape.prototype.mount;
const SHAPE_MOUNT_TEXT_EDITOR = UpmadeShape.prototype.mountTextEditor;
const TEXT_MOUNT = UpmadeText.prototype.mount;
const IFRAME_MOUNT = UpmadeIframeObject.prototype.mount;

/** Images are never dragged natively. One handler for all of them, so their listener isn't swapped on every render. */
export const preventDefaultHandler = (event: Event): void => event.preventDefault();

/** What the per-object render entries need from the engine. */
export interface UpmadeObjectRenderContext {
  readonly core: UpmadeCore;
  /** Changes whenever something outside the objects may have changed how texts lay out (theme, host styles, fonts). */
  readonly layoutEpoch: number;
  /** `UpmadeFontRegistry.resolveCssFontFamily`, memoized for the current render. */
  resolveCssFontFamily(fontFamily: string): string;
}

/** What a text's last measurement (`adjustSizeOnInput`) was based on. */
interface UpmadeTextMeasure {
  element: Element;
  doc: unknown;
  font: string;
  fontSize: number;
  initialWidth: number;
  initialHeight: number;
  scaleFactor: number;
  width: number;
  height: number;
  epoch: number;
}

/**
 * The callbacks of one rendered object, stable across renders so Stencil neither swaps listeners nor calls refs again
 * for an unchanged element, and the per-render work those refs used to do, done only when something changed.
 *
 * An entry belongs to one object instance: an object replaced by a new instance (same id) gets a new entry, so its
 * callbacks change identity and Stencil calls them again, as before.
 */
export class UpmadeObjectRenderEntry {
  /** The element passed to `object.mount` (the object's content element). */
  private mainEl: Element | null = null;
  /** A shape's text editor container. */
  private editorEl: HTMLDivElement | null = null;
  /** A text's or shape's caret layer. */
  private caretEl: HTMLElement | null = null;
  /** An image's loading placeholder. */
  private placeholderEl: HTMLElement | null = null;

  // The text style the last mount wrote: on a text's element (`mount`) and on a shape's editor (`mountTextEditor`).
  private textStyleEl: Element | null = null;
  private textFont?: string;
  private textFontSize?: number;
  private textColor?: string;
  private editorStyleEl: Element | null = null;
  private editorFont?: string;
  private editorFontSize?: number;
  private editorColor?: string;

  private textMeasure: UpmadeTextMeasure | null = null;
  private textMeasureToken = 0;

  // The content vnode rendered last (see `cachedContent`) and the values it was built from.
  private contentVNode: unknown = null;
  private contentValues: unknown[] | null = null;
  // The wrapper style rendered last (see `wrapperStyle`) and the values it was built from.
  private _wrapperStyle: Record<string, string> | null = null;
  private wrapperRadius: string | undefined;
  private wrapperAppearIndex: string | undefined;
  private wrapperTransform: string | undefined;
  private wrapperZIndex = '';
  private wrapperPointerEvents = '';
  private wrapperHidden = false;

  private _onPointerDown?: (event: PointerEvent) => void;
  private _onPointerMove?: (event: PointerEvent) => void;
  private _onPointerUp?: (event: PointerEvent) => void;

  constructor(
    readonly object: UpmadeBaseObject<any>,
    private readonly ctx: UpmadeObjectRenderContext,
  ) {}

  /** Ref of the element the object mounts to. */
  readonly mainRef = (element?: Element | null): void => {
    this.mainEl = element ?? null;
    if (element) {
      this.syncMain(element);
    }
  };

  /** Ref of a shape's text editor container. */
  readonly editorRef = (element?: HTMLDivElement | null): void => {
    this.editorEl = element ?? null;
    if (element) {
      this.syncEditor(element);
    }
  };

  /** Ref of a text's or shape's caret layer. The caret manager wants it on every render (see `sync`). */
  readonly caretRef = (element?: HTMLElement | null): void => {
    this.caretEl = element ?? null;
    this.ctx.core.textCaretManager.mountLayer(this.object as any, element);
  };

  /** Ref of an image's loading placeholder: loads the image, also when the placeholder goes away. */
  readonly placeholderRef = (element?: HTMLElement | null): void => {
    this.placeholderEl = element ?? null;
    (this.object as UpmadeImage).ensureLoaded();
  };

  get onPointerDown(): (event: PointerEvent) => void {
    return (this._onPointerDown ??= event => (this.object as any).handlePointerDown(event));
  }

  get onPointerMove(): (event: PointerEvent) => void {
    return (this._onPointerMove ??= event => (this.object as any).handlePointerMove(event));
  }

  get onPointerUp(): (event: PointerEvent) => void {
    return (this._onPointerUp ??= event => (this.object as any).handlePointerUp(event));
  }

  /**
   * The content vnode rendered last for this object if it was built from exactly these values (the vnode is a pure
   * function of them), so Stencil patches the same vnode against itself, which changes nothing in the DOM (every
   * attribute and style compares identical, refs and listeners are the same functions). Null otherwise, and `values`
   * become the values of the vnode passed to `setContent` next.
   */
  cachedContent<T>(values: unknown[]): T | null {
    const previous = this.contentValues;
    if (previous && this.contentVNode && previous.length === values.length) {
      let i = 0;
      while (i < values.length && previous[i] === values[i]) {
        i++;
      }
      if (i === values.length) {
        return this.contentVNode as T;
      }
    }
    this.contentValues = values;
    this.contentVNode = null;
    return null;
  }

  setContent<T>(vnode: T): T {
    this.contentVNode = vnode;
    return vnode;
  }

  /** The object wrapper's style; the same object as last render when its values are the same, so Stencil skips it. */
  wrapperStyle(radius: string | undefined, appearIndex: string | undefined, transform: string | undefined, zIndex: string, pointerEvents: string, hidden: boolean): Record<string, string> {
    const cached = this._wrapperStyle;
    if (
      cached &&
      this.wrapperRadius === radius &&
      this.wrapperAppearIndex === appearIndex &&
      this.wrapperTransform === transform &&
      this.wrapperZIndex === zIndex &&
      this.wrapperPointerEvents === pointerEvents &&
      this.wrapperHidden === hidden
    ) {
      return cached;
    }
    const style: Record<string, string> = {};
    // The radius of a card object (iframe, dynamic object, image), for its wrapper, its content and its loading
    // placeholder; without its own, the theme's applies (`.object--iframe`, ...). Left out when unset, so the variable
    // is removed rather than set to an empty value.
    if (radius !== undefined) {
      style['--upmade-content-border-radius'] = radius;
    }
    if (appearIndex !== undefined) {
      // Its place in its batch, which delays its appear animation (`.object--appearing`).
      style['--upmade-object-appear-index'] = appearIndex;
    }
    style.transform = transform as string;
    style.transformOrigin = 'top left';
    style.position = 'absolute';
    style.zIndex = zIndex;
    style.pointerEvents = pointerEvents;
    if (hidden) {
      // Kept mounted, so the content keeps loading underneath the group's placeholder.
      style.visibility = 'hidden';
    }
    this._wrapperStyle = style;
    this.wrapperRadius = radius;
    this.wrapperAppearIndex = appearIndex;
    this.wrapperTransform = transform;
    this.wrapperZIndex = zIndex;
    this.wrapperPointerEvents = pointerEvents;
    this.wrapperHidden = hidden;
    return style;
  }

  /**
   * Called once per render, after the patch, for every rendered object whose elements were already there: does what
   * their refs did when they were called on every render, in the same (document) order, skipping what would change
   * nothing. Elements created in this render get theirs from the refs Stencil calls for them.
   */
  sync(): void {
    if (this.mainEl) {
      this.syncMain(this.mainEl);
    }
    if (this.placeholderEl) {
      (this.object as UpmadeImage).ensureLoaded();
    }
    if (this.editorEl) {
      this.syncEditor(this.editorEl);
    }
    if (this.caretEl) {
      this.ctx.core.textCaretManager.mountLayer(this.object as any, this.caretEl);
    }
  }

  private syncMain(element: Element): void {
    const object = this.object;
    if (object instanceof UpmadeText) {
      this.syncText(object, element as HTMLDivElement);
      return;
    }

    const mount = object.mount;
    if (mount === BASE_MOUNT) {
      // Mounts once; later calls return at once.
      if (object.isMounted) {
        return;
      }
    } else if (mount === SHAPE_MOUNT || mount === IFRAME_MOUNT) {
      // Mounted to this element already: the call would return or set the same values again.
      if (object.isMounted && object.elementRef === element) {
        return;
      }
    }
    // Images (load on every call) and dynamic objects (apply their interactive state on every call) are always called.
    object.mount(element as any);
  }

  /**
   * A text's mount writes its font, size and color and (unless the view is zooming or panning) measures the text in the
   * next frame. Skipped when it would write the same values and a measurement would find the same size: nothing its
   * layout depends on changed since the last measurement.
   */
  private syncText(object: UpmadeText, element: HTMLDivElement): void {
    if (object.mount !== TEXT_MOUNT) {
      object.mount(element);
      return;
    }

    const state = this.ctx.core.store.state;
    const font = this.ctx.resolveCssFontFamily(object.fontFamily);
    // Written as `${fontSize}pt`.
    const fontSize = object.fontSize;
    const color = UpmadeColorHelper.resolveThemeColor(object.fontColor, this.ctx.core.themeManager?.currentTheme);
    const isAttached = object.isMounted && object.elementRef === element && object.editor?.dom.parentElement === element;
    const measures = !state.isScaling && !state.isPanning;

    if (
      isAttached &&
      this.textStyleEl === element &&
      this.textFont === font &&
      this.textFontSize === fontSize &&
      this.textColor === color &&
      (!measures || this.isTextMeasureCurrent(object, element, font, fontSize))
    ) {
      return;
    }

    // The mount does nothing for a text out of the viewport.
    if (!object.isInViewport()) {
      return;
    }

    object.mount(element);
    this.textStyleEl = element;
    this.textFont = font;
    this.textFontSize = fontSize;
    this.textColor = color;

    if (!isAttached || measures) {
      this.recordTextMeasure(object, element, font, fontSize);
    }
  }

  private isTextMeasureCurrent(object: UpmadeText, element: Element, font: string, fontSize: number): boolean {
    const measure = this.textMeasure;
    return (
      !!measure &&
      measure.element === element &&
      measure.doc === object.editor?.state.doc &&
      measure.font === font &&
      measure.fontSize === fontSize &&
      measure.initialWidth === object.initialWidth &&
      measure.initialHeight === object.initialHeight &&
      measure.scaleFactor === object.scaleFactor &&
      measure.width === object.width &&
      measure.height === object.height &&
      measure.epoch === this.ctx.layoutEpoch
    );
  }

  /** The mount just scheduled a measurement for the next frame: notes, right after it, what it was based on. */
  private recordTextMeasure(object: UpmadeText, element: HTMLDivElement, font: string, fontSize: number): void {
    this.textMeasure = null;
    const token = ++this.textMeasureToken;
    // The min size the element was just patched with (what it is measured with).
    const initialWidth = object.initialWidth;
    const initialHeight = object.initialHeight;
    requestAnimationFrame(() => {
      // A later mount scheduled another measurement, or this one measured nothing (not laid out): measure again.
      if (token !== this.textMeasureToken || !(element.scrollWidth > 0)) {
        return;
      }
      this.textMeasure = {
        element,
        doc: object.editor?.state.doc,
        font,
        fontSize,
        initialWidth,
        initialHeight,
        scaleFactor: object.scaleFactor,
        width: object.width,
        height: object.height,
        epoch: this.ctx.layoutEpoch,
      };
    });
  }

  /** A shape's `mountTextEditor` writes the text style on every call; skipped when it would write the same values. */
  private syncEditor(element: HTMLDivElement): void {
    const object = this.object as UpmadeShape;
    if (object.mountTextEditor !== SHAPE_MOUNT_TEXT_EDITOR) {
      object.mountTextEditor(element);
      return;
    }

    const font = object.fontFamily;
    // Written as `${fontSize}pt`.
    const fontSize = object.fontSize;
    const color = UpmadeColorHelper.resolveThemeColor(object.fontColor, this.ctx.core.themeManager?.currentTheme);
    if (
      this.editorStyleEl === element &&
      object.editor?.dom.parentElement === element &&
      this.editorFont === font &&
      this.editorFontSize === fontSize &&
      this.editorColor === color
    ) {
      return;
    }

    object.mountTextEditor(element);
    this.editorStyleEl = element;
    this.editorFont = font;
    this.editorFontSize = fontSize;
    this.editorColor = color;
  }
}
