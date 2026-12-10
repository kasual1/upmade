import { Component, Host, Prop, State, h, writeTask } from '@stencil/core';
import {
  UpmadeCore,
  UpmadePath,
  UpmadeLine,
  UpmadePoint,
  UpmadeRemoteCursorState,
  UpmadeRemoteTextCaret,
  UpmadeSelectionGroup,
  UpmadeCursorLabelAction,
  runCursorLabelAction,
  IUpmadeUser,
  UpmadeViewportOverlayHelper,
  getSelectionLabelPoint,
} from '@upmade/core';
import { CursorArrow, CursorLabel, EdgeIndicator } from '../shared/cursor/cursor-visuals';

const STALE_THRESHOLD_MS = 10_000;
/**
 * How long the cursor of a collaborator whose label sits elsewhere (above their selection, or at their caret) may rest
 * before it hides; the label stays where it is.
 */
const SELECTION_IDLE_THRESHOLD_MS = 1_500;
const REMOVE_THRESHOLD_MS = 30_000;
const CLEANUP_INTERVAL_MS = 3_000;
/** Color of a collaborator whose user state has none. */
const DEFAULT_CURSOR_COLOR = '#6B7280';
/** Longest object ID taken from a collaborator's caret. */
const MAX_OBJECT_ID_LENGTH = 100;

/** Where a collaborator's label sits on screen when it isn't at their cursor: at their caret, or above their selection. */
interface UpmadeLabelPlacement {
  kind: 'caret' | 'selection';
  x: number;
  y: number;
}

@Component({
  tag: 'upmade-awareness-cursors',
  styleUrls: ['../shared/cursor/cursor-visuals.css', 'upmade-awareness-cursors.css'],
  shadow: true,
})
export class UpmadeAwarenessCursors {
  @Prop() core!: UpmadeCore;
  @Prop() showEdgeIndicators: boolean = true;
  @Prop() edgeIndicatorPadding: number = 8;
  /** Buttons after the name or status on collaborators' cursor labels. None by default. */
  @Prop() labelActions?: UpmadeCursorLabelAction[];

  @State() remoteCursors: Map<number, UpmadeRemoteCursorState> = new Map();
  @State() objectVersion: number = 0;

  /** IDs of the objects each collaborator has selected, by awareness client ID (from their selection groups). */
  private remoteSelections: Map<number, string[]> = new Map();

  /** Elements of the labels above collaborators' selections, by awareness client ID. */
  private readonly selectionLabelElements = new Map<number, HTMLElement>();
  /** Elements of the labels at collaborators' carets, by awareness client ID. */
  private readonly caretLabelElements = new Map<number, HTMLElement>();
  /** Where the labels not at collaborators' cursors were last drawn, by awareness client ID. */
  private readonly renderedLabelPlacements = new Map<number, UpmadeLabelPlacement>();
  /** When each collaborator's caret last moved, by awareness client ID. */
  private readonly caretMoves = new Map<number, number>();

  private cleanupIntervalId: ReturnType<typeof setInterval> | undefined;
  private isObjectChangeQueued = false;
  /** The frame that follows collaborators' carets, while any edits a text. */
  private frameId = 0;
  private isFrameQueued = false;
  /** Re-renders when the next cursor resting at a selection becomes idle. */
  private idleTimeoutId: ReturnType<typeof setTimeout> | undefined;
  private removeAwarenessChangeListener: (() => void) | undefined;
  private removeObjectsChangeListener: (() => void) | undefined;

  componentDidLoad() {
    this.removeAwarenessChangeListener = this.core.store.objects?.onAwarenessChange(states => {
      this.handleAwarenessChange(states);
    });

    this.removeObjectsChangeListener = this.core.store.objects?.onObjectsChange(() => {
      this.handleRemoteObjectChange();
    });

    this.cleanupIntervalId = setInterval(() => {
      this.cleanupStaleCursors();
    }, CLEANUP_INTERVAL_MS);

    if (this.cleanupIntervalId && typeof this.cleanupIntervalId.unref === 'function') {
      this.cleanupIntervalId.unref();
    }
  }

