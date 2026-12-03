import { Component, Element, Host, Prop, State, Watch, h, writeTask } from '@stencil/core';
import { UpmadeCore, UpmadeAgenticCursor, UpmadeLine, UpmadePoint, UpmadeViewportOverlayHelper, getSelectionLabelPoint } from '@upmade/core';
import { CursorArrow, CursorLabel, EdgeIndicator } from '../shared/cursor/cursor-visuals';
import { runCursorLabelAction, UpmadeCursorLabelAction } from '@upmade/core';

/**
 * A cursor to draw: a local agent (key = its ID) or a collaborator's agent (key = `r:<client>:<id>`), which is `home`
 * while its owner sent it home.
 */
type DrawnCursor = UpmadeAgenticCursor & { key: string; isRemote?: boolean; home?: boolean };

interface RenderedPosition {
  x: number;
  y: number;
  inViewport: boolean;
  /** Whether the arrow was hidden: the agent was idle with its labels above its selection. */
  idle: boolean;
  /** Whether the cursor was hidden behind the agents' home (the chat box). */
  behindHome: boolean;
  /** Whether the cursor was faded out: the agent had been idle for a while. */
  faded: boolean;
  /** Whether the cursor was fading out as its agent went home (a collaborator's agent). */
  home: boolean;
}

/** How long an agent idles before its cursor fades out, when `--upmade-agentic-cursor-fade-delay` is not set. */
const DEFAULT_FADE_DELAY_MS = 3_500;

/** Reads a CSS time (`10s`, `500ms`) in milliseconds; `none` never fades. `undefined` when not set or not a time. */
const parseCssTime = (value: string): number | undefined => {
  const text = value.trim().toLowerCase();
  if (!text) return undefined;
  if (text === 'none') return Infinity;
  const match = /^([\d.]+)(ms|s)$/.exec(text);
  if (!match) return undefined;
  const amount = parseFloat(match[1]) * (match[2] === 's' ? 1000 : 1);
  return Number.isFinite(amount) ? amount : undefined;
};

/**
 * How long a collaborator's agent that went home takes to fade out, and to fade in when it is back, when
 * `--upmade-agentic-cursor-fade-duration` is not set.
 */
const DEFAULT_FADE_DURATION_MS = 600;

/** Size of the engine's selection handles when `--upmade-selection-handle-size` is not set. */
const DEFAULT_HANDLE_SIZE_PX = 6;

/**
 * Renders the cursors of the local agents (`UpmadeAgenticCursorManager`) and of collaborators' agents
 * (`UpmadeRemoteAgentManager`), the outlines of the objects each agent has selected and, while an agent rotates an
 * object, its rotation handle (with `showRotationHandles`, like a person's selection of one object, always). While an agent has objects selected, its labels sit above
 * the top-left corner of the selection, while the arrow stays at the cursor until the agent is idle (no action,
 * movement or press); on deselect the labels return to the arrow, which shows again. Everything is keyed by the cursor key, so the same agent ID
 * in two tabs never collides.
 *
 * Like a person's cursor, the cursor of an agent that has been idle for a while (no action, movement, press or status,
 * for `--upmade-agentic-cursor-fade-delay`, 3.5s by default) fades, its edge indicator and labels with it. Unlike a
 * person's, it stays faintly visible (`--upmade-agentic-cursor-faded-opacity`, 0.5) and clickable, and so do the
 * outlines and handle of its selection. It shows fully again
 * as soon as the agent acts. The `activeAgentId` agent never fades.
 *
 * A collaborator's agent that its owner sent home (e.g. with the "X" on its label) does not fly to its chip, which
 * shows only on the owner's screen: it fades out where it is, over `--upmade-agentic-cursor-fade-duration` (600ms),
 * labels and the outlines and handle of its selection with it, even when its owner removes it meanwhile. It stays hidden
 * until its first flight out from home ends, and fades in there.
 *
 * Structural changes (added/removed cursors, name, color, icon, status, selections) re-render through
 * Stencil. Per-frame movement of on-screen cursors, outlines and handles is written directly to the
 * elements, in Stencil's write phase: the engine renders objects there too, so an outline is drawn in
 * the same frame as the object state it follows and never runs ahead of the object.
 */
@Component({
  tag: 'upmade-agentic-cursors',
  styleUrls: ['../shared/cursor/cursor-visuals.css', 'upmade-agentic-cursors.css'],
  shadow: true,
})
export class UpmadeAgenticCursors {
  @Element() host?: HTMLElement;

  @Prop() core!: UpmadeCore;
  /** The local agent the user works with (in the editor: the one selected above the chat box); its cursor never fades. */
  @Prop() activeAgentId?: string | null;

  /** The agent that was active fades out at once, unless it is still at work: then once it is done, as usual. */
  @Watch('activeAgentId')
  handleActiveAgentChange(_next?: string | null, previous?: string | null) {
    if (previous) this.lastActiveAt.set(previous, -Infinity);
  }
  @Prop() showEdgeIndicators: boolean = true;
  @Prop() edgeIndicatorPadding: number = 8;
  /**
   * Whether a selection of one object shows its rotation handle, like a person's. Off by default: an agent's selection
   * shows the handle only while the agent rotates the object.
   */
  @Prop() showRotationHandles: boolean = false;

