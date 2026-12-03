import type { Node as ProseMirrorNode } from 'prosemirror-model';
import { Selection, Transaction } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import type { UpmadeCore } from '../core/core.class';
import type { ThemeAwareColor } from '../../constants/color-palette.constants';
import type { UpmadePoint } from '../../interfaces/point.interface';
import type { UpmadeRemoteTextCaret } from '../../interfaces/remote-cursor.interface';
import { UpmadeColorHelper } from '../../helpers/color.helper';
import { UpmadeDevicesHelper } from '../../helpers/devices.helper';
import { resolveObjectAnchor } from '../../helpers/agentic-geometry.helper';

/** Class of the element the engine renders next to an object's text, for the carets drawn over it. */
export const UPMADE_CARET_LAYER_CLASS = 'upmade-caret-layer';

/** How long the person's caret stays solid after a keystroke before it blinks again, in milliseconds. */
export const UPMADE_CARET_TYPING_IDLE_MS = 150;

/** Distance of the layer's axis marker from its origin, in the layer's px; the two give the layer's on-screen transform. */
const AXIS_LENGTH = 100;

/** An object whose text gets a caret: a text, or a shape with text. */
export interface UpmadeCaretTarget {
  id: string;
  editor: EditorView | null;
  scale?: number;
  fontColor?: ThemeAwareColor;
}

/** An agent's caret as the overlay shows it: at the end of the text the agent typed into. */
export interface UpmadeAgentCaret {
  /** The agent's cursor key: its ID for local agents, `r:<client>:<id>` for collaborators' agents. */
  key: string;
  /** The text or shape typed into. */
  objectId: string;
  /** The agent's colour. */
  color: string;
  /** Solid while the agent types, blinking once it stops. */
  isTyping: boolean;
  /** Faded out after the agent idled; kept in place so the fade can play. */
  isFaded: boolean;
  /** Whether the agent's labels show at the caret's top-right (its arrow is hidden meanwhile). */
  isLabelAtCaret?: boolean;
}

/** A collaborator's caret as the peer overlay shows it: where they edit a text or a shape's text. */
export interface UpmadePeerCaret {
  /** The collaborator's cursor key, one per awareness client. */
  key: string;
  /** The text or shape they edit. */
  objectId: string;
  /**
   * The caret's position in their document. Placed at the nearest place for a caret in this one, and kept on the text
   * as it changes until a new one comes.
   */
  head: number;
  /** The collaborator's colour. */
  color: string;
}

/** A collaborator's caret position, kept on the text it is in. */
interface UpmadePeerPosition {
  objectId: string;
  /** The position last received. */
  received: number;
  /** The position now: the received one, moved along with the edits to the text since. */
  head: number;
  /** The document `head` is a position in: the text as it was when the position came; `null` while it isn't known. */
  doc: ProseMirrorNode | null;
  /** Alternates to restart the blink whenever the caret moves. */
  blinkAlt: boolean;
}

/** A caret in its layer's px: the layer's origin is the object's top-left before rotation. */
interface UpmadeCaretBox {
  x: number;
  top: number;
  height: number;
}

/**
 * Where a caret may be drawn, in its layer's px: across the editor's width (the browser keeps its caret within it, e.g.
 * after spaces at the end of a full line), and within the box that cuts a shape's overflowing text off.
 */
interface UpmadeCaretBounds {
  left: number;
  right: number;
  clip?: { width: number; height: number };
}

/** How the layer maps onto the screen: its origin and its x axis, measured once per refresh. */
interface UpmadeCaretFrame {
  originX: number;
  originY: number;
  /** On-screen px per layer px. */
  zoom: number;
  cos: number;
  sin: number;
}

interface UpmadeCaretBar {
  element: HTMLElement;
  /** Last written values, so unchanged ones aren't written again. */
  transform?: string;
  height?: string;
  className?: string;
  color?: string;
}

interface UpmadeCaretLayerState {
  axis: HTMLElement;
  local?: UpmadeCaretBar;
  agents: Map<string, UpmadeCaretBar>;
  peers: Map<string, UpmadeCaretBar>;
  color?: string;
  zoom?: string;
}

