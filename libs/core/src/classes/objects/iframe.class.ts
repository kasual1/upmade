import { UpmadeMathHelper } from '../../helpers/math.helper';
import {
  UpmadeElementAwareObject,
  UpmadeObjectElementHighlight,
  UpmadeObjectElementInfo,
  UpmadeObjectElementInteraction,
  UpmadeObjectElementInteractionOptions,
  UpmadeObjectElementInteractionResult,
  UpmadeObjectElementQueryOptions,
  UpmadeObjectElementPickingOptions,
  UpmadeObjectElementRect,
} from '../../interfaces/object-element.interface';
import { UpmadePoint } from '../../interfaces/point.interface';
import { UpmadeCore } from '../core/core.class';
import { UpmadeBaseObject } from './base-object.class';
import { UpmadeFrameObject } from './frame-object.class';
import { UpmadeIframeElementBridge, UpmadeIframeElementBridgeOwner } from './iframe-element-bridge.class';
import { createIframeElementBridgeScript, IFRAME_ELEMENT_PICKING_CSS } from './iframe-element-bridge.script';
import { LEGACY_CONTENT_CSS_VARIABLES, LEGACY_IFRAME_GLOBALS, LEGACY_IFRAME_STATE_EVENTS } from '../../migrations/legacy-brand';

/** Legacy CSS custom properties that content saved under a former name may use, mapped to the current ones. */
const LEGACY_IFRAME_CSS_VARIABLES = Object.entries(LEGACY_CONTENT_CSS_VARIABLES)
  .map(([legacyName, name]) => `${legacyName}: var(${name});`)
  .join(' ');
/** Deprecated globals that content saved under a former name may use, aliasing `globalThis.upmade`. */
const LEGACY_IFRAME_GLOBAL_ALIASES = LEGACY_IFRAME_GLOBALS.map(name => `globalThis.${name} = upmade;`).join(' ');
/** Deprecated state events that content saved under a former name may listen to, dispatched with the current one. */
const LEGACY_IFRAME_STATE_EVENT_DISPATCHES = LEGACY_IFRAME_STATE_EVENTS.map(
  type => `globalThis.dispatchEvent(new CustomEvent('${type}', { detail: upmade.state }));`,
).join(' ');
const IFRAME_STATE_MESSAGE = 'upmade-iframe-state';
const IFRAME_PARENT_STATE_MESSAGE = 'upmade-iframe-parent-state';
const IFRAME_POINTER_MESSAGE = 'upmade-iframe-pointer';
const IFRAME_CONTEXT_MENU_MESSAGE = 'upmade-iframe-contextmenu';

const SUPPORTED_SANDBOX_TOKENS = new Set([
  'allow-downloads',
  'allow-forms',
  'allow-modals',
  'allow-orientation-lock',
  'allow-pointer-lock',
  'allow-popups',
  'allow-popups-to-escape-sandbox',
  'allow-presentation',
  'allow-same-origin',
  'allow-scripts',
  'allow-top-navigation-by-user-activation',
]);

export interface UpmadeIframeContent {
  html: string;
  css: string;
  script: string;
}

export interface UpmadeIframeObjectConfig extends Partial<UpmadeIframeContent> {
  /** User-facing name, shown as the title of the object's titlebar. */
  name?: string;
  content?: Partial<UpmadeIframeContent>;
  /** Whether the engine's loading placeholder is drawn over the object, see `UpmadeBaseObject.setLoading()`. */
  isLoading?: boolean;
  state?: Record<string, unknown>;
  title?: string;
  sandbox?: string[];
  /**
   * A content security policy for the iframe's document, e.g. `"default-src 'none'; script-src 'unsafe-inline'"`
   * to keep its code off the network. None by default.
   */
  contentSecurityPolicy?: string;
  translateX?: number;
  translateY?: number;
  rotation?: number;
  scale?: number;
  width?: number;
  height?: number;
  borderRadius?: number | string;
  boxShadow?: string;
}