  @State() version: number = 0;

  private readonly cursorElements = new Map<string, HTMLElement>();
  private readonly renderedPositions = new Map<string, RenderedPosition>();
  /** Labels shown above a selection, by cursor key. */
  private readonly selectionLabelElements = new Map<string, HTMLElement>();
  /** Screen point of each rendered selection label, by cursor key; absent when the labels are at the arrow. */
  private readonly renderedLabelPositions = new Map<string, UpmadePoint>();
  private readonly selectionElements = new Map<string, SVGPolygonElement>();
  /** Press count whose ripple has played per cursor, so re-created cursor elements don't replay it. */
  private readonly playedPressCounts = new Map<string, number>();
  private readonly renderedSelectionPoints = new Map<string, string>();
  private readonly handleElements = new Map<string, { stem?: SVGLineElement; knob?: SVGCircleElement }>();
  private readonly renderedHandleGeometry = new Map<string, string>();
  /** Keys of the rendered outlines and handles; a change re-renders. */
  private renderedSelectionKeys = '';
  private unsubscribers: (() => void)[] = [];
  /** Whether a frame is waiting for Stencil's write phase; both managers' frame loops share it. */
  private isFrameQueued = false;
  /** When each cursor last acted (or was first seen), by cursor key. */
  private readonly lastActiveAt = new Map<string, number>();
  /** Re-renders when the next cursor is due to fade out. */
  private fadeTimer?: ReturnType<typeof setTimeout>;
  private fadeTimerAt = Infinity;
  /** The fade delay read on the last render. */
  private fadeDelay = DEFAULT_FADE_DELAY_MS;
  /** The fade duration read on the last render. */
  private fadeDuration = DEFAULT_FADE_DURATION_MS;
  /**
   * Collaborators' agents that went home, by cursor key: since when (`-Infinity` when they were not shown then, so
   * they hide at once) and how they show while they fade out, also once their owner removed them.
   */
  private readonly homeFades = new Map<string, { since: number; cursor: DrawnCursor }>();
  /**
   * When collaborators' agents that are back from home started to fade in, by cursor key. Elements drawn for them later
   * (e.g. its edge indicator as it leaves the view) join the fade where it is, so they all end together.
   */
  private readonly returningSince = new Map<string, number>();
  /** The remote agent manager's `generation` last seen: it changes on a workspace switch. */
  private remoteGeneration?: number;
  /** Re-renders when the next agent has faded out going home, or in coming back. */
  private homeTimer?: ReturnType<typeof setTimeout>;
  private homeTimerAt = Infinity;

  connectedCallback() {
    const local = this.core.agenticCursorManager;
    const remote = this.core.remoteAgentManager;
    const onChange = () => {
      this.version++;
    };
    // Both managers run frame loops. A frame only writes positions that changed, so a second call is cheap.
    const onFrame = () => this.handleFrame();
    this.unsubscribers = [local.onChange(onChange), local.onFrame(onFrame)];
    if (remote) {
      this.unsubscribers.push(remote.onChange(onChange), remote.onFrame(onFrame));
    }
  }

  disconnectedCallback() {
    this.unsubscribers.forEach(unsubscribe => unsubscribe());
    this.unsubscribers = [];
    this.clearFadeTimer();
    this.clearHomeTimer();
  }

  /** Local cursors first, then collaborators' agents. */
  private getLiveCursors(): DrawnCursor[] {
    const local: DrawnCursor[] = this.core.agenticCursorManager.getAll().map(cursor => ({ ...cursor, key: cursor.id }));
    const remote: DrawnCursor[] = this.core.remoteAgentManager?.getAll() ?? [];
    return [...local, ...remote];
  }

  /** The live cursors, then those of collaborators' agents that were removed while they faded out going home. */
  private getCursors(): DrawnCursor[] {
    const live = this.getLiveCursors();
    if (this.homeFades.size === 0) return live;
    const keys = new Set(live.map(cursor => cursor.key));
    const gone = Array.from(this.homeFades.entries())
      .filter(([key]) => !keys.has(key))
      .map(([, fade]) => fade.cursor);
    return [...live, ...gone];
  }

  /**
   * Queues the frame for Stencil's next write phase instead of writing right away. Agent actions change
   * objects in the cursor loop, and the engine renders those changes in that write phase; writing now
   * would draw outlines, handles and cursors one frame ahead of the objects they belong to.
   */
  private handleFrame() {
    if (this.isFrameQueued) return;
    this.isFrameQueued = true;
    writeTask(() => {
      this.isFrameQueued = false;
      // Removed before the write phase: nothing to draw.
      if (this.unsubscribers.length > 0) this.writeFrame();
    });
  }