/**
 * Draws the blinking carets over texts and shapes' texts:
 *
 * - the person's caret while they edit, thicker than the browser's (`text.caretWidth`) and in `text.caretColor`;
 * - each agent's caret, in the agent's colour, at the end of the text it types into;
 * - each collaborator's caret, in their colour, where they edit a text: the person's own caret is shared with them
 *   (awareness field `textCaret`) while they edit one.
 *
 * The carets are drawn in a layer the engine renders next to each object's text, inside the object's rotated box, so
 * they move, zoom and rotate with it. The native caret is hidden only while the drawn one shows: it comes back during
 * IME composition, on phones and tablets, where it also carries the selection handles, and where the drawn caret can't
 * be placed exactly: at a line wrap, whose caret the browser may show on either line, and in a line with right-to-left
 * text, where a position has two places. While a person edits a text, the agents' carets in it make way; collaborators'
 * carets stay.
 *
 * Purely visual: the state lives here, keyed by object ID, never reaches the document and survives the object being
 * replaced by a fresh instance after a remote update.
 */
export class UpmadeTextCaretManager {
  private readonly _layers = new WeakMap<HTMLElement, UpmadeCaretLayerState>();
  /** The agents' carets to draw, by object ID. */
  private _agentCarets = new Map<string, UpmadeAgentCaret[]>();
  /** Where the agents' carets are, by object ID, in their layer's px. */
  private readonly _agentBoxes = new Map<string, UpmadeCaretBox>();
  /** The collaborators' carets to draw, by object ID. */
  private _peerCarets = new Map<string, UpmadePeerCaret[]>();
  /** Where the collaborators' carets are in their texts, by key. */
  private readonly _peerPositions = new Map<string, UpmadePeerPosition>();
  /** Where the collaborators' carets are drawn, by key, in their layer's px. */
  private readonly _peerBoxes = new Map<string, { objectId: string; box: UpmadeCaretBox }>();
  /** The caret last shared with collaborators, and the object map it was shared through. */
  private _sharedCaret: UpmadeRemoteTextCaret | null = null;
  private _sharedThrough: unknown = null;
  /** The object whose caret the person sees, while they edit one. */
  private _localObjectId: string | null = null;
  private _isLocalTyping = false;
  private _localTypingTimer: ReturnType<typeof setTimeout> | undefined;
  /** Alternates to restart the blink when the caret moves, without a layout read. */
  private _blinkPhase = false;
  private readonly _pending = new Set<string>();
  private _frame = 0;
  private _drawsLocalCaret?: boolean;

  constructor(private readonly _core: UpmadeCore) {}

  /**
   * Called by the engine on every render with an object's caret layer: keeps the carets' on-screen width constant
   * across zoom levels and measures again once the object was laid out anew.
   * @param target - The text or shape the layer belongs to
   * @param element - The layer element
   */
  mountLayer(target: UpmadeCaretTarget, element: HTMLElement | null | undefined): void {
    if (!element || !target?.id) {
      return;
    }
    const state = this.getLayerState(element);
    if (hasBars(state)) {
      this.writeLayerStyle(element, state, target);
    }
    if (!this.hasCarets(target.id)) {
      return;
    }
    const viewState = this._core.store?.state;
    // Panning and zooming move the whole layer, which doesn't move the carets inside it.
    if (!viewState?.isPanning && !viewState?.isScaling) {
      this.schedule(target.id);
    }
  }

  /**
   * Called by a text or shape after each transaction of its editor, once the DOM is updated.
   * @param target - The text or shape
   * @param transaction - The applied transaction
   */
  handleEditorUpdate(target: UpmadeCaretTarget, transaction: Transaction): void {
    const view = target?.editor;
    if (!target?.id || !view) {
      return;
    }
    this.shareCaret(target.id, view);
    const isLocalChange = transaction.docChanged && !transaction.getMeta('fromRemote');
    if (view.editable && this.hasFocus(view)) {
      if (isLocalChange) {
        this.markLocalTyping();
      } else if (transaction.selectionSet) {
        this._blinkPhase = !this._blinkPhase;
      }
    }
    // The DOM was just updated, and a text was just measured: measuring now keeps the caret on the text it follows. A
    // fresh instance revived from a remote update isn't mounted yet: the last measurement stands until the engine mounts
    // it and its layer measures again, so the agent's label doesn't drop off the caret for a frame.
    if ((view.editable || this.hasCarets(target.id)) && view.dom.isConnected) {
      this.refresh(target.id, target);
    }
  }

  /**
   * Called by a text or shape when its editor gains or loses focus or starts or ends an IME composition.
   * @param target - The text or shape
   */
  handleEditorEvent(target: UpmadeCaretTarget): void {
    if (target?.id) {
      this.shareCaret(target.id, target.editor);
      this._blinkPhase = !this._blinkPhase;
      this.schedule(target.id);
    }
  }