export interface UpmadeIframeObjectLifecycleContext {
  object: UpmadeIframeObject;
  iframe: HTMLIFrameElement | null;
  state: Record<string, unknown>;
}

interface UpmadeIframePointerMessage {
  type: typeof IFRAME_POINTER_MESSAGE;
  eventType: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel';
  pointerId: number;
  pointerType: string;
  clientX: number;
  clientY: number;
  screenX: number;
  screenY: number;
  button: number;
  buttons: number;
  shiftKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  metaKey: boolean;
}

interface UpmadeIframePointerBridgeStart {
  pointerId: number;
  clientX: number;
  clientY: number;
  screenX: number;
  screenY: number;
}

interface UpmadeIframeContextMenuMessage {
  type: typeof IFRAME_CONTEXT_MENU_MESSAGE;
  clientX: number;
  clientY: number;
  button: number;
  shiftKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  metaKey: boolean;
}

const iframePointerBridgeStarts = new WeakMap<HTMLIFrameElement, UpmadeIframePointerBridgeStart>();

/**
 * Element bridges are transient: kept outside the instances so they are never serialized, cloned or copied,
 * and handed to the instance that replaces an object after a synced update (see `adoptTransientStateFrom`).
 */
const iframeElementBridges = new WeakMap<UpmadeIframeObject, UpmadeIframeElementBridge>();

/**
 * Iframes whose state was changed by the host while their document loaded, so the page may have missed it. They get
 * it once the page is ready. Kept per element, so it stays with the iframe when another instance takes it over.
 */
const iframesWithMissedState = new WeakSet<HTMLIFrameElement>();

export class UpmadeIframeObject extends UpmadeFrameObject implements UpmadeElementAwareObject {
  override __class__: string = 'UpmadeIframeObject';

  content: UpmadeIframeContent = { html: '', css: '', script: '' };
  state: Record<string, unknown> = {};
  title: string = 'Embedded content';
  sandbox: string[] = ['allow-scripts'];
  /** The content security policy of the iframe's document, if any. */
  contentSecurityPolicy?: string;

  get html(): string { return this.content.html; }
  set html(value: string) { this.content = { ...this.content, html: value }; }

  get css(): string { return this.content.css; }
  set css(value: string) { this.content = { ...this.content, css: value }; }

  get script(): string { return this.content.script; }
  set script(value: string) { this.content = { ...this.content, script: value }; }

  private messageListener: ((event: MessageEvent<unknown>) => void) | null = null;

  constructor(config?: UpmadeIframeObjectConfig) {
    super();
    this.name = config?.name;
    this.content = {
      html: config?.content?.html ?? config?.html ?? '',
      css: config?.content?.css ?? config?.css ?? '',
      script: config?.content?.script ?? config?.script ?? '',
    };
    this.isLoading = config?.isLoading ?? false;
    this.state = structuredClone(config?.state ?? {});
    this.title = config?.title ?? 'Embedded content';
    this.sandbox = this.normalizeSandbox(config?.sandbox);
    this.contentSecurityPolicy = config?.contentSecurityPolicy || undefined;
    this.borderRadius = config?.borderRadius;
    this.boxShadow = config?.boxShadow;
    this.translateX = config?.translateX ?? 0;
    this.translateY = config?.translateY ?? 0;
    this.rotation = UpmadeMathHelper.degreesToRadians(config?.rotation ?? 0);
    this.scale = config?.scale ?? 1;
    this.width = config?.width ?? 0;
    this.height = config?.height ?? 0;
  }

  static override create(core: UpmadeCore, config?: UpmadeIframeObjectConfig): UpmadeIframeObject {
    const object = new UpmadeIframeObject(config);
    object._core = core;
    object.id = object.generateId();
    object.workspaceId = core.store.state.activeWorkspace!.id;
    object.userId = core.user?.id;
    object.scale = config?.scale ?? core.store.state.scale;
    object.zIndex = core.store.currentZIndex;
    return object;
  }

  override get sandboxAttribute(): string {
    return this.sandbox.join(' ');
  }