  private writeFrame() {
    const state = this.core.store.state;
    let needsRender = false;
    const now = Date.now();
    // A collaborator's agent that went home and has faded out is not drawn (see `render()`).
    if (this.forgetLeftWorkspace()) needsRender = true;
    const cursorsList = this.getCursors().filter(cursor => this.isShown(cursor, now));
    // Read on render only: frames must not recompute styles.
    const fadeDelay = this.fadeDelay;

    // Selection outlines and handles follow their objects (drags, remote changes, pan and zoom).
    const selections = this.collectSelections(cursorsList);
    const handles = this.collectRotationHandles(cursorsList);
    if (this.getSelectionKeys(selections, handles) !== this.renderedSelectionKeys) {
      needsRender = true;
    } else {
      for (const selection of selections) {
        if (this.renderedSelectionPoints.get(selection.key) === selection.points) continue;
        const element = this.selectionElements.get(selection.key);
        if (element) {
          element.setAttribute('points', selection.points);
          this.renderedSelectionPoints.set(selection.key, selection.points);
        } else {
          needsRender = true;
        }
      }
      for (const handle of handles) {
        if (this.renderedHandleGeometry.get(handle.key) === handle.geometry) continue;
        const { stem, knob } = this.handleElements.get(handle.key) ?? {};
        if (stem && knob) {
          stem.setAttribute('x1', `${handle.x1}`);
          stem.setAttribute('y1', `${handle.y1}`);
          stem.setAttribute('x2', `${handle.x2}`);
          stem.setAttribute('y2', `${handle.y2}`);
          knob.setAttribute('cx', `${handle.x2}`);
          knob.setAttribute('cy', `${handle.y2}`);
          this.renderedHandleGeometry.set(handle.key, handle.geometry);
        } else {
          needsRender = true;
        }
      }
    }

    for (const cursor of cursorsList) {
      if (!cursor.visible) continue;

      // Labels above a selection follow the selection, or move back to the arrow on deselect.
      const label = this.getSelectionLabelPosition(cursor);
      const renderedLabel = this.renderedLabelPositions.get(cursor.key);
      if (!label !== !renderedLabel) {
        needsRender = true;
      } else if (label && renderedLabel && (label.x !== renderedLabel.x || label.y !== renderedLabel.y)) {
        const labelElement = this.selectionLabelElements.get(cursor.key);
        if (labelElement) {
          labelElement.style.transform = `translate(${label.x}px, ${label.y}px)`;
          this.renderedLabelPositions.set(cursor.key, label);
        } else {
          needsRender = true;
        }
      }

      const screen = UpmadeViewportOverlayHelper.worldToScreen(state, cursor.position.x, cursor.position.y);
      const inViewport = UpmadeViewportOverlayHelper.isInViewport(state, screen.x, screen.y);
      const previous = this.renderedPositions.get(cursor.key);
      const idle = !!label && this.isIdle(cursor);
      const behindHome = this.isBehindHome(cursor, screen);
      const home = !!cursor.home;
      const faded = !home && this.isFaded(cursor, now, fadeDelay);

      if (previous && (previous.idle !== idle || previous.behindHome !== behindHome || previous.faded !== faded || previous.home !== home)) {
        // Hidden in this very frame as the tip reaches the chip, not a frame later with the re-render.
        if (behindHome && !previous.behindHome) this.cursorElements.get(cursor.key)?.classList.add('is-behind-home');
        needsRender = true;
        continue;
      }
      if (previous && previous.x === screen.x && previous.y === screen.y) continue;

      const element = this.cursorElements.get(cursor.key);
      if (inViewport && previous?.inViewport && element) {
        element.style.transform = `translate(${screen.x}px, ${screen.y}px)`;
        this.renderedPositions.set(cursor.key, { x: screen.x, y: screen.y, inViewport, idle, behindHome, faded, home });
      } else {
        needsRender = true;
      }
    }

    if (needsRender) {
      this.version++;
    }
  }