  /**
   * Sets the agents' carets to draw. Called by the agent cursor overlay, which decides when they fade.
   * @param carets - Every agent caret to draw
   */
  setAgentCarets(carets: UpmadeAgentCaret[]): void {
    const next = new Map<string, UpmadeAgentCaret[]>();
    carets.forEach(caret => {
      if (!caret?.objectId || !caret.key) return;
      const list = next.get(caret.objectId) ?? [];
      list.push({ ...caret });
      next.set(caret.objectId, list);
    });
    next.forEach(list => list.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)));

    const changed = new Set<string>();
    this._agentCarets.forEach((list, objectId) => {
      if (!sameCarets(list, next.get(objectId))) changed.add(objectId);
    });
    next.forEach((list, objectId) => {
      if (!sameCarets(this._agentCarets.get(objectId), list)) changed.add(objectId);
    });
    this._agentCarets = next;
    changed.forEach(objectId => {
      if (!next.has(objectId)) {
        this._agentBoxes.delete(objectId);
      }
      this.schedule(objectId);
    });
  }

  /**
   * Sets the collaborators' carets to draw. Called by the peer cursor overlay as their awareness states change.
   * @param carets - Every collaborator caret to draw
   */
  setPeerCarets(carets: UpmadePeerCaret[]): void {
    const next = new Map<string, UpmadePeerCaret[]>();
    const keys = new Set<string>();
    carets.forEach(caret => {
      if (!caret?.objectId || !caret.key || keys.has(caret.key) || !Number.isFinite(caret.head)) return;
      keys.add(caret.key);
      const list = next.get(caret.objectId) ?? [];
      list.push({ ...caret });
      next.set(caret.objectId, list);
    });
    next.forEach(list => list.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)));

    const changed = new Set<string>();
    this._peerCarets.forEach((list, objectId) => {
      if (!samePeerCarets(list, next.get(objectId))) changed.add(objectId);
    });
    next.forEach((list, objectId) => {
      if (!samePeerCarets(this._peerCarets.get(objectId), list)) changed.add(objectId);
      list.forEach(caret => {
        const position = this._peerPositions.get(caret.key);
        if (position?.objectId === objectId && position.received === caret.head) return;
        changed.add(objectId);
        // A position belongs to the text as it is when it comes: the edit it follows came first, and later edits move it.
        const doc = this.currentDoc(objectId);
        if (position?.objectId !== objectId) {
          this._peerPositions.set(caret.key, { objectId, received: caret.head, head: caret.head, doc, blinkAlt: false });
          this._peerBoxes.delete(caret.key);
          return;
        }
        // Moved: the blink restarts, unless the caret already moved there with the edit that brought it.
        position.blinkAlt = position.head === caret.head ? position.blinkAlt : !position.blinkAlt;
        position.received = caret.head;
        position.head = caret.head;
        position.doc = doc;
      });
    });
    this._peerPositions.forEach((_position, key) => {
      if (!keys.has(key)) {
        this._peerPositions.delete(key);
        this._peerBoxes.delete(key);
      }
    });
    this._peerCarets = next;
    changed.forEach(objectId => this.schedule(objectId));
  }

  /**
   * Where the agents' caret in an object is: the top of the caret at the end of its text, in world coordinates.
   * @param objectId - The text or shape
   * @returns The point, or null while the caret isn't drawn (e.g. the object isn't rendered)
   */
  getCaretPoint(objectId: string): UpmadePoint | null {
    const box = this._agentBoxes.get(objectId);
    return box ? this.toWorld(objectId, box) : null;
  }

  /**
   * Where a collaborator's caret is: its top, in world coordinates.
   * @param key - The collaborator's cursor key
   * @returns The point, or null while the caret isn't drawn (e.g. the object isn't rendered, or the caret can't be placed)
   */
  getPeerCaretPoint(key: string): UpmadePoint | null {
    const drawn = this._peerBoxes.get(key);
    return drawn ? this.toWorld(drawn.objectId, drawn.box) : null;
  }

  /**
   * Where an agent's labels show while they are at its caret: the caret's top, in world coordinates.
   * @param key - The agent's cursor key
   * @returns The point, or null while its labels are elsewhere
   */
  getAgentLabelPoint(key: string): UpmadePoint | null {
    for (const [objectId, carets] of this._agentCarets) {
      if (carets.some(caret => caret.key === key && caret.isLabelAtCaret)) {
        return this.getCaretPoint(objectId);
      }
    }
    return null;
  }

  /**
   * Whether an object shows a caret: the person's, an agent's or a collaborator's; or the person edits it.
   * @param objectId - The text or shape
   */
  hasCarets(objectId: string): boolean {
    return (
      this._localObjectId === objectId || this._agentCarets.has(objectId) || this._peerCarets.has(objectId) || this._sharedCaret?.objectId === objectId
    );
  }

  /** The document of an object's text as it is now. */
  private currentDoc(objectId: string): ProseMirrorNode | null {
    const target = this._core.store?.objects?.findById(objectId) as unknown as UpmadeCaretTarget | undefined;
    return target?.editor?.state?.doc ?? null;
  }

  /** A point in an object's caret layer, in layer px, in world coordinates. */
  private toWorld(objectId: string, box: UpmadeCaretBox): UpmadePoint | null {
    const object = this._core.store?.objects?.findById(objectId);
    if (!object) {
      return null;
    }
    const scale = object.scale || 1;
    return resolveObjectAnchor(object, 'top-left', { x: box.x / scale, y: box.top / scale });
  }

  /**
   * Shares the person's caret with collaborators while they edit a text: where the caret of the editable view is, and
   * nothing once that text is no longer editable here (saved, or replaced by a fresh instance after a remote update) or
   * gone. Only a change is sent: awareness sends every update.
   */
  private shareCaret(objectId: string, view: EditorView | null | undefined): void {
    const objects = this._core.store?.objects;
    if (!objects || typeof objects.setLocalTextCaret !== 'function') {
      return;
    }
    // A new object map (after a workspace switch) comes with a new awareness state, which shares nothing yet.
    const isNewMap = objects !== this._sharedThrough;
    let caret = isNewMap ? null : this._sharedCaret;
    if (view?.dom?.isConnected) {
      if (view.editable) {
        caret = { objectId, head: view.state.selection.head };
      } else if (caret?.objectId === objectId) {
        caret = null;
      }
    } else if (caret?.objectId === objectId && !objects.findById(objectId)) {
      caret = null;
    }
    const isUnchanged = isNewMap ? !caret : sameSharedCaret(caret, this._sharedCaret);
    this._sharedThrough = objects;
    this._sharedCaret = caret;
    if (!isUnchanged) {
      objects.setLocalTextCaret(caret);
    }
  }

  private schedule(objectId: string): void {
    this._pending.add(objectId);
    if (this._frame || typeof requestAnimationFrame !== 'function') {
      return;
    }
    this._frame = requestAnimationFrame(() => {
      this._frame = 0;
      const ids = [...this._pending];
      this._pending.clear();
      ids.forEach(id => this.refresh(id));
    });
  }

  private markLocalTyping(): void {
    this._isLocalTyping = true;
    clearTimeout(this._localTypingTimer);
    this._localTypingTimer = setTimeout(() => {
      this._isLocalTyping = false;
      if (this._localObjectId) {
        this.schedule(this._localObjectId);
      }
    }, UPMADE_CARET_TYPING_IDLE_MS);
  }

  /** Measures an object's carets and draws them, or removes them. Reads all the layout it needs before writing. */
  private refresh(objectId: string, given?: UpmadeCaretTarget): void {
    this._pending.delete(objectId);
    const target = given ?? (this._core.store?.objects?.findById(objectId) as unknown as UpmadeCaretTarget | undefined);
    const view = target?.editor ?? null;
    const layer = view ? this.findLayer(view) : null;
    this.shareCaret(objectId, view);

    const showsLocal = !!view && !!layer && this.showsLocalCaret(view);
    if (showsLocal && this._localObjectId !== objectId) {
      const previous = this._localObjectId;
      this._localObjectId = objectId;
      if (previous) this.schedule(previous);
    } else if (!showsLocal && this._localObjectId === objectId) {
      this._localObjectId = null;
    }

    // While the person edits the text here, the agents' carets (and labels) make way. Collaborators' carets stay.
    const agents = view && !view.editable ? (this._agentCarets.get(objectId) ?? []) : [];
    const peers = this._peerCarets.get(objectId) ?? [];
    if (!layer || !view || !target) {
      view?.dom.parentElement?.classList.remove('upmade-caret-custom');
      this._agentBoxes.delete(objectId);
      this.deletePeerBoxes(objectId);
      return;
    }
    const state = this.getLayerState(layer);
    const frame = showsLocal || agents.length > 0 || peers.length > 0 ? this.measureFrame(layer, state) : null;
    const bounds = frame ? this.measureBounds(view, frame) : null;
    const localBox = showsLocal && frame ? fitCaret(this.measureCaret(view, view.state.selection.head, frame), bounds) : null;
    const agentBox = agents.length > 0 && frame ? fitCaret(this.measureCaret(view, Selection.atEnd(view.state.doc).from, frame), bounds) : null;
    const peerBoxes = new Map<string, UpmadeCaretBox>();
    if (frame) {
      peers.forEach(caret => {
        const pos = this.placePeerCaret(caret.key, view.state.doc);
        const box = pos === null ? null : fitCaret(this.measureCaret(view, pos, frame), bounds);
        if (box) peerBoxes.set(caret.key, box);
      });
    }

    // The native caret is hidden only where the drawn one replaces it.
    view.dom.parentElement?.classList.toggle('upmade-caret-custom', !!localBox);
    if (localBox) {
      state.local ??= this.createBar(layer);
      this.writeBar(state.local, localBox, this.localClassName());
    } else if (state.local) {
      state.local.element.remove();
      state.local = undefined;
    }

    if (agentBox) {
      this._agentBoxes.set(objectId, agentBox);
    } else {
      this._agentBoxes.delete(objectId);
    }
    const keys = new Set<string>();
    if (agentBox) {
      agents.forEach(caret => {
        keys.add(caret.key);
        let bar = state.agents.get(caret.key);
        if (!bar) {
          bar = this.createBar(layer);
          state.agents.set(caret.key, bar);
        }
        if (bar.color !== caret.color) {
          bar.element.style.setProperty('--caret-agent-color', caret.color);
          bar.color = caret.color;
        }
        const className = `upmade-caret is-agent${caret.isTyping ? ' is-typing' : ''}${caret.isFaded ? ' is-faded' : ''}`;
        this.writeBar(bar, agentBox, className);
      });
    }
    state.agents.forEach((bar, key) => {
      if (!keys.has(key)) {
        bar.element.remove();
        state.agents.delete(key);
      }
    });

    this.deletePeerBoxes(objectId, peerBoxes);
    peerBoxes.forEach((box, key) => {
      this._peerBoxes.set(key, { objectId, box });
      const caret = peers.find(candidate => candidate.key === key)!;
      let bar = state.peers.get(key);
      if (!bar) {
        bar = this.createBar(layer);
        state.peers.set(key, bar);
      }
      if (bar.color !== caret.color) {
        bar.element.style.setProperty('--caret-peer-color', caret.color);
        bar.color = caret.color;
      }
      this.writeBar(bar, box, `upmade-caret is-peer${this._peerPositions.get(key)?.blinkAlt ? ' is-blink-alt' : ''}`);
    });
    state.peers.forEach((bar, key) => {
      if (!peerBoxes.has(key)) {
        bar.element.remove();
        state.peers.delete(key);
      }
    });

    if (hasBars(state)) {
      this.writeLayerStyle(layer, state, target);
    }
  }

  /** Forgets where collaborators' carets in an object are drawn, but for those given. */
  private deletePeerBoxes(objectId: string, keep?: Map<string, UpmadeCaretBox>): void {
    this._peerBoxes.forEach((drawn, key) => {
      if (drawn.objectId === objectId && !keep?.has(key)) this._peerBoxes.delete(key);
    });
  }

  /**
   * Where a collaborator's caret goes in a document: its position, moved along with the edits to the text since it was
   * last placed, at the nearest place for a caret.
   */
  private placePeerCaret(key: string, doc: ProseMirrorNode): number | null {
    const position = this._peerPositions.get(key);
    if (!position) {
      return null;
    }
    if (position.doc && position.doc !== doc && !position.doc.eq(doc)) {
      const head = mapThroughEdit(position.head, position.doc, doc);
      if (head !== position.head) {
        position.head = head;
        position.blinkAlt = !position.blinkAlt;
      }
    }
    position.doc = doc;
    return caretPositionNear(doc, position.head);
  }

  /** Whether the person's caret is drawn: while they edit, with no text selected, outside of IME composition. */
  private showsLocalCaret(view: EditorView): boolean {
    this._drawsLocalCaret ??= !UpmadeDevicesHelper.isMobile();
    return this._drawsLocalCaret && view.editable && view.state.selection.empty && !view.composing && this.hasFocus(view);
  }

  private hasFocus(view: EditorView): boolean {
    try {
      return view.hasFocus() && (typeof document === 'undefined' || typeof document.hasFocus !== 'function' || document.hasFocus());
    } catch {
      return false;
    }
  }

  private localClassName(): string {
    return `upmade-caret is-local${this._isLocalTyping ? ' is-typing' : ''}${this._blinkPhase ? ' is-blink-alt' : ''}`;
  }

  /** The layer next to the editor's container: the engine renders it right after the text. */
  private findLayer(view: EditorView): HTMLElement | null {
    if (!view.dom?.isConnected) {
      return null;
    }
    const layer = view.dom.parentElement?.nextElementSibling as HTMLElement | null | undefined;
    return layer?.classList?.contains(UPMADE_CARET_LAYER_CLASS) ? layer : null;
  }

  private getLayerState(layer: HTMLElement): UpmadeCaretLayerState {
    let state = this._layers.get(layer);
    if (!state) {
      const axis = layer.ownerDocument.createElement('i');
      axis.className = 'upmade-caret-axis';
      axis.style.left = `${AXIS_LENGTH}px`;
      layer.appendChild(axis);
      state = { axis, agents: new Map(), peers: new Map() };
      this._layers.set(layer, state);
    }
    return state;
  }

  private createBar(layer: HTMLElement): UpmadeCaretBar {
    const element = layer.ownerDocument.createElement('span');
    element.setAttribute('aria-hidden', 'true');
    layer.appendChild(element);
    return { element };
  }

  private writeBar(bar: UpmadeCaretBar, box: UpmadeCaretBox, className: string): void {
    const transform = `translate(${round(box.x)}px, ${round(box.top)}px)`;
    const height = `${round(box.height)}px`;
    if (bar.transform !== transform) {
      bar.element.style.transform = transform;
      bar.transform = transform;
    }
    if (bar.height !== height) {
      bar.element.style.height = height;
      bar.height = height;
    }
    if (bar.className !== className) {
      bar.element.className = className;
      bar.className = className;
    }
  }

  /** The text's colour (the caret's default) and the zoom the caret's width is divided by. */
  private writeLayerStyle(layer: HTMLElement, state: UpmadeCaretLayerState, target: UpmadeCaretTarget): void {
    const color = UpmadeColorHelper.resolveThemeColor(target.fontColor, this._core.themeManager?.currentTheme);
    if (state.color !== color) {
      layer.style.color = color;
      state.color = color;
    }
    const zoom = String(round((this._core.store?.state?.scale ?? 1) / (target.scale || 1)));
    if (state.zoom !== zoom) {
      layer.style.setProperty('--caret-zoom', zoom);
      state.zoom = zoom;
    }
  }

  /** Measures how the layer is placed on screen, from its origin and its axis marker. */
  private measureFrame(layer: HTMLElement, state: UpmadeCaretLayerState): UpmadeCaretFrame | null {
    try {
      const origin = layer.getBoundingClientRect();
      const axis = state.axis.getBoundingClientRect();
      const dx = (axis.left - origin.left) / AXIS_LENGTH;
      const dy = (axis.top - origin.top) / AXIS_LENGTH;
      const zoom = Math.hypot(dx, dy);
      if (!Number.isFinite(zoom) || zoom < 1e-6) {
        return null;
      }
      return { originX: origin.left, originY: origin.top, zoom, cos: dx / zoom, sin: dy / zoom };
    } catch {
      return null;
    }
  }

  /**
   * Where carets may be drawn, in the layer's px: across the editor's width, and inside the editor's container when it
   * cuts the text off (a shape's). The editor shares the layer's rotation; its scale (a text's) comes from its size.
   */
  private measureBounds(view: EditorView, frame: UpmadeCaretFrame): UpmadeCaretBounds | null {
    try {
      const editor = view.dom as HTMLElement;
      const width = editor.offsetWidth;
      const height = editor.offsetHeight;
      const rect = editor.getBoundingClientRect();
      // A box of w x h px, scaled by s and turned, spans s * (w + h) * (|cos| + |sin|) on screen across both axes.
      const spread = (width + height) * (Math.abs(frame.cos) + Math.abs(frame.sin)) * frame.zoom;
      if (!(spread > 0) || !(rect.width + rect.height > 0)) {
        return null;
      }
      const scale = (rect.width + rect.height) / spread;
      const center = toLayer(frame, rect.left + rect.width / 2, rect.top + rect.height / 2);
      const container = editor.parentElement;
      // Its container sits at the layer's origin, unscaled: a shape's, which cuts the text off at the shape's edges.
      const clip = container?.style.overflow === 'hidden' ? { width: container.clientWidth, height: container.clientHeight } : undefined;
      const bounds = { left: center.x - (width * scale) / 2, right: center.x + (width * scale) / 2, clip };
      return [bounds.left, bounds.right].every(Number.isFinite) ? bounds : null;
    } catch {
      return null;
    }
  }

  /** Measures the caret at a document position, in the layer's px. */
  private measureCaret(view: EditorView, pos: number, frame: UpmadeCaretFrame): UpmadeCaretBox | null {
    const rect = caretClientRect(view, pos, frame);
    if (!rect) {
      return null;
    }
    const { x, y } = toLayer(frame, rect.x, rect.y);
    const height = rect.height / frame.zoom;
    if (![x, y, height].every(Number.isFinite)) {
      return null;
    }
    return { x, top: y - height / 2, height };
  }
}