  /** Everything the page is built from, apart from the state, which is sent to the page when it changes. */
  protected override get documentKey(): string {
    const { html, css, script } = this.content;
    return JSON.stringify([html, css, script, this.contentSecurityPolicy, this.sandboxAttribute]);
  }

  /** A new mount starts with a new page: it is built with the current state, and `onMount` can rely on that. */
  protected override get keepsDocumentOnRemount(): boolean {
    return false;
  }

  override mount(iframe: HTMLIFrameElement): void {
    if (this.isMounted && this.elementRef === iframe) {
      return;
    }

    super.mount(iframe);
    this.onMount(this.createLifecycleContext());
  }

  override unmount(): void {
    if (!this.isMounted) {
      return;
    }

    const nextState = this.onUnmount(this.createLifecycleContext());
    if (nextState !== undefined) {
      this.state = structuredClone(nextState);
    }

    super.unmount();
    iframeElementBridges.get(this)?.onUnmounted();
  }

  setContent(content: Partial<UpmadeIframeContent>): void {
    this.content = {
      html: content.html ?? this.content.html,
      css: content.css ?? this.content.css,
      script: content.script ?? this.content.script,
    };

    this.refreshDocument();
    this.persistUpdate();
  }

  setState(state: Record<string, unknown>): void {
    this.state = structuredClone(state);
    this.sendState();
    this.persistUpdate();
  }

  override setIsInteractive(isInteractive: boolean): void {
    const changed = this.isInteractive !== isInteractive;
    super.setIsInteractive(isInteractive);

    if (changed) {
      iframeElementBridges.get(this)?.onInteractivityChange();
    }
  }

  /** Whether the object is picking elements, see `setElementPicking()`. */
  get isElementPicking(): boolean {
    return iframeElementBridges.get(this)?.isPicking ?? false;
  }

  /**
   * Turns element picking on or off. While picking, the element under the pointer is highlighted and a click
   * picks it (the engine emits `objectElementPick`) instead of reaching the page. Picking needs the object to
   * be interactive, which it is while selected; until then the setting waits.
   */
  setElementPicking(enabled: boolean, options?: UpmadeObjectElementPickingOptions): void {
    this.elementBridge.setPicking(enabled, options);
  }

  /** Replaces the element highlights drawn inside the page. Pass an empty array to remove them. */
  setElementHighlights(highlights: UpmadeObjectElementHighlight[]): void {
    this.elementBridge.setHighlights(highlights);
  }

  getElementHighlights(): UpmadeObjectElementHighlight[] {
    return iframeElementBridges.get(this)?.getHighlights() ?? [];
  }

  /**
   * Describes the elements of the page that match a CSS selector, in document order.
   * Rejects if the selector is invalid, the object isn't mounted or the page doesn't respond.
   */
  queryElements(selector: string, limitOrOptions?: number | UpmadeObjectElementQueryOptions): Promise<UpmadeObjectElementInfo[]> {
    if (!this.sandbox.includes('allow-scripts')) {
      return Promise.reject(new Error(`Object "${this.id}" runs its content without scripts, so its elements can't be reached.`));
    }
    return this.elementBridge.query(selector, limitOrOptions);
  }

  /**
   * Performs an interaction on the first element of the page that matches a CSS selector, as a user would, e.g.
   * clicks a button or fills a field. Works whether or not the object is selected. Resolves with
   * `completed: false` and a reason when it can't be performed; rejects only for an invalid selector or interaction.
   */
  interactWithElement(
    selector: string,
    interaction: UpmadeObjectElementInteraction,
    options?: UpmadeObjectElementInteractionOptions,
  ): Promise<UpmadeObjectElementInteractionResult> {
    if (!this.sandbox.includes('allow-scripts')) {
      return Promise.resolve({
        completed: false,
        reason: 'unavailable',
        message: `Object "${this.id}" runs its content without scripts, so its elements can't be reached.`,
      });
    }
    return this.elementBridge.interact(selector, interaction, options);
  }