  render() {
    void this.version;
    const state = this.core.store.state;
    const now = Date.now();
    const fadeDuration = (this.fadeDuration = this.getFadeDuration());
    this.forgetLeftWorkspace();
    this.updateHomeFades(this.getLiveCursors(), now, fadeDuration);
    const all = this.getCursors();
    // A collaborator's agent that went home shows only while it fades out.
    const cursors = all.filter(cursor => cursor.visible && this.isShown(cursor, now));
    const homeKeys = new Set(cursors.filter(cursor => cursor.home).map(cursor => cursor.key));
    const returningKeys = new Set(Array.from(this.returningSince.keys()));
    const returnStyle = (key: string): Record<string, string> =>
      this.returningSince.has(key) ? { '--agentic-cursor-return-delay': `${this.returningSince.get(key)! - now}ms` } : {};
    this.scheduleHome(now);

    const renderedKeys = new Set(cursors.map(cursor => cursor.key));
    for (const key of Array.from(this.renderedPositions.keys())) {
      if (!renderedKeys.has(key)) this.renderedPositions.delete(key);
    }
    // A hidden or removed cursor starts afresh when it shows again.
    for (const key of Array.from(this.lastActiveAt.keys())) {
      if (!renderedKeys.has(key)) this.lastActiveAt.delete(key);
    }
    const fadeDelay = (this.fadeDelay = this.getFadeDelay());
    const fadedKeys = new Set(cursors.filter(cursor => !cursor.home && this.isFaded(cursor, now, fadeDelay)).map(cursor => cursor.key));
    this.scheduleFade(
      cursors.filter(cursor => !cursor.home),
      now,
      fadeDelay,
    );
    const labels = cursors
      .map(cursor => ({ cursor, position: this.getSelectionLabelPosition(cursor) }))
      .filter((label): label is { cursor: DrawnCursor; position: UpmadePoint } => !!label.position && this.hasLabels(label.cursor));
    this.renderedLabelPositions.clear();
    labels.forEach(label => this.renderedLabelPositions.set(label.cursor.key, label.position));

    // Presses made before a cursor was first seen (or while it was hidden) don't ripple later.
    const existingKeys = new Set(all.map(cursor => cursor.key));
    for (const key of Array.from(this.playedPressCounts.keys())) {
      if (!existingKeys.has(key)) this.playedPressCounts.delete(key);
    }
    for (const cursor of all) {
      if (!this.playedPressCounts.has(cursor.key)) {
        this.playedPressCounts.set(cursor.key, cursor.isPressed ? cursor.pressCount - 1 : cursor.pressCount);
      } else if (!cursor.visible || !this.isShown(cursor, now)) {
        this.playedPressCounts.set(cursor.key, cursor.pressCount);
      }
    }

    const selections = this.collectSelections(cursors);
    const handles = this.collectRotationHandles(cursors);
    this.renderedSelectionKeys = this.getSelectionKeys(selections, handles);
    this.renderedSelectionPoints.clear();
    selections.forEach(selection => this.renderedSelectionPoints.set(selection.key, selection.points));
    this.renderedHandleGeometry.clear();
    handles.forEach(handle => this.renderedHandleGeometry.set(handle.key, handle.geometry));
    const handleRadius = handles.length > 0 ? this.getHandleRadius() : 0;

    return (
      <Host>
        {(selections.length > 0 || handles.length > 0) && (
          <svg class="agentic-selections" aria-hidden="true">
            {selections.map(selection => (
              <polygon
                key={`agentic-selection-${selection.key}`}
                class={{
                  'agentic-selection': true,
                  'is-remote': selection.isRemote,
                  'is-faded': fadedKeys.has(selection.cursorKey),
                  'is-home': homeKeys.has(selection.cursorKey),
                  'is-returning': returningKeys.has(selection.cursorKey),
                }}
                data-cursor-id={selection.cursorId}
                data-object-id={selection.objectId}
                points={selection.points}
                style={{ '--agentic-cursor-color': selection.color, ...returnStyle(selection.cursorKey) }}
                ref={el => this.setSelectionElement(selection.key, el as SVGPolygonElement | undefined)}
              />
            ))}
            {/* After the outlines, so a handle is never hidden behind another agent's outline. */}
            {handles.map(handle => (
              <g
                key={`agentic-rotation-handle-${handle.key}`}
                class={{
                  'agentic-rotation-handle': true,
                  'is-remote': handle.isRemote,
                  'is-faded': fadedKeys.has(handle.cursorKey),
                  'is-home': homeKeys.has(handle.cursorKey),
                  'is-returning': returningKeys.has(handle.cursorKey),
                }}
                data-cursor-id={handle.cursorId}
                data-object-id={handle.objectId}
                style={{ '--agentic-cursor-color': handle.color, ...returnStyle(handle.cursorKey) }}
              >
                <line
                  class="agentic-rotation-handle-stem"
                  x1={handle.x1}
                  y1={handle.y1}
                  x2={handle.x2}
                  y2={handle.y2}
                  ref={el => this.setHandleElement(handle.key, 'stem', el as SVGLineElement | undefined)}
                />
                <circle
                  class="agentic-rotation-handle-knob"
                  cx={handle.x2}
                  cy={handle.y2}
                  r={handleRadius}
                  ref={el => this.setHandleElement(handle.key, 'knob', el as SVGCircleElement | undefined)}
                />
              </g>
            ))}
          </svg>
        )}
        {labels.map(({ cursor, position }) => (
          <div
            key={`agentic-selection-label-${cursor.key}`}
            class={{
              'agentic-selection-label': true,
              'is-remote': !!cursor.isRemote,
              'is-faded': fadedKeys.has(cursor.key),
              'is-home': homeKeys.has(cursor.key),
              'is-returning': returningKeys.has(cursor.key),
            }}
            data-cursor-id={cursor.id}
            style={{ transform: `translate(${position.x}px, ${position.y}px)`, '--agentic-cursor-color': cursor.color, ...returnStyle(cursor.key) }}
            ref={el => this.setSelectionLabelElement(cursor.key, el)}
          >
            {this.renderLabels(cursor)}
          </div>
        ))}
        {cursors.map(cursor => {
          const screen = UpmadeViewportOverlayHelper.worldToScreen(state, cursor.position.x, cursor.position.y);
          const inViewport = UpmadeViewportOverlayHelper.isInViewport(state, screen.x, screen.y);
          const labelsAtSelection = this.renderedLabelPositions.has(cursor.key);
          // With its labels above the selection, an idle agent's arrow hides until it acts again.
          const idle = labelsAtSelection && this.isIdle(cursor);
          const behindHome = this.isBehindHome(cursor, screen);
          const faded = fadedKeys.has(cursor.key);
          const home = homeKeys.has(cursor.key);
          const returning = returningKeys.has(cursor.key);
          this.renderedPositions.set(cursor.key, { x: screen.x, y: screen.y, inViewport, idle, behindHome, faded, home });

          if (inViewport) {
            return this.renderCursor(cursor, screen.x, screen.y, labelsAtSelection, idle, behindHome, faded, home, returning && returnStyle(cursor.key));
          }
          if (this.showEdgeIndicators) {
            return this.renderEdgeIndicator(cursor, screen.x, screen.y, idle, faded, home, returning && returnStyle(cursor.key));
          }
          return null;
        })}
      </Host>
    );
  }