/** A screen point in a layer's px. */
function toLayer(frame: UpmadeCaretFrame, screenX: number, screenY: number): { x: number; y: number } {
  const dx = screenX - frame.originX;
  const dy = screenY - frame.originY;
  return { x: (dx * frame.cos + dy * frame.sin) / frame.zoom, y: (-dx * frame.sin + dy * frame.cos) / frame.zoom };
}

/**
 * Keeps a caret where the browser would show its own: past the end of a line, e.g. after spaces at the end of a full
 * line, at the editor's edge; and none where a shape cuts its overflowing text off, or only its part inside.
 */
function fitCaret(box: UpmadeCaretBox | null, bounds: UpmadeCaretBounds | null): UpmadeCaretBox | null {
  if (!box || !bounds) {
    return box;
  }
  const x = Math.min(Math.max(box.x, bounds.left), bounds.right);
  if (!bounds.clip) {
    return x === box.x ? box : { ...box, x };
  }
  const middle = box.top + box.height / 2;
  if (middle < 0 || middle > bounds.clip.height || x < -1 || x > bounds.clip.width + 1) {
    return null;
  }
  // A line the shape's edge cuts through shows only its part inside.
  const top = Math.max(box.top, 0);
  const bottom = Math.min(box.top + box.height, bounds.clip.height);
  return x === box.x && top === box.top && bottom === box.top + box.height ? box : { x, top, height: bottom - top };
}