  disconnectedCallback() {
    if (this.removeAwarenessChangeListener) {
      this.removeAwarenessChangeListener();
      this.removeAwarenessChangeListener = undefined;
    }
    if (this.removeObjectsChangeListener) {
      this.removeObjectsChangeListener();
      this.removeObjectsChangeListener = undefined;
    }
    if (this.cleanupIntervalId && typeof globalThis.clearInterval === 'function') {
      globalThis.clearInterval(this.cleanupIntervalId);
      this.cleanupIntervalId = undefined;
    }
    this.isObjectChangeQueued = false;
    this.clearIdleTimeout();
    this.stopFrameLoop();
    this.core.textCaretManager?.setPeerCarets([]);
  }

  private handleAwarenessChange(states: Map<number, Record<string, unknown>>) {
    const localClientId = this.core.store.objects?.localClientId;
    const now = Date.now();
    const updated = new Map(this.remoteCursors);

    // Track which clientIds are still present
    const activeClientIds = new Set<number>();

    states.forEach((state, clientId) => {
      if (clientId === localClientId) return;
      if (!state.user) return;

      activeClientIds.add(clientId);

      const user = state.user as IUpmadeUser;
      const cursor = state.cursor as { x: number; y: number } | null;
      const status = typeof state.status === 'string' && state.status ? state.status.slice(0, 200) : null;
      const activeObjectId = (state.activeObjectId as string) || null;
      const selectionBox = (state.selectionBox as { x: number; y: number; width: number; height: number }) || null;
      const textCaret = parseTextCaret(state.textCaret);

      const existing = updated.get(clientId);
      const cursorMoved =
        !existing ||
        !existing.cursor !== !cursor ||
        (cursor && existing.cursor && (cursor.x !== existing.cursor.x || cursor.y !== existing.cursor.y));
      if (!textCaret) {
        this.caretMoves.delete(clientId);
      } else if (!existing?.textCaret || existing.textCaret.objectId !== textCaret.objectId || existing.textCaret.head !== textCaret.head) {
        this.caretMoves.set(clientId, now);
      }

      updated.set(clientId, {
        clientId,
        user,
        cursor,
        status,
        activeObjectId,
        selectionBox,
        textCaret,
        lastUpdated: now,
        lastCursorMove: cursorMoved ? now : (existing?.lastCursorMove ?? now),
      });
    });

    // Remove cursors for disconnected clients
    for (const clientId of updated.keys()) {
      if (!activeClientIds.has(clientId)) {
        updated.delete(clientId);
      }
    }

    this.refreshRemoteSelections(updated);
    this.setRemoteCursors(updated);
    this.scheduleIdleCheck();
  }

  /** Keeps the collaborators, and draws their carets: in the texts, by the engine, and their labels here. */
  private setRemoteCursors(cursors: Map<number, UpmadeRemoteCursorState>): void {
    this.remoteCursors = cursors;
    for (const clientId of this.caretMoves.keys()) {
      if (!cursors.has(clientId)) this.caretMoves.delete(clientId);
    }
    this.core.textCaretManager?.setPeerCarets(
      Array.from(cursors.values())
        .filter(cursor => !!cursor.textCaret)
        .map(cursor => ({
          key: peerCaretKey(cursor.clientId),
          objectId: cursor.textCaret!.objectId,
          head: cursor.textCaret!.head,
          color: cursor.user.color || DEFAULT_CURSOR_COLOR,
        })),
    );
    this.updateFrameLoop();
  }

  /**
   * Finds the selection group of each collaborator. A group stamped with a client ID belongs to that tab;
   * an older group without one belongs to the user with its user ID.
   */
  private refreshRemoteSelections(cursors: Map<number, UpmadeRemoteCursorState>): void {
    const groups = (this.core.store.objects?.filter?.(object => object instanceof UpmadeSelectionGroup) ?? []) as UpmadeSelectionGroup[];
    const next = new Map<number, string[]>();
    if (groups.length > 0) {
      for (const cursor of cursors.values()) {
        const group = groups.find(
          candidate =>
            candidate.objectIds.length > 0 &&
            (candidate.clientId != null ? candidate.clientId === cursor.clientId : candidate.userId != null && candidate.userId === cursor.user.id),
        );
        if (group) next.set(cursor.clientId, group.objectIds);
      }
    }
    this.remoteSelections = next;
  }