  /**
   * Screen point of the top-left corner of the agent's selection, where its labels sit; `null` without a selection.
   * When a selected object on the selection's top edge shows a titlebar, the labels sit above the titlebar instead
   * (`getSelectionLabelPoint`, which also starts the agent's flight home there).
   */
  private getSelectionLabelPosition(cursor: DrawnCursor): UpmadePoint | null {
    const objects = this.core.store.objects;
    if (!objects || cursor.selectedObjectIds.length === 0) return null;
    const point = getSelectionLabelPoint(this.core, cursor.selectedObjectIds.map(id => objects.findById(id)));
    return point ? UpmadeViewportOverlayHelper.worldToScreen(this.core.store.state, point.x, point.y) : null;
  }

  /** A button on the label of a local agent was clicked: runs it (by default, the "X" sends the agent back behind its chip, or removes it without a home). */
  private handleAction(cursor: DrawnCursor, action: UpmadeCursorLabelAction, button: HTMLElement) {
    runCursorLabelAction(this.core, action, { actionId: action.id, cursorKind: 'agent', agentId: cursor.id, anchorRect: button.getBoundingClientRect() });
  }

  private hasLabels(cursor: DrawnCursor): boolean {
    return !!(cursor.name || cursor.status);
  }

  /** The label of a cursor (its status while set, else its name), at its arrow or above its selection. */
  private renderLabels(cursor: DrawnCursor) {
    if (!this.hasLabels(cursor)) return null;
    return (
      <div class="agentic-cursor-labels">
        {/* One label: the status (e.g. "Thinking…") shows in place of the name while the agent works. */}
        <CursorLabel
          text={cursor.name ?? ''}
          status={cursor.status}
          notice={this.getNotice(cursor)}
          icon={cursor.cursorIcon}
          color={cursor.color}
          actions={cursor.isRemote ? undefined : cursor.cursorActions}
          onAction={(action, button) => this.handleAction(cursor, action, button)}
          onLabelClick={cursor.isRemote ? undefined : () => this.core.engine?.emitCursorLabelClick?.({ cursorKind: 'agent', agentId: cursor.id })}
        />
      </div>
    );
  }

  /** Why the agent could not do what it was about to, as its label says it, e.g. that the user has the object selected. */
  private getNotice(cursor: DrawnCursor): { text: string; key: number } | null {
    const notice = cursor.notice;
    if (!notice) return null;
    const term = notice.reason === 'user-selected' ? 'agentCursor.notice.userSelected' : 'agentCursor.notice.userInteraction';
    return { text: this.core.localizationManager.translate(term), key: notice.key };
  }

  /**
   * Where an agent's cursor hides, in screen coordinates: its chip in the agents' home (in the editor: its chip above
   * the chat box), or the whole home while the chip doesn't show; `null` without a home.
   */
  private getHomeRect(agentId: string) {
    return this.core.agentManager?.getHomeRect?.(agentId) ?? null;
  }

  /**
   * Whether a local agent's cursor is behind its chip in its home: it is hidden there entirely, label included, so it
   * comes out from under its chip when it starts working and disappears under it when sent back or removed. Elsewhere
   * over the chat box it stays visible.
   */
  private isBehindHome(cursor: DrawnCursor, screen: UpmadePoint): boolean {
    if (cursor.isRemote) return false;
    const rect = this.getHomeRect(cursor.id);
    return !!rect && screen.x >= rect.left && screen.x <= rect.right && screen.y >= rect.top && screen.y <= rect.bottom;
  }

  /**
   * Notes which collaborators' agents went home (from when they fade out) and which are back (they fade in), and forgets
   * the removed ones that have faded out. A cursor that was not shown as it went home (e.g. it was first seen at home)
   * hides at once.
   */
  private updateHomeFades(live: DrawnCursor[], now: number, fadeDuration: number) {
    const liveKeys = new Set<string>();
    for (const cursor of live) {
      liveKeys.add(cursor.key);
      const fade = this.homeFades.get(cursor.key);
      if (cursor.home) {
        const previous = this.renderedPositions.get(cursor.key);
        const since = fade ? fade.since : previous && !previous.home ? now : -Infinity;
        this.homeFades.set(cursor.key, { since, cursor });
        this.returningSince.delete(cursor.key);
      } else if (fade) {
        this.homeFades.delete(cursor.key);
        this.returningSince.set(cursor.key, now);
      }
    }
    this.homeFades.forEach((fade, key) => {
      if (!liveKeys.has(key) && now >= fade.since + fadeDuration) this.homeFades.delete(key);
    });
    this.returningSince.forEach((since, key) => {
      if (since + fadeDuration <= now || !liveKeys.has(key)) this.returningSince.delete(key);
    });
  }