/** Characters written right to left (Hebrew, Arabic, Syriac, Thaana, N'Ko…, and their presentation forms). */
const RTL_CHARACTERS = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]|\uD802[\uDC00-\uDFFF]|\uD83A[\uDC00-\uDFFF]|\uD83B[\uDC00-\uDEFF]/;

/**
 * The caret at a document position on screen: the centre of its line and its length, which rotation preserves. `null`
 * where it can't be placed exactly: at a line wrap, in a line with right-to-left text, and, in a turned text, next to
 * anything but text.
 */
function caretClientRect(view: EditorView, pos: number, frame: UpmadeCaretFrame): { x: number; y: number; height: number } | null {
  try {
    // In a line mixing directions, a position has two places on screen; the browser picks one by how it was reached.
    if (RTL_CHARACTERS.test(view.state.doc.resolve(pos).parent.textContent)) {
      return null;
    }
    const range = view.dom.ownerDocument?.createRange?.();
    /** The caret's rect at a point in a text node; `null` at a line wrap, `undefined` where nothing is laid out. */
    const atText = (text: Node, at: number): DOMRect | null | undefined => {
      if (!range) return undefined;
      range.setStart(text, at);
      range.collapse(true);
      const rects = range.getClientRects();
      // At a line wrap the position ends a line and starts the next; the browser may show its caret on either. The two
      // are apart along the line and across it, whichever way the text is turned.
      if (rects.length > 1 && Math.hypot(rects[rects.length - 1].left - rects[0].left, rects[rects.length - 1].top - rects[0].top) > 1) return null;
      return rects[0];
    };
    const { node, offset } = view.domAtPos(pos);
    let rect: DOMRect | null | undefined;
    if (node.nodeType === 3) {
      rect = atText(node, offset);
    } else {
      const before = node.childNodes[offset - 1];
      const after = node.childNodes[offset];
      if (before?.nodeType === 3) {
        rect = atText(before, (before as Text).length);
      } else if (after?.nodeType === 3) {
        rect = atText(after, 0);
      } else if (after?.nodeName === 'BR') {
        rect = (after as HTMLElement).getBoundingClientRect();
      }
    }
    if (rect === undefined) {
      // Next to a mark (bold, a link…): the text inside it, before the position or else after it.
      for (const side of [-1, 1]) {
        const inside = view.domAtPos(pos, side);
        if (inside.node.nodeType === 3) {
          rect = atText(inside.node, inside.offset);
          break;
        }
      }
    }
    if (rect === null) {
      return null;
    }
    if (rect && wrapsBetweenRuns(view, pos, frame, atText)) {
      return null;
    }
    if (rect && (rect.width > 0 || rect.height > 0)) {
      // A caret is a line with no width: rotated, its bounding box has that line as its diagonal.
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, height: Math.hypot(rect.width, rect.height) };
    }
    // ProseMirror's coordinates are the axis-aligned box of what is next to the position, which turning distorts.
    if (Math.abs(frame.sin) > 1e-6 || frame.cos < 0) {
      return null;
    }
    const coords = view.coordsAtPos(pos);
    if (coords.bottom > coords.top) {
      return { x: coords.left, y: (coords.top + coords.bottom) / 2, height: coords.bottom - coords.top };
    }
  } catch {
    // Not laid out, e.g. outside a browser.
  }
  return null;
}