  /**
   * World point where a collaborator's label sits while they have objects selected: above the selection's top-left corner,
   * lifted above the titlebar of a selected object whose top edge is the selection's top, like an agent's labels.
   */
  private getSelectionAnchor(cursor: UpmadeRemoteCursorState): UpmadePoint | null {
    const objectIds = this.remoteSelections.get(cursor.clientId);
    if (!objectIds || objectIds.length === 0) return null;
    const objects = this.core.store.objects;
    if (!objects) return null;
    return getSelectionLabelPoint(this.core, objectIds.map(id => objects.findById(id)));
  }

  /**
   * Where a collaborator's label sits when it isn't at their cursor: at the top-right of their caret while they edit a
   * text and the caret shows, else above their selection.
   */
  private getLabelPlacement(cursor: UpmadeRemoteCursorState): UpmadeLabelPlacement | null {
    if (cursor.textCaret) {
      const point = this.core.textCaretManager?.getPeerCaretPoint(peerCaretKey(cursor.clientId));
      const caret = point ? this.worldToScreen(point.x, point.y) : null;
      if (caret && this.isInViewport(caret.x, caret.y)) return { kind: 'caret', x: caret.x, y: caret.y };
    }
    const anchor = this.getSelectionAnchor(cursor);
    if (!anchor) return null;
    const screen = this.worldToScreen(anchor.x, anchor.y);
    return { kind: 'selection', x: screen.x, y: screen.y };
  }

  private cleanupStaleCursors() {
    const now = Date.now();
    let changed = false;
    const updated = new Map(this.remoteCursors);

    for (const [clientId, cursor] of updated) {
      if (now - cursor.lastUpdated > REMOVE_THRESHOLD_MS) {
        updated.delete(clientId);
        changed = true;
      } else if (!changed && now - cursor.lastCursorMove > STALE_THRESHOLD_MS) {
        changed = true;
      }
    }

    if (changed) {
      this.setRemoteCursors(updated);
    }
  }

  /**
   * A cursor that hasn't moved for a while fades out. While its collaborator has objects selected (their label
   * sits above the selection), it fades out sooner: it shows only while they move it, e.g. to drag the selection.
   * While their label sits at their caret, it shows only while they move it after the caret last moved: as they type,
   * the caret shows where they are.
   */
  private isStale(cursor: UpmadeRemoteCursorState, placement = this.getLabelPlacement(cursor)): boolean {
    const restingFor = Date.now() - cursor.lastCursorMove;
    if (placement?.kind === 'caret') {
      return restingFor > SELECTION_IDLE_THRESHOLD_MS || cursor.lastCursorMove <= (this.caretMoves.get(cursor.clientId) ?? 0);
    }
    if (placement?.kind === 'selection' && restingFor > SELECTION_IDLE_THRESHOLD_MS && !cursor.activeObjectId) return true;
    // A collaborator showing a status (e.g. "typing…") is active, though the pointer rests.
    return restingFor > STALE_THRESHOLD_MS && !cursor.status;
  }

  /** Re-renders once the next moving cursor of a collaborator with a selection or a caret has rested long enough to hide. */
  private scheduleIdleCheck(): void {
    this.clearIdleTimeout();
    const now = Date.now();
    let delay = Infinity;
    for (const cursor of this.remoteCursors.values()) {
      if (!this.remoteSelections.has(cursor.clientId) && !cursor.textCaret) continue;
      const idleIn = cursor.lastCursorMove + SELECTION_IDLE_THRESHOLD_MS - now;
      if (idleIn >= 0) delay = Math.min(delay, idleIn);
    }
    if (delay === Infinity) return;
    this.idleTimeoutId = setTimeout(() => {
      this.idleTimeoutId = undefined;
      this.objectVersion++;
    }, delay + 1);
  }

  private clearIdleTimeout(): void {
    if (this.idleTimeoutId !== undefined) {
      clearTimeout(this.idleTimeoutId);
      this.idleTimeoutId = undefined;
    }
  }

  /**
   * Remote changes move drawing tips and selected objects, and select or deselect objects
   * (selection groups live in the document), so labels and cursors are re-derived.
   *
   * Queued for Stencil's next write phase, which batches rapid Yjs updates into one write and is the phase the
   * engine draws the moved objects and their selection boxes in. Labels then move in the same frame as their
   * selection, not a frame (or a re-render) later.
   */
  private handleRemoteObjectChange(): void {
    if (this.remoteCursors.size === 0) return;
    if (this.isObjectChangeQueued) return;
    this.isObjectChangeQueued = true;
    writeTask(() => {
      if (!this.isObjectChangeQueued) return; // Disconnected in the meantime.
      this.isObjectChangeQueued = false;
      this.writeObjectChange();
    });
  }

