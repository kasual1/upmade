import { Component, Host, Prop, State, h, writeTask } from '@stencil/core';
import {
  UpmadeCore,
  UpmadePath,
  UpmadeLine,
  UpmadePoint,
  UpmadeRemoteCursorState,
  UpmadeSelectionGroup,
  UpmadeCursorLabelAction,
  runCursorLabelAction,
  IUpmadeUser,
  UpmadeViewportOverlayHelper,
  getSelectionLabelPoint,
} from '@upmade/core';
import { CursorArrow, CursorLabel, EdgeIndicator } from '../shared/cursor/cursor-visuals';

const STALE_THRESHOLD_MS = 10_000;
/** How long the cursor of a collaborator with a selection may rest before it hides; their label stays above the selection. */
const SELECTION_IDLE_THRESHOLD_MS = 1_500;
const REMOVE_THRESHOLD_MS = 30_000;
const CLEANUP_INTERVAL_MS = 3_000;
/** Color of a collaborator whose user state has none. */
const DEFAULT_CURSOR_COLOR = '#6B7280';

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
  /** Screen positions the labels above collaborators' selections were last drawn at, by awareness client ID. */
  private readonly renderedLabelPositions = new Map<number, UpmadePoint>();

  private cleanupIntervalId: ReturnType<typeof setInterval> | undefined;
  private isObjectChangeQueued = false;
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

      const existing = updated.get(clientId);
      const cursorMoved =
        !existing ||
        !existing.cursor !== !cursor ||
        (cursor && existing.cursor && (cursor.x !== existing.cursor.x || cursor.y !== existing.cursor.y));

      updated.set(clientId, {
        clientId,
        user,
        cursor,
        status,
        activeObjectId,
        selectionBox,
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
    this.remoteCursors = updated;
    this.scheduleIdleCheck();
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
      this.remoteCursors = updated;
    }
  }

  /**
   * A cursor that hasn't moved for a while fades out. While its collaborator has objects selected (their label
   * sits above the selection), it fades out sooner: it shows only while they move it, e.g. to drag the selection.
   */
  private isStale(cursor: UpmadeRemoteCursorState): boolean {
    const restingFor = Date.now() - cursor.lastCursorMove;
    if (this.isIdleAtSelection(cursor, restingFor)) return true;
    // A collaborator showing a status (e.g. "typing…") is active, though the pointer rests.
    return restingFor > STALE_THRESHOLD_MS && !cursor.status;
  }

  private isIdleAtSelection(cursor: UpmadeRemoteCursorState, restingFor: number): boolean {
    return restingFor > SELECTION_IDLE_THRESHOLD_MS && !cursor.activeObjectId && !!this.getSelectionAnchor(cursor);
  }

  /** Re-renders once the next moving cursor of a collaborator with a selection has rested long enough to hide. */
  private scheduleIdleCheck(): void {
    this.clearIdleTimeout();
    const now = Date.now();
    let delay = Infinity;
    for (const cursor of this.remoteCursors.values()) {
      if (!this.remoteSelections.has(cursor.clientId)) continue;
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

    const anchors = new Map<number, UpmadePoint>();
    let tracksObject = false;
    for (const cursor of this.remoteCursors.values()) {
      if (cursor.activeObjectId) tracksObject = true;
      const anchor = this.getSelectionAnchor(cursor);
      if (anchor) anchors.set(cursor.clientId, this.worldToScreen(anchor.x, anchor.y));
    }

    let needsRender = tracksObject || anchors.size !== this.renderedLabelPositions.size;
    for (const [clientId, position] of anchors) {
      if (needsRender) break;
      const rendered = this.renderedLabelPositions.get(clientId);
      const element = this.selectionLabelElements.get(clientId);
      if (!rendered || !element) {
        needsRender = true;
      } else if (rendered.x !== position.x || rendered.y !== position.y) {
        this.writeSelectionLabelPosition(element, position);
        this.renderedLabelPositions.set(clientId, position);
      }
    }

    if (needsRender) this.objectVersion++;
  }

  private writeSelectionLabelPosition(element: HTMLElement, position: UpmadePoint): void {
    element.style.transform = `translate(${position.x}px, ${position.y}px)`;
  }

  /**
   * Keeps the element of a collaborator's selection label, and writes the rendered position onto it: a position
   * written in place may differ from the one Stencil last rendered, so a re-render to that one would not apply it.
   */
  private setSelectionLabelElement(clientId: number, element: HTMLElement | null | undefined, position: UpmadePoint): void {
    if (element) {
      this.selectionLabelElements.set(clientId, element);
      this.writeSelectionLabelPosition(element, position);
    } else {
      this.selectionLabelElements.delete(clientId);
    }
  }

  private getActiveObjectTip(objectId: string): { x: number; y: number } | null {
    const obj = this.core.store.objects?.findById(objectId);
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
    this.renderedLabelPositions.clear();

    return (
      <Host>
        {cursors.map(remoteCursor => {
          if (!remoteCursor.cursor) return null;

          const color = remoteCursor.user.color || DEFAULT_CURSOR_COLOR;
          // While the collaborator has objects selected, the label sits above the selection instead
          const showLabel = !this.getSelectionAnchor(remoteCursor);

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
          const stale = this.isStale(remoteCursor);

          if (inViewport) {
            return this.renderCursor(remoteCursor, screen.x, screen.y, color, stale, trackingObject, showLabel);
          }

          if (this.showEdgeIndicators) {
            return this.renderEdgeIndicator(remoteCursor, screen.x, screen.y, color, stale, trackingObject);
          }

          return null;
        })}
        {cursors.map(remoteCursor => {
          // A collaborator's label sits above the top-left corner of their selection, while the cursor stays with the pointer
          const selectionAnchor = this.getSelectionAnchor(remoteCursor);
          if (!selectionAnchor) return null;

          const anchor = this.worldToScreen(selectionAnchor.x, selectionAnchor.y);
          const clientId = remoteCursor.clientId;
          this.renderedLabelPositions.set(clientId, anchor);
          return (
            <div
              key={`selection-label-${clientId}`}
              class="awareness-selection-label"
              style={{ transform: `translate(${anchor.x}px, ${anchor.y}px)` }}
              ref={el => this.setSelectionLabelElement(clientId, el, anchor)}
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
    showLabel: boolean = true,
  ) {
    return (
      <div
        key={`cursor-${cursor.clientId}`}
        class={{ 'awareness-cursor': true, stale, 'tracking-object': trackingObject, 'is-selecting': !showLabel }}
        style={{ transform: `translate(${screenX}px, ${screenY}px)` }}
      >
        <CursorArrow color={color} />
        {showLabel && (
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