/**
 * Whether a line wraps at a position between two runs of text (plain and bold…): the first ends a line and the second
 * starts the next, so the position has two places on screen, apart along the line.
 */
function wrapsBetweenRuns(
  view: EditorView,
  pos: number,
  frame: UpmadeCaretFrame,
  atText: (text: Node, at: number) => DOMRect | null | undefined,
): boolean {
  const start = view.domAtPos(pos, -1);
  const end = view.domAtPos(pos, 1);
  if (start.node === end.node || start.node.nodeType !== 3 || end.node.nodeType !== 3) {
    return false;
  }
  const before = atText(start.node, start.offset);
  const after = atText(end.node, end.offset);
  if (before === null || after === null) {
    return true;
  }
  if (!before || !after) {
    return false;
  }
  const a = toLayer(frame, before.left + before.width / 2, before.top + before.height / 2);
  const b = toLayer(frame, after.left + after.width / 2, after.top + after.height / 2);
  return Math.abs(a.x - b.x) > 1;
}

/**
 * Moves a position from one version of a document to the next: past what was inserted at it, back over what was deleted
 * before it. Where it is unclear where the edit was, e.g. a letter typed next to the same letter, it is taken to be at
 * the position: what a collaborator types or deletes at their caret.
 */
function mapThroughEdit(pos: number, from: ProseMirrorNode, to: ProseMirrorNode): number {
  let start = from.content.findDiffStart(to.content);
  const end = from.content.findDiffEnd(to.content);
  if (start === null || !end) {
    return pos;
  }
  let endFrom = end.a;
  let endTo = end.b;
  if (endFrom < start && from.content.size < to.content.size) {
    // Typed at the position, if it can have been.
    const length = endTo - endFrom;
    start -= pos <= start && pos >= endFrom ? start - pos : 0;
    endFrom = start;
    endTo = start + length;
  } else if (endTo < start) {
    // Deleted just before the position (backspace), if it can have been.
    const length = endFrom - endTo;
    const at = pos - length;
    start -= at <= start && at >= endTo ? start - at : 0;
    endFrom = start + length;
    endTo = start;
  }
  if (pos < start) {
    return pos;
  }
  return pos >= endFrom ? pos + endTo - endFrom : endTo;
}