  /**
   * Moves the labels above collaborators' selections in place while their objects are dragged. Re-renders only
   * when a label appears or goes, or a drawing tip moves a cursor.
   */
  private writeObjectChange(): void {
    this.refreshRemoteSelections(this.remoteCursors);
    this.scheduleIdleCheck();

    const tracksObject = Array.from(this.remoteCursors.values()).some(cursor => !!cursor.activeObjectId);
    if (tracksObject || !this.writeLabelPlacements()) this.objectVersion++;
  }

  /**
   * Moves the labels at collaborators' carets and above their selections in place.
   * @returns false when a label appears, goes, or moves between caret and selection, which takes a re-render
   */
  private writeLabelPlacements(): boolean {
    const placements = new Map<number, UpmadeLabelPlacement>();
    for (const cursor of this.remoteCursors.values()) {
      const placement = this.getLabelPlacement(cursor);
      if (placement) placements.set(cursor.clientId, placement);
    }
    if (placements.size !== this.renderedLabelPlacements.size) return false;
    for (const [clientId, placement] of placements) {
      const rendered = this.renderedLabelPlacements.get(clientId);
      const element = this.getLabelElements(placement.kind).get(clientId);
      if (!rendered || rendered.kind !== placement.kind || !element) return false;
      if (rendered.x !== placement.x || rendered.y !== placement.y) {
        this.writeLabelPosition(element, placement);
        this.renderedLabelPlacements.set(clientId, placement);
      }
    }
    return true;
  }

  private getLabelElements(kind: UpmadeLabelPlacement['kind']): Map<number, HTMLElement> {
    return kind === 'caret' ? this.caretLabelElements : this.selectionLabelElements;
  }

  private writeLabelPosition(element: HTMLElement, position: UpmadePoint): void {
    element.style.transform = `translate(${position.x}px, ${position.y}px)`;
  }

  /**
   * Keeps the element of a collaborator's label at their caret or selection, and writes the rendered position onto it:
   * a position written in place may differ from the one Stencil last rendered, so a re-render to that one would not
   * apply it.
   */
  private setLabelElement(clientId: number, placement: UpmadeLabelPlacement, element: HTMLElement | null | undefined): void {
    const elements = this.getLabelElements(placement.kind);
    if (element) {
      elements.set(clientId, element);
      this.writeLabelPosition(element, placement);
    } else {
      elements.delete(clientId);
    }
  }

  /**
   * While collaborators edit texts, their labels follow their carets every frame: the carets move as they type, and the
   * engine measures them in the frame after.
   */
  private updateFrameLoop(): void {
    const isNeeded = Array.from(this.remoteCursors.values()).some(cursor => !!cursor.textCaret);
    if (!isNeeded) {
      this.stopFrameLoop();
    } else if (!this.frameId && typeof requestAnimationFrame === 'function') {
      this.frameId = requestAnimationFrame(this.handleFrame);
    }
  }

  private readonly handleFrame = (): void => {
    this.frameId = 0;
    if (!this.isFrameQueued) {
      this.isFrameQueued = true;
      // In Stencil's write phase, which the engine draws the texts in.
      writeTask(() => {
        if (!this.isFrameQueued) return; // Stopped in the meantime.
        this.isFrameQueued = false;
        if (!this.writeLabelPlacements()) this.objectVersion++;
      });
    }
    this.updateFrameLoop();
  };