  trackElement(selector: string): void {
    this.elementBridge.track(selector);
  }

  untrackElement(selector: string): void {
    iframeElementBridges.get(this)?.untrack(selector);
  }

  getTrackedElementRect(selector: string): UpmadeObjectElementRect | null {
    return iframeElementBridges.get(this)?.getRect(selector) ?? null;
  }

  contentToObjectLocal(point: UpmadePoint): UpmadePoint {
    const scale = this.scale || 1;
    const inset = this.borderWidth || 0;
    return { x: (inset + point.x) / scale, y: (inset + point.y) / scale };
  }

  refreshElementTheme(): void {
    iframeElementBridges.get(this)?.refreshTheme();
  }

  adoptElementStateFrom(previous: unknown): void {
    const elementBridge = previous instanceof UpmadeIframeObject && previous !== this ? iframeElementBridges.get(previous) : undefined;
    if (!elementBridge) {
      return;
    }
    iframeElementBridges.delete(previous as UpmadeIframeObject);
    iframeElementBridges.set(this, elementBridge);
    elementBridge.attach(this.createElementBridgeOwner());
  }

  protected onMount(_context: UpmadeIframeObjectLifecycleContext): void {}

  protected onSerialize(context: UpmadeIframeObjectLifecycleContext): Record<string, unknown> {
    return context.state;
  }

  protected onUnmount(context: UpmadeIframeObjectLifecycleContext): Record<string, unknown> | undefined {
    return context.state;
  }

  override serialize() {
    const nextState = this.onSerialize(this.createLifecycleContext());
    this.state = structuredClone(nextState);
    const messageListener = this.messageListener;
    this.messageListener = null;

    try {
      const serialized = super.serialize() as Record<string, unknown>;
      delete serialized.messageListener;
      return serialized;
    } finally {
      this.messageListener = messageListener;
    }
  }

  override deserialize<T>(object: Record<string, unknown>): T {
    super.deserialize<UpmadeIframeObject>(object);
    const nextContent = object.content && typeof object.content === 'object' ? object.content as Partial<UpmadeIframeContent> : {};
    this.content = {
      html: typeof nextContent.html === 'string' ? nextContent.html : typeof object.html === 'string' ? object.html : '',
      css: typeof nextContent.css === 'string' ? nextContent.css : typeof object.css === 'string' ? object.css : '',
      script: typeof nextContent.script === 'string' ? nextContent.script : typeof object.script === 'string' ? object.script : '',
    };
    // Documents saved before the loading placeholder moved into the engine may still carry `loadingContent`.
    delete (this as { loadingContent?: unknown }).loadingContent;
    this.state = object.state && typeof object.state === 'object' ? structuredClone(object.state as Record<string, unknown>) : {};
    this.title = typeof object.title === 'string' ? object.title : 'Embedded content';
    this.sandbox = this.normalizeSandbox(Array.isArray(object.sandbox) ? object.sandbox.filter((token): token is string => typeof token === 'string') : undefined);
    this.contentSecurityPolicy = typeof object.contentSecurityPolicy === 'string' && object.contentSecurityPolicy ? object.contentSecurityPolicy : undefined;
    this.messageListener = null;
    return this as unknown as T;
  }

  override copy(): UpmadeIframeObject {
    const copiedObject = super.copy() as UpmadeIframeObject;
    copiedObject.content = { ...this.content };
    copiedObject.state = structuredClone(this.state);
    copiedObject.sandbox = [...this.sandbox];
    copiedObject.messageListener = null;
    return copiedObject;
  }

  override clone(): UpmadeIframeObject {
    const clonedObject = super.clone() as UpmadeIframeObject;
    clonedObject.content = { ...this.content };
    clonedObject.state = structuredClone(this.state);
    clonedObject.sandbox = [...this.sandbox];
    clonedObject.messageListener = null;
    return clonedObject;
  }