  /**
   * After a workspace switch, forgets the collaborators' agents of the workspace that was left, also those still
   * fading out going home. Returns whether there were any.
   */
  private forgetLeftWorkspace(): boolean {
    const generation = this.core.remoteAgentManager?.generation;
    if (generation === this.remoteGeneration) return false;
    const hadAny = this.homeFades.size > 0 || this.returningSince.size > 0;
    this.remoteGeneration = generation;
    this.homeFades.clear();
    this.returningSince.clear();
    this.clearHomeTimer();
    return hadAny;
  }

  /** Whether the cursor shows: always, unless it is a collaborator's agent that went home and has faded out. */
  private isShown(cursor: DrawnCursor, now: number): boolean {
    if (!cursor.home) return true;
    const fade = this.homeFades.get(cursor.key);
    return !!fade && now < fade.since + this.fadeDuration;
  }

  /** Re-renders when the next collaborator's agent has faded out going home, or in coming back. */
  private scheduleHome(now: number) {
    let next = Infinity;
    this.homeFades.forEach(fade => {
      const end = fade.since + this.fadeDuration;
      if (end > now && end < next) next = end;
    });
    this.returningSince.forEach(since => {
      const end = since + this.fadeDuration;
      if (end > now && end < next) next = end;
    });
    if (next === this.homeTimerAt) return;
    this.clearHomeTimer();
    if (!Number.isFinite(next)) return;
    this.homeTimerAt = next;
    this.homeTimer = setTimeout(() => {
      this.homeTimer = undefined;
      this.homeTimerAt = Infinity;
      this.version++;
    }, next - now);
  }

  private clearHomeTimer() {
    if (this.homeTimer !== undefined) clearTimeout(this.homeTimer);
    this.homeTimer = undefined;
    this.homeTimerAt = Infinity;
  }

  /** `--upmade-agentic-cursor-fade-duration` (or its global variant) in ms, 600ms by default. */
  private getFadeDuration(): number {
    const host = this.host;
    if (!host || typeof getComputedStyle !== 'function') return DEFAULT_FADE_DURATION_MS;
    const style = getComputedStyle(host);
    const duration =
      parseCssTime(style.getPropertyValue('--upmade-agentic-cursor-fade-duration')) ??
      parseCssTime(style.getPropertyValue('--upmade-global-agentic-cursor-fade-duration'));
    return duration !== undefined && Number.isFinite(duration) ? duration : DEFAULT_FADE_DURATION_MS;
  }

  /** Whether the agent is doing nothing: no running or queued action, no movement and no press. */
  private isIdle(cursor: DrawnCursor): boolean {
    return !cursor.isMoving && !cursor.isPressed && !cursor.activeAction && cursor.queueLength === 0;
  }

  /** Whether the cursor has faded out: the agent has been idle, without a status, for `fadeDelay` ms and is not the active one. */
  private isFaded(cursor: DrawnCursor, now: number, fadeDelay: number): boolean {
    return now >= this.getFadeAt(cursor, now, fadeDelay);
  }

  /**
   * When the cursor fades out; `Infinity` while the agent acts, shows a status or is the active one. Records when it was
   * last seen so.
   */
  private getFadeAt(cursor: DrawnCursor, now: number, fadeDelay: number): number {
    const isActive = !this.isIdle(cursor) || !!cursor.status || (!cursor.isRemote && !!this.activeAgentId && cursor.id === this.activeAgentId);
    if (isActive || !this.lastActiveAt.has(cursor.key)) {
      this.lastActiveAt.set(cursor.key, now);
    }
    return isActive ? Infinity : this.lastActiveAt.get(cursor.key)! + fadeDelay;
  }

  /** Re-renders when the next idle cursor is due to fade out. */
  private scheduleFade(cursors: DrawnCursor[], now: number, fadeDelay: number) {
    const next = cursors.reduce((soonest, cursor) => {
      const fadeAt = this.getFadeAt(cursor, now, fadeDelay);
      return fadeAt > now && fadeAt < soonest ? fadeAt : soonest;
    }, Infinity);
    if (next === this.fadeTimerAt) return;
    this.clearFadeTimer();
    if (!Number.isFinite(next)) return;
    this.fadeTimerAt = next;
    this.fadeTimer = setTimeout(() => {
      this.fadeTimer = undefined;
      this.fadeTimerAt = Infinity;
      this.version++;
    }, next - now);
  }

  private clearFadeTimer() {
    if (this.fadeTimer !== undefined) clearTimeout(this.fadeTimer);
    this.fadeTimer = undefined;
    this.fadeTimerAt = Infinity;
  }

