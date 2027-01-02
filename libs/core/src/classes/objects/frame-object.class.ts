import { UpmadeEmbeddedObject } from '../../interfaces/embedded-object.interface';
import { UpmadeBaseObject } from './base-object.class';

/**
 * Iframes that have loaded their first document. Kept per element, so the state is never serialized and stays with
 * the iframe when a synced update hands it to the object that replaces this one (see `adoptTransientStateFrom`).
 */
const loadedIframes = new WeakSet<HTMLIFrameElement>();

/** The `documentKey` of the page each iframe was given last. Kept per element, like `loadedIframes`. */
const documentKeys = new WeakMap<HTMLIFrameElement, string>();

/**
 * Base class of objects that show a page in a sandboxed iframe. It gives the page to the iframe, tells whether the page
 * has loaded, lets pointer events through while the object is interactive, and hands the iframe over when a synced
 * update replaces the object, so its page isn't loaded again.
 *
 * Subclasses define the page (`buildDocument`, `documentKey`) and how they communicate with it (`onIframeAttached`,
 * `onIframeDetached`).
 */
export abstract class UpmadeFrameObject extends UpmadeBaseObject<HTMLIFrameElement> implements UpmadeEmbeddedObject {
  /** The iframe's `title`, which names it for assistive technology. */
  abstract title: string;
  /** Corner radius: pixels, or any CSS `border-radius`, overriding the theme's. `undefined` uses the theme's. */
  borderRadius?: number | string;
  /** CSS `box-shadow` of this object, overriding the theme's. `undefined` uses the theme's, `'none'` removes it. */
  boxShadow?: string;

  /** The iframe's `sandbox` attribute. */
  get sandboxAttribute(): string {
    return 'allow-scripts';
  }

  /**
   * Whether the mounted iframe has loaded its first document. Until then the engine keeps the object invisible, so
   * it fades in with its content instead of showing an empty frame first.
   */
  get isDocumentLoaded(): boolean {
    return this.isMounted && loadedIframes.has(this.elementRef);
  }

  /** Identifies the page, including its sandbox: the same key means that the page would be built in the same way. */
  protected abstract get documentKey(): string;

  /** Whether an iframe that still shows this object's page keeps it when the object is mounted again. */
  protected get keepsDocumentOnRemount(): boolean {
    return true;
  }

  /** Builds the HTML of the page. */
  protected abstract buildDocument(): string;

  override mount(iframe: HTMLIFrameElement): void {
    if (this.isMounted && this.elementRef === iframe) {
      return;
    }

    if (this.isMounted) {
      this.unmount();
    }

    this.elementRef = iframe;
    this.isMounted = true;
    iframe.title = this.title;
    iframe.setAttribute('sandbox', this.sandboxAttribute);
    iframe.style.pointerEvents = this.isInteractive ? 'auto' : 'none';
    this.onIframeAttached();

    if (!loadedIframes.has(iframe)) {
      // Listens only from here on, so the blank document a new iframe starts with doesn't count.
      iframe.addEventListener('load', () => {
        loadedIframes.add(iframe);
        this._core?.rerender();
      }, { once: true });
    }

    if (!this.keepsDocumentOnRemount || documentKeys.get(iframe) !== this.documentKey) {
      this.loadDocument();
    }
  }

  unmount(): void {
    if (!this.isMounted) {
      return;
    }

    this.onIframeDetached();
    this.isMounted = false;
    this._elementRef = null as unknown as HTMLIFrameElement;
  }

  setIsInteractive(isInteractive: boolean): void {
    this.isInteractive = isInteractive;

    if (this.isMounted && this.elementRef) {
      this.elementRef.style.pointerEvents = isInteractive ? 'auto' : 'none';
      if (!isInteractive) {
        this.elementRef.blur();
      }
    }
  }

  hasFocusedInputElement(): boolean {
    if (!this.isInteractive || !this.isMounted) {
      return false;
    }
    // For an iframe inside a shadow root, the document only knows the element that hosts the root.
    const root = this.elementRef.getRootNode?.() as Partial<ShadowRoot> | undefined;
    return (root?.host ? root : document).activeElement === this.elementRef;
  }

  getEmbeddedContentRoots(): HTMLElement[] {
    return this.isMounted && this.elementRef instanceof HTMLElement && this.elementRef.tagName === 'IFRAME' ? [this.elementRef] : [];
  }

  override deserialize<T>(object: Record<string, unknown>): T {
    super.deserialize<UpmadeFrameObject>(object);
    this.borderRadius = (typeof object.borderRadius === 'number' || typeof object.borderRadius === 'string') ? object.borderRadius : undefined;
    this.boxShadow = typeof object.boxShadow === 'string' ? object.boxShadow : undefined;
    return this as unknown as T;
  }

  override copy(): UpmadeFrameObject {
    const copiedObject = super.copy() as UpmadeFrameObject;
    copiedObject._elementRef = null as unknown as HTMLIFrameElement;
    return copiedObject;
  }

  override clone(): UpmadeFrameObject {
    const clonedObject = super.clone() as UpmadeFrameObject;
    clonedObject.isMounted = false;
    clonedObject._elementRef = null as unknown as HTMLIFrameElement;
    return clonedObject;
  }

  override adoptTransientStateFrom(previous: UpmadeBaseObject<any>): void {
    if (!(previous instanceof UpmadeFrameObject)) {
      return;
    }

    this.isInteractive = previous.isInteractive;
    this.isSelected = previous.isSelected;
    this.isHovered = previous.isHovered;

    if (!previous.isMounted || !(previous.elementRef instanceof HTMLElement) || previous.elementRef.tagName !== 'IFRAME') {
      return;
    }

    const iframe = previous.elementRef;
    previous.onIframeDetached();
    previous.isMounted = false;
    previous._elementRef = null as unknown as HTMLIFrameElement;

    this._elementRef = iframe;
    this.isMounted = true;
    iframe.style.pointerEvents = this.isInteractive ? 'auto' : 'none';
    this.onIframeAttached();

    // The page was built from the previous instance, and an iframe stays mounted while it is outside the viewport, so
    // a synced update (e.g. by a collaborator, or undo) that changes the page must load it again.
    if (this.documentKey !== previous.documentKey) {
      iframe.setAttribute('sandbox', this.sandboxAttribute);
      this.loadDocument();
    }
  }

  /** Called when the object gets its iframe, by mounting or from the instance it replaces, before its page loads. */
  protected onIframeAttached(): void {}

  /** Called before the object loses its iframe, by unmounting or to the instance that replaces it. */
  protected onIframeDetached(): void {}

  /** Loads the page into the mounted iframe, replacing the one it shows. */
  protected loadDocument(): void {
    this.elementRef.srcdoc = this.buildDocument();
    documentKeys.set(this.elementRef, this.documentKey);
  }
}