  override adoptTransientStateFrom(previous: UpmadeBaseObject<any>): void {
    if (!(previous instanceof UpmadeIframeObject)) {
      return;
    }

    this.adoptElementStateFrom(previous);
    super.adoptTransientStateFrom(previous);

    // A page that was kept still has the previous state; one that was loaded again was built with the new one.
    if (this.isMounted && JSON.stringify(this.state) !== JSON.stringify(previous.state) && this.documentKey === previous.documentKey) {
      this.sendState();
    }
  }

  protected override onIframeAttached(): void {
    this.messageListener = event => this.handleMessage(event);
    window.addEventListener('message', this.messageListener);
  }

  protected override onIframeDetached(): void {
    if (this.messageListener) {
      window.removeEventListener('message', this.messageListener);
      this.messageListener = null;
    }
  }

  /** Sends the state to the page. A page that is still loading may not listen yet, so it gets the state again once it is ready. */
  private sendState(): void {
    if (!this.elementRef) {
      return;
    }
    this.elementRef.contentWindow?.postMessage({ type: IFRAME_PARENT_STATE_MESSAGE, state: this.state }, '*');
    if (!this.elementBridge.isReady) {
      iframesWithMissedState.add(this.elementRef);
    }
  }

  private get elementBridge(): UpmadeIframeElementBridge {
    let bridge = iframeElementBridges.get(this);
    if (!bridge) {
      bridge = new UpmadeIframeElementBridge(this.createElementBridgeOwner());
      iframeElementBridges.set(this, bridge);
    }
    return bridge;
  }

  private createElementBridgeOwner(): UpmadeIframeElementBridgeOwner {
    const object = this;
    return {
      get id() { return object.id; },
      get isInteractive() { return object.isInteractive; },
      get isMounted() { return object.isMounted; },
      getIframe: () => object.isMounted && object.elementRef ? object.elementRef : null,
      getContentSize: () => ({ width: object.totalWidth, height: object.totalHeight }),
      emitHover: (element, isPicking) => object._core?.engine?.emitObjectElementHover?.({ objectId: object.id, element, isPicking }),
      emitClick: (element, modifiers) => object._core?.engine?.emitObjectElementClick?.({ objectId: object.id, element, ...modifiers }),
      emitPick: (element, modifiers) => object._core?.engine?.emitObjectElementPick?.({ objectId: object.id, element, ...modifiers }),
    };
  }

  private createLifecycleContext(): UpmadeIframeObjectLifecycleContext {
    return {
      object: this,
      iframe: this.isMounted ? this.elementRef : null,
      state: structuredClone(this.state),
    };
  }

  private normalizeSandbox(tokens: string[] | undefined): string[] {
    const requestedTokens = tokens ?? ['allow-scripts'];
    const normalized = requestedTokens.filter(token => SUPPORTED_SANDBOX_TOKENS.has(token));
    return [...new Set(normalized.length > 0 ? normalized : ['allow-scripts'])];
  }