  /** `--upmade-agentic-cursor-fade-delay` (or its global variant) in ms, 3.5s by default. */
  private getFadeDelay(): number {
    const host = this.host;
    if (!host || typeof getComputedStyle !== 'function') return DEFAULT_FADE_DELAY_MS;
    const style = getComputedStyle(host);
    return (
      parseCssTime(style.getPropertyValue('--upmade-agentic-cursor-fade-delay')) ??
      parseCssTime(style.getPropertyValue('--upmade-global-agentic-cursor-fade-delay')) ??
      DEFAULT_FADE_DELAY_MS
    );
  }

  /**
   * `labelsAtSelection`: the labels are drawn above the agent's selection, so the arrow shows alone.
   * `idle`: the agent is idle as well, so the arrow is hidden too.
   * `faded`: the agent has been idle for a while, so the whole cursor fades out.
   * `home`: a collaborator's agent went home, so the whole cursor fades out entirely; `returning`: it is back and fades
   * in, with the style that joins the fade where it is.
   */
  private renderCursor(
    cursor: DrawnCursor,
    screenX: number,
    screenY: number,
    labelsAtSelection: boolean,
    idle: boolean,
    behindHome = false,
    faded = false,
    home = false,
    returning: Record<string, string> | false = false,
  ) {
    return (
      <div
        key={`agentic-cursor-${cursor.key}`}
        class={{
          'agentic-cursor': true,
          'is-moving': cursor.isMoving,
          'is-attached': !!cursor.attachedTo,
          'is-pressed': cursor.isPressed,
          'is-remote': !!cursor.isRemote,
          'is-selecting': labelsAtSelection,
          'is-idle': idle,
          'is-behind-home': behindHome,
          'is-faded': faded,
          'is-home': home,
          'is-returning': !!returning,
        }}
        data-cursor-id={cursor.id}
        style={{ transform: `translate(${screenX}px, ${screenY}px)`, '--agentic-cursor-color': cursor.color, ...(returning || {}) }}
        ref={el => this.setCursorElement(cursor.key, el)}
      >
        {/* Re-keyed on every press so the ripple animation restarts; a played ripple is not rendered again. */}
        {cursor.pressCount > 0 && (cursor.isPressed || cursor.pressCount > (this.playedPressCounts.get(cursor.key) ?? 0)) && (
          <span
            key={`agentic-cursor-ripple-${cursor.pressCount}`}
            class="agentic-cursor-ripple"
            onAnimationEnd={() => this.playedPressCounts.set(cursor.key, cursor.pressCount)}
          ></span>
        )}
        <CursorArrow color={cursor.color} />
        {!labelsAtSelection && this.renderLabels(cursor)}
      </div>
    );
  }

  private renderEdgeIndicator(
    cursor: DrawnCursor,
    screenX: number,
    screenY: number,
    idle: boolean,
    faded = false,
    home = false,
    returning: Record<string, string> | false = false,
  ) {
    const clamped = UpmadeViewportOverlayHelper.clampToEdge(this.core.store.state, screenX, screenY, this.edgeIndicatorPadding);
    return (
      <EdgeIndicator
        indicatorKey={`agentic-edge-${cursor.key}`}
        x={clamped.x}
        y={clamped.y}
        angle={clamped.angle}
        edge={clamped.edge}
        color={cursor.color}
        label={cursor.name ? UpmadeViewportOverlayHelper.getInitials(cursor.name) : '•'}
        icon={cursor.cursorIcon}
        classes={{ 'agentic-edge-indicator': true, 'is-idle': idle, 'is-faded': faded, 'is-home': home, 'is-returning': !!returning }}
        styles={returning || undefined}
      />
    );
  }

  private setCursorElement(id: string, element: HTMLElement | undefined) {
    if (element) {
      this.cursorElements.set(id, element);
    } else {
      this.cursorElements.delete(id);
    }
  }

  private setSelectionLabelElement(key: string, element: HTMLElement | undefined) {
    if (element) {
      this.selectionLabelElements.set(key, element);
    } else {
      this.selectionLabelElements.delete(key);
    }
  }

  private setSelectionElement(key: string, element: SVGPolygonElement | undefined) {
    if (element) {
      this.selectionElements.set(key, element);
    } else {
      this.selectionElements.delete(key);
    }
  }

  private setHandleElement(key: string, part: 'stem' | 'knob', element: SVGLineElement | SVGCircleElement | undefined) {
    const elements = this.handleElements.get(key) ?? {};
    if (element) {
      (elements as Record<string, SVGElement>)[part] = element;
      this.handleElements.set(key, elements);
      return;
    }
    delete elements[part];
    if (!elements.stem && !elements.knob) {
      this.handleElements.delete(key);
    }
  }

  private getSelectionKeys(selections: RenderedSelection[], handles: RenderedRotationHandle[]): string {
    return [...selections.map(selection => selection.key), ...handles.map(handle => `handle:${handle.key}`)].join('|');
  }

  /** Radius of the handle in screen pixels, the same as the engine's rotation handle. */
  private getHandleRadius(): number {
    const host = this.core.engine?.host;
    const size = host && typeof getComputedStyle === 'function' ? parseFloat(getComputedStyle(host).getPropertyValue('--upmade-selection-handle-size')) : NaN;
    return (Number.isFinite(size) && size > 1 ? size : DEFAULT_HANDLE_SIZE_PX) - 1;
  }