/** The nearest place for a caret to a position: the position itself, in a text; else the nearest end of a text. */
function caretPositionNear(doc: ProseMirrorNode, pos: number): number | null {
  try {
    const $pos = doc.resolve(Math.min(Math.max(0, Math.floor(pos)), doc.content.size));
    return (Selection.findFrom($pos, -1, true) ?? Selection.findFrom($pos, 1, true))?.head ?? null;
  } catch {
    return null;
  }
}

function hasBars(state: UpmadeCaretLayerState): boolean {
  return !!state.local || state.agents.size > 0 || state.peers.size > 0;
}

function sameSharedCaret(a: UpmadeRemoteTextCaret | null, b: UpmadeRemoteTextCaret | null): boolean {
  return a === b || (!!a && !!b && a.objectId === b.objectId && a.head === b.head);
}

function samePeerCarets(a: UpmadePeerCaret[] | undefined, b: UpmadePeerCaret[] | undefined): boolean {
  if (!a || !b || a.length !== b.length) {
    return a === b;
  }
  return a.every((caret, index) => caret.key === b[index].key && caret.color === b[index].color);
}

function sameCarets(a: UpmadeAgentCaret[] | undefined, b: UpmadeAgentCaret[] | undefined): boolean {
  if (!a || !b || a.length !== b.length) {
    return a === b;
  }
  return a.every(
    (caret, index) =>
      caret.key === b[index].key &&
      caret.color === b[index].color &&
      caret.isTyping === b[index].isTyping &&
      caret.isFaded === b[index].isFaded &&
      !!caret.isLabelAtCaret === !!b[index].isLabelAtCaret,
  );
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}