  protected override buildDocument(): string {
    const content = this.content;
    const state = JSON.stringify(this.state).replace(/</g, '\\u003c');
    const css = content.css.replace(/<\/style/gi, '<\\/style');
    // The page's script also ends with `//-->`: if it contains `<!--` and then `<script`, e.g. in strings, the browser
    // would otherwise not recognize its closing tag.
    const script = content.script.replace(/<\/script/gi, '<\\/script');
    const computedStyle = this.isMounted ? getComputedStyle(this.elementRef) : null;
    const defaultCursor = computedStyle?.getPropertyValue('--upmade-global-default-cursor').trim() || 'auto';
    // First in the head, so it covers everything after it.
    const csp = this.contentSecurityPolicy
      ? `<meta http-equiv="Content-Security-Policy" content="${this.contentSecurityPolicy.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')}">`
      : '';
    const pointerCursor = computedStyle?.getPropertyValue('--upmade-global-pointer-cursor').trim() || defaultCursor;

    return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8">
    ${csp}
    <style>
      :root {
        --upmade-iframe-default-cursor: ${defaultCursor};
        --upmade-iframe-pointer-cursor: ${pointerCursor};
        ${LEGACY_IFRAME_CSS_VARIABLES}
      }
      html, body { width: 100%; height: 100%; margin: 0; overflow: hidden; cursor: var(--upmade-iframe-default-cursor); }
      button, button *, a, a *, input, textarea, select { cursor: var(--upmade-iframe-pointer-cursor) !important; }
      ${IFRAME_ELEMENT_PICKING_CSS}
      ${css}
    </style>
    <script>${createIframeElementBridgeScript(this.elementBridge.beginDocument())}<\/script>
  </head>
  <body>
    ${content.html}
    <script>
      const upmade = globalThis.upmade = {
        state: ${state},
        setState(nextState) {
          this.state = nextState;
          parent.postMessage({ type: '${IFRAME_STATE_MESSAGE}', state: nextState }, '*');
        },
      };
      // Deprecated aliases for content written under a former name.
      ${LEGACY_IFRAME_GLOBAL_ALIASES}
      globalThis.addEventListener('message', event => {
        if (event.data?.type === '${IFRAME_PARENT_STATE_MESSAGE}' && event.data.state && typeof event.data.state === 'object') {
          upmade.state = event.data.state;
          globalThis.dispatchEvent(new CustomEvent('upmadestatechange', { detail: upmade.state }));
          ${LEGACY_IFRAME_STATE_EVENT_DISPATCHES}
        }
      });
      let bridgedPointerId = null;
      const interactiveSelector = 'button, input, textarea, select, a[href], [contenteditable="true"], [contenteditable=""]';
      const bridgePointerEvent = event => parent.postMessage({
        type: '${IFRAME_POINTER_MESSAGE}',
        eventType: event.type,
        pointerId: event.pointerId,
        pointerType: event.pointerType,
        clientX: event.clientX,
        clientY: event.clientY,
        screenX: event.screenX,
        screenY: event.screenY,
        button: event.button,
        buttons: event.buttons,
        shiftKey: event.shiftKey,
        ctrlKey: event.ctrlKey,
        altKey: event.altKey,
        metaKey: event.metaKey,
      }, '*');
      document.addEventListener('pointerdown', event => {
        if (event.target instanceof Element && event.target.closest(interactiveSelector)) return;
        bridgedPointerId = event.pointerId;
        event.preventDefault();
        bridgePointerEvent(event);
      });
      document.addEventListener('pointermove', event => {
        if (event.pointerId !== bridgedPointerId) return;
        event.preventDefault();
        bridgePointerEvent(event);
      });
      const finishPointerBridge = event => {
        if (event.pointerId !== bridgedPointerId) return;
        event.preventDefault();
        bridgePointerEvent(event);
        bridgedPointerId = null;
      };
      document.addEventListener('pointerup', finishPointerBridge);
      document.addEventListener('pointercancel', finishPointerBridge);
      document.addEventListener('contextmenu', event => {
        event.preventDefault();
        parent.postMessage({
          type: '${IFRAME_CONTEXT_MENU_MESSAGE}',
          clientX: event.clientX,
          clientY: event.clientY,
          button: event.button,
          shiftKey: event.shiftKey,
          ctrlKey: event.ctrlKey,
          altKey: event.altKey,
          metaKey: event.metaKey,
        }, '*');
      });
      ${script}
    //-->
    <\/script>
  </body>
</html>`;
  }

  private handleMessage(event: MessageEvent<unknown>): void {
    if (event.source !== this.elementRef?.contentWindow || !event.data || typeof event.data !== 'object') {
      return;
    }

    const message = event.data as { type?: unknown; state?: unknown };
    if (this.elementBridge.handleMessage(event.data as Record<string, unknown>)) {
      if (this.elementBridge.isReady && iframesWithMissedState.delete(this.elementRef)) {
        this.sendState();
      }
      return;
    }

    if (message.type === IFRAME_POINTER_MESSAGE) {
      this.dispatchPointerMessage(event.data as UpmadeIframePointerMessage);
      return;
    }

    if (message.type === IFRAME_CONTEXT_MENU_MESSAGE) {
      this.dispatchContextMenuMessage(event.data as UpmadeIframeContextMenuMessage);
      return;
    }

    if (message.type !== IFRAME_STATE_MESSAGE || !message.state || typeof message.state !== 'object') {
      return;
    }

    // Written without knowing the host's newer state, which the page is about to get.
    if (iframesWithMissedState.has(this.elementRef)) {
      return;
    }

    this.state = structuredClone(message.state as Record<string, unknown>);
    this.persistUpdate();
  }

  private dispatchPointerMessage(message: UpmadeIframePointerMessage): void {
    if (!this.isMounted || !this.elementRef || !['pointerdown', 'pointermove', 'pointerup', 'pointercancel'].includes(message.eventType)) {
      return;
    }

    const point = this.pageToClientPoint(message);
    if (message.eventType === 'pointerdown') {
      iframePointerBridgeStarts.set(this.elementRef, {
        pointerId: message.pointerId,
        clientX: point.x,
        clientY: point.y,
        screenX: message.screenX,
        screenY: message.screenY,
      });
    }

    const bridgeStart = iframePointerBridgeStarts.get(this.elementRef);
    const hasBridgeStart = bridgeStart?.pointerId === message.pointerId;
    const clientX = hasBridgeStart ? bridgeStart.clientX + message.screenX - bridgeStart.screenX : point.x;
    const clientY = hasBridgeStart ? bridgeStart.clientY + message.screenY - bridgeStart.screenY : point.y;

    this.elementRef.dispatchEvent(new PointerEvent(message.eventType, {
      bubbles: true,
      composed: true,
      cancelable: true,
      pointerId: message.pointerId,
      pointerType: message.pointerType,
      clientX,
      clientY,
      screenX: message.screenX,
      screenY: message.screenY,
      button: message.button,
      buttons: message.buttons,
      shiftKey: message.shiftKey,
      ctrlKey: message.ctrlKey,
      altKey: message.altKey,
      metaKey: message.metaKey,
    }));

    if (message.eventType === 'pointerup' || message.eventType === 'pointercancel') {
      iframePointerBridgeStarts.delete(this.elementRef);
    }
  }

  private dispatchContextMenuMessage(message: UpmadeIframeContextMenuMessage): void {
    if (!this.isMounted || !this.elementRef) {
      return;
    }

    const point = this.pageToClientPoint(message);

    // Dispatched as a MouseEvent (not PointerEvent) to mirror how browsers
    // natively raise 'contextmenu' for both mouse right-click and touch long-press.
    this.elementRef.dispatchEvent(new MouseEvent('contextmenu', {
      bubbles: true,
      composed: true,
      cancelable: true,
      clientX: point.x,
      clientY: point.y,
      button: message.button,
      shiftKey: message.shiftKey,
      ctrlKey: message.ctrlKey,
      altKey: message.altKey,
      metaKey: message.metaKey,
    }));
  }

  /** Converts a point inside the page to the client coordinates of the host, where the iframe is drawn at the canvas's zoom. */
  private pageToClientPoint(point: { clientX: number; clientY: number }): UpmadePoint {
    const iframe = this.elementRef;
    const rect = iframe.getBoundingClientRect();
    const scaleX = iframe.offsetWidth > 0 ? rect.width / iframe.offsetWidth : 1;
    const scaleY = iframe.offsetHeight > 0 ? rect.height / iframe.offsetHeight : 1;
    return { x: rect.left + point.clientX * scaleX, y: rect.top + point.clientY * scaleY };
  }

  protected override loadDocument(): void {
    super.loadDocument();
    iframesWithMissedState.delete(this.elementRef);
  }

  private refreshDocument(): void {
    if (this.isMounted && this.elementRef) {
      this.loadDocument();
    }
  }

  private persistUpdate(): void {
    if (this._core?.store?.objects) {
      this.update();
    }
  }
}