  /**
   * Rotation handles of the visible cursors, in screen coordinates. While an agent rotates an object, the object shows
   * its handle. With `showRotationHandles`, like a person's selection, a cursor also shows one when it has exactly one
   * rotatable object selected that is not a line (lines show their endpoints instead).
   */
  private collectRotationHandles(cursors: DrawnCursor[]): RenderedRotationHandle[] {
    const state = this.core.store.state;
    const objects = this.core.store.objects;
    const handles: RenderedRotationHandle[] = [];
    if (!objects) return handles;

    for (const cursor of cursors) {
      if (!cursor.visible || cursor.selectedObjectIds.length !== 1) continue;
      const objectId = cursor.selectedObjectIds[0];
      const object = objects.findById(objectId);
      if (!object) continue;
      const isRotating = cursor.activeAction === 'rotateObject';
      if (!isRotating && (!this.showRotationHandles || object instanceof UpmadeLine || !this.core.objectConfigManager.isRotatable(object))) continue;

      const handle = this.core.agenticCursorManager.getRotationHandle(objectId);
      if (!handle) continue;
      const center = this.isOnHandle(cursor, objectId) ? this.followCursor(handle.base, handle.handle, cursor.position) : handle.handle;

      const base = UpmadeViewportOverlayHelper.worldToScreen(state, handle.base.x, handle.base.y);
      const knob = UpmadeViewportOverlayHelper.worldToScreen(state, center.x, center.y);
      const [x1, y1, x2, y2] = [base.x, base.y, knob.x, knob.y].map(value => Math.round(value * 100) / 100);
      handles.push({
        key: `${cursor.key}:${objectId}`,
        cursorKey: cursor.key,
        cursorId: cursor.id,
        objectId,
        color: cursor.color,
        isRemote: !!cursor.isRemote,
        x1,
        y1,
        x2,
        y2,
        geometry: `${x1},${y1},${x2},${y2}`,
      });
    }
    return handles;
  }

  /**
   * Whether the cursor holds the object's rotation handle: pressed while rotating, or resting on it afterwards
   * (attached straight above the middle of the top edge, where the rotate action leaves it).
   */
  private isOnHandle(cursor: DrawnCursor, objectId: string): boolean {
    if (cursor.activeAction === 'rotateObject' && cursor.isPressed) return true;
    const attached = cursor.attachedTo;
    return !!attached && attached.objectId === objectId && attached.selector === undefined && attached.anchor === 'top' && attached.offset.x === 0 && attached.offset.y < 0;
  }

  /**
   * A handle the cursor holds is under the cursor. The agent grabbed it at the zoom (and titlebar) of the tab it
   * runs in, so on a collaborator's screen, or after zooming, the handle slides along its stem to the cursor.
   */
  private followCursor(base: UpmadePoint, handle: UpmadePoint, cursor: UpmadePoint): UpmadePoint {
    const dx = handle.x - base.x;
    const dy = handle.y - base.y;
    const length = Math.hypot(dx, dy);
    if (length === 0) return handle;
    const along = ((cursor.x - base.x) * dx + (cursor.y - base.y) * dy) / length;
    if (!(along > 0)) return handle;
    return { x: base.x + (dx / length) * along, y: base.y + (dy / length) * along };
  }

  /** Outlines of the objects visible cursors have selected, in screen coordinates. */
  private collectSelections(cursors: DrawnCursor[]): RenderedSelection[] {
    const state = this.core.store.state;
    const objects = this.core.store.objects;
    const selections: RenderedSelection[] = [];
    if (!objects) return selections;

    for (const cursor of cursors) {
      if (!cursor.visible || cursor.selectedObjectIds.length === 0) continue;
      for (const objectId of cursor.selectedObjectIds) {
        const object = objects.findById(objectId);
        if (!object) continue;
        const polygon = object.rotatedPolygon;
        const points = [polygon.topLeft, polygon.topRight, polygon.bottomRight, polygon.bottomLeft]
          .map(corner => {
            const screen = UpmadeViewportOverlayHelper.worldToScreen(state, corner.x, corner.y);
            return `${Math.round(screen.x * 100) / 100},${Math.round(screen.y * 100) / 100}`;
          })
          .join(' ');
        selections.push({ key: `${cursor.key}:${objectId}`, cursorKey: cursor.key, cursorId: cursor.id, objectId, color: cursor.color, points, isRemote: !!cursor.isRemote });
      }
    }
    return selections;
  }
}

interface RenderedSelection {
  key: string;
  /** The key of the cursor whose selection it is. */
  cursorKey: string;
  cursorId: string;
  objectId: string;
  color: string;
  points: string;
  isRemote: boolean;
}

interface RenderedRotationHandle {
  key: string;
  /** The key of the cursor whose handle it is. */
  cursorKey: string;
  cursorId: string;
  objectId: string;
  color: string;
  isRemote: boolean;
  /** Screen point where the stem leaves the top edge. */
  x1: number;
  y1: number;
  /** Screen point of the handle's center. */
  x2: number;
  y2: number;
  /** The four coordinates, to skip frames in which nothing moved. */
  geometry: string;
}