  private stopFrameLoop(): void {
    if (this.frameId && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.frameId);
    }
    this.frameId = 0;
    this.isFrameQueued = false;
  }

  private getActiveObjectTip(objectId: string): { x: number; y: number } | null {
    // While a collaborator draws a stroke it is not a workspace object yet, only shared through awareness. Past the
    // points that are shared it ends short of their pointer: the shared cursor, which comes with it, is closer.
    const objects = this.core.store.objects;
    let obj = objects?.findById(objectId);
    if (!obj) {
      if (objects?.isRemotePendingTruncated?.(objectId)) return null;
      obj = objects?.findRemotePendingById?.(objectId);
    }
    if (!obj) return null;

    if (obj instanceof UpmadePath && !obj.isCompleted) {
      const lastPoint = obj.points[obj.points.length - 1];
      if (!lastPoint) return null;
      return {
        x: (lastPoint[0] - obj.x) / obj.scale + obj.translateX,
        y: (lastPoint[1] - obj.y) / obj.scale + obj.translateY,
      };
    }

    if (obj instanceof UpmadeLine && !obj.isCompleted) {
      return {
        x: (obj.endX - obj.x) / obj.scale + obj.translateX,
        y: (obj.endY - obj.y) / obj.scale + obj.translateY,
      };
    }

    // Shapes normalize their bounding box (x/y always top-left, width/height
    // always positive), so we can't determine which corner the user is actively
    // dragging. Fall back to the throttled awareness cursor position instead.

    return null;
  }

  private worldToScreen(worldX: number, worldY: number): { x: number; y: number } {
    return UpmadeViewportOverlayHelper.worldToScreen(this.core.store.state, worldX, worldY);
  }

  private isInViewport(screenX: number, screenY: number): boolean {
    return UpmadeViewportOverlayHelper.isInViewport(this.core.store.state, screenX, screenY);
  }

  /** A button on a collaborator's label was clicked. */
  private handleAction(cursor: UpmadeRemoteCursorState, action: UpmadeCursorLabelAction, button: HTMLElement) {
    runCursorLabelAction(this.core, action, {
      actionId: action.id,
      cursorKind: 'user',
      userId: cursor.user.id,
      clientId: cursor.clientId,
      anchorRect: button.getBoundingClientRect(),
    });
  }

  private getUserDisplayName(user: IUpmadeUser): string {
    if (user.displayName) return user.displayName;
    if (user.firstName || user.lastName) {
      return [user.firstName, user.lastName].filter(Boolean).join(' ');
    }
    return 'Unknown';
  }

  render() {
    // Read reactive viewport state so Stencil re-renders on pan/zoom
    const _scale = this.core.store.state.scale;
    const _tx = this.core.store.state.translateX;
    const _ty = this.core.store.state.translateY;

    // Suppress unused variable warnings — these reads trigger Stencil reactivity
    void _scale;
    void _tx;
    void _ty;
    void this.objectVersion;

    const cursors = Array.from(this.remoteCursors.values());
    // Where each collaborator's label sits when it isn't at their cursor: at their caret, or above their selection.
    const placements = new Map<number, UpmadeLabelPlacement>();
    for (const cursor of cursors) {
      const placement = this.getLabelPlacement(cursor);
      if (placement) placements.set(cursor.clientId, placement);
    }
    this.renderedLabelPlacements.clear();
    placements.forEach((placement, clientId) => this.renderedLabelPlacements.set(clientId, placement));

    return (
      <Host>
        {cursors.map(remoteCursor => {
          if (!remoteCursor.cursor) return null;

          const color = remoteCursor.user.color || DEFAULT_CURSOR_COLOR;
          // While the collaborator edits a text or has objects selected, the label sits at their caret or above the selection instead
          const placement = placements.get(remoteCursor.clientId) ?? null;

          // When a remote user is actively drawing, derive cursor position from
          // the object's latest coordinates (synced via Yjs) instead of the
          // throttled awareness cursor position
          let screen: { x: number; y: number };
          let trackingObject = false;
          if (remoteCursor.activeObjectId) {
            const tip = this.getActiveObjectTip(remoteCursor.activeObjectId);
            if (tip) {
              trackingObject = true;
              screen = this.worldToScreen(tip.x, tip.y);
            } else {
              screen = this.worldToScreen(remoteCursor.cursor.x, remoteCursor.cursor.y);
            }
          } else {
            screen = this.worldToScreen(remoteCursor.cursor.x, remoteCursor.cursor.y);
          }

          const inViewport = this.isInViewport(screen.x, screen.y);
          const stale = this.isStale(remoteCursor, placement);

          if (inViewport) {
            return this.renderCursor(remoteCursor, screen.x, screen.y, color, stale, trackingObject, placement?.kind);
          }

          if (this.showEdgeIndicators) {
            return this.renderEdgeIndicator(remoteCursor, screen.x, screen.y, color, stale, trackingObject);
          }

          return null;
        })}
        {cursors.map(remoteCursor => {
          // A collaborator's label sits at the top-right of their caret while they edit a text, else above the top-left
          // corner of their selection, while the cursor stays with the pointer
          const clientId = remoteCursor.clientId;
          const placement = placements.get(clientId);
          if (!placement) return null;

          return (
            <div
              key={`${placement.kind}-label-${clientId}`}
              class={placement.kind === 'caret' ? 'awareness-caret-label' : 'awareness-selection-label'}
              style={{ transform: `translate(${placement.x}px, ${placement.y}px)` }}
              ref={el => this.setLabelElement(clientId, placement, el)}
            >
              <CursorLabel
                text={this.getUserDisplayName(remoteCursor.user)}
                status={remoteCursor.status}
                icon={remoteCursor.user.cursorIcon}
                color={remoteCursor.user.color || DEFAULT_CURSOR_COLOR}
                actions={this.labelActions}
                onAction={(action, button) => this.handleAction(remoteCursor, action, button)}
              />
            </div>
          );
        })}
        {cursors.map(remoteCursor => {
          if (!remoteCursor.selectionBox) return null;

          const color = remoteCursor.user.color || DEFAULT_CURSOR_COLOR;
          const box = remoteCursor.selectionBox;
          const topLeft = this.worldToScreen(box.x, box.y);
          const { scale } = this.core.store.state;
          const screenWidth = box.width * scale;
          const screenHeight = box.height * scale;

          return (
            <div
              key={`selection-box-${remoteCursor.clientId}`}
              class="remote-selection-box"
              style={{
                transform: `translate(${topLeft.x}px, ${topLeft.y}px)`,
                width: `${screenWidth}px`,
                height: `${screenHeight}px`,
                backgroundColor: `color-mix(in srgb, ${color} 20%, transparent)`,
                borderColor: `color-mix(in srgb, ${color} 50%, transparent)`,
              }}
            ></div>
          );
        })}
      </Host>
    );
  }

  private renderCursor(
    cursor: UpmadeRemoteCursorState,
    screenX: number,
    screenY: number,
    color: string,
    stale: boolean,
    trackingObject: boolean,
    labelElsewhere?: UpmadeLabelPlacement['kind'],
  ) {
    return (
      <div
        key={`cursor-${cursor.clientId}`}
        class={{
          'awareness-cursor': true,
          stale,
          'tracking-object': trackingObject,
          'is-selecting': labelElsewhere === 'selection',
          'is-at-caret': labelElsewhere === 'caret',
        }}
        style={{ transform: `translate(${screenX}px, ${screenY}px)` }}
      >
        <CursorArrow color={color} />
        {!labelElsewhere && (
          <CursorLabel
            text={this.getUserDisplayName(cursor.user)}
            status={cursor.status}
            icon={cursor.user.cursorIcon}
            color={color}
            actions={this.labelActions}
            onAction={(action, button) => this.handleAction(cursor, action, button)}
          />
        )}
      </div>
    );
  }

  private renderEdgeIndicator(
    cursor: UpmadeRemoteCursorState,
    screenX: number,
    screenY: number,
    color: string,
    stale: boolean,
    trackingObject: boolean,
  ) {
    const clamped = UpmadeViewportOverlayHelper.clampToEdge(this.core.store.state, screenX, screenY, this.edgeIndicatorPadding);
    const displayName = this.getUserDisplayName(cursor.user);

    return (
      <EdgeIndicator
        indicatorKey={`edge-${cursor.clientId}`}
        x={clamped.x}
        y={clamped.y}
        angle={clamped.angle}
        edge={clamped.edge}
        color={color}
        label={UpmadeViewportOverlayHelper.getInitials(displayName)}
        icon={cursor.user.cursorIcon}
        classes={{ stale, 'tracking-object': trackingObject }}
      />
    );
  }
}

/** The key of a collaborator's caret in the engine's caret manager. */
function peerCaretKey(clientId: number): string {
  return `u:${clientId}`;
}

/** A collaborator's caret from their awareness state, if well formed. */
function parseTextCaret(raw: unknown): UpmadeRemoteTextCaret | null {
  if (!raw || typeof raw !== 'object') return null;
  const { objectId, head } = raw as Record<string, unknown>;
  if (typeof objectId !== 'string' || objectId.length === 0 || objectId.length > MAX_OBJECT_ID_LENGTH) return null;
  if (typeof head !== 'number' || !Number.isFinite(head) || head < 0) return null;
  return { objectId, head: Math.floor(head) };
}
