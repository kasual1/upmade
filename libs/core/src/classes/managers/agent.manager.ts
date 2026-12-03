import type { UpmadeCore } from '../core/core.class';
import { UpmadeAgent, isUpmadeAgent } from '../agent/agent.class';
import type { UpmadeAgentHomeRect, UpmadeAgentHomeRectProvider, UpmadeAgentPresence } from '../../interfaces/agent.interface';
import { UpmadeEventHelper } from '../../helpers/event.helper';
import { getSelectionLabelPoint } from '../../helpers/selection-label.helper';

/**
 * The agents added to one editor. Behind `editor.addAgent()`, `removeAgent()`, `getAgent()`,
 * `getAgents()` and the `agentsChange` event.
 *
 * An agent belongs to one editor at a time. Agents stay added when the engine is disconnected
 * (Stencil disconnects and reconnects elements that move in the DOM); an agent of an engine that was
 * torn down can be added to another editor, which removes it from the old one.
 */
export class UpmadeAgentManager {
  private readonly _core: UpmadeCore;
  private readonly _agents = new Map<string, UpmadeAgent>();
  private readonly _agentSubscriptions = new Map<string, () => void>();
  private readonly _changeListeners = new Set<() => void>();
  private _changeScheduled = false;
  private _disposed = false;
  /** Reports the boxes of the home agents come out from behind and go back behind (the editor's chat box), or `null`. */
  private _homeRectProvider: UpmadeAgentHomeRectProvider | null = null;
  /** Agents flying home before they are removed, with what resolves once they are gone and their flight. */
  private readonly _leaving = new Map<string, UpmadeLeavingAgent>();
  /** Agents whose cursor waits behind their chip in the home, with the point it was put at last. */
  private readonly _parked = new Map<string, { x: number; y: number }>();
  /** Stops following the chips of parked agents every frame. */
  private _stopFollowingChips: (() => void) | null = null;
  /** Agents collaborators see as home (see `isHomeForCollaborators()`). */
  private readonly _homeForCollaborators = new Set<string>();
  /** Agents flying back to their chip to wait there, with a token of their latest flight. */
  private readonly _flyingHome = new Map<string, object>();
  /** Stops watching every frame when agents leave home for collaborators. */
  private _stopWatchingHomeForCollaborators: (() => void) | null = null;

  constructor(core: UpmadeCore) {
    this._core = core;
  }

  /** Whether the engine of this core is disconnected. */
  get isDisposed(): boolean {
    return this._disposed;
  }

  /** Called by the engine when it disconnects (`true`) or connects (`false`). @internal */
  setDisposed(disposed: boolean): void {
    this._disposed = disposed;
    if (disposed) {
      // Nothing animates anymore: agents on their way home are removed at once.
      Array.from(this._leaving.keys()).forEach(id => this.finishLeaving(id));
    }
  }

  // ─── Home ───────────────────────────────────────────────────────────────────

  /**
   * Reports the home agents come out from behind when added and go back behind when removed, e.g. the editor's chat
   * box: its box, or with an agent ID the box of that agent's chip in it. Agents appear at, and fly back to, the center
   * of their chip. `null` (the default) keeps agents appearing at the viewport center and disappearing where they are.
   */
  get homeRectProvider(): UpmadeAgentHomeRectProvider | null {
    return this._homeRectProvider;
  }

  /**
   * Sets what reports the home's boxes, see `homeRectProvider`. The engine sets it from its `agentHome` element, so
   * that reading the DOM stays out of the core. @internal
   */
  setHomeRectProvider(provider: UpmadeAgentHomeRectProvider | null): void {
    this._homeRectProvider = provider ?? null;
  }

  /**
   * The home's box, relative to the engine's host element (the coordinates cursors are drawn in), or `null` when there
   * is no home or it is not shown. With `agentId`, the box of that agent's chip in the home when it shows, else the
   * home's box.
   */
  getHomeRect(agentId?: string): UpmadeAgentHomeRect | null {
    const rect = this._homeRectProvider?.(agentId) ?? null;
    if (!rect || !(rect.right > rect.left) || !(rect.bottom > rect.top)) {
      return null;
    }
    return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom };
  }

  /**
   * Where agents appear and leave, in world coordinates: the center of the agent's chip in the home, or of the home
   * while the chip doesn't show; `null` without a home.
   */
  getHomePoint(agentId?: string): { x: number; y: number } | null {
    const rect = this.getHomeRect(agentId);
    const state = this._core.store?.state;
    if (!rect || !state || !(state.scale > 0)) {
      return null;
    }
    const x = (rect.left + rect.right) / 2;
    const y = (rect.top + rect.bottom) / 2;
    return { x: (x - state.translateX) / state.scale, y: (y - state.translateY) / state.scale };
  }

  /**
   * Sends an agent back behind its chip in the home (in the editor: its chip above the chat box), e.g. with the "X" on
   * its cursor label. It stops working: its running action is rolled back, its queued actions and a running `task()`
   * end with `'aborted'`, and a chat session running a prompt for it stops (the agent emits `'sent-home'`). It lets go
   * of its selection and its cursor flies to the center of its chip, where it waits, hidden behind the home, until
   * its next action takes it straight to where that happens. The agent stays added: `remove()` removes it.
   * Returns `false`, and does nothing, without a home, for an agent that is not added and for one on its way out.
   */
  sendHome(agentOrId: UpmadeAgent | string): boolean {
    const id = typeof agentOrId === 'string' ? agentOrId : agentOrId?.id;
    const agent = id !== undefined ? this._agents.get(id) : undefined;
    if (!agent || (typeof agentOrId !== 'string' && agentOrId !== agent) || this._leaving.has(agent.id) || this._disposed) {
      return false;
    }
    const cursors = this._core.agenticCursorManager;
    const home = cursors.get(agent.id) ? this.getHomePoint(agent.id) : null;
    if (!home) {
      return false;
    }
    const start = this.getIdleLabelPoint(agent);
    // Before anything collaborators see changes: they fade it out as it was, its selection and status included.
    this.setHomeForCollaborators(agent.id);
    agent.cancel();
    this._core.agenticActionManager.setSelection(agent.id, []);
    agent._sentHome();
    this.flyHome(agent, home, start);
    return true;
  }

  /**
   * Where an agent shows itself while its arrow is hidden: its labels at the caret of the text it types or typed into,
   * or, once idle, at its selection's top-left corner. A flight home starts there rather than at the hidden arrow, e.g.
   * at the far corner of the shape it just drew. `null` for a busy agent that isn't typing, whose arrow shows, and for
   * an idle one without a caret or a selection.
   */
  private getIdleLabelPoint(agent: UpmadeAgent): { x: number; y: number } | null {
    const caretPoint = this._core.textCaretManager?.getAgentLabelPoint(agent.id);
    if (caretPoint && Number.isFinite(caretPoint.x) && Number.isFinite(caretPoint.y)) {
      return caretPoint;
    }
    const cursor = this._core.agenticCursorManager.get(agent.id);
    const ids = this._core.agenticActionManager.getSelection(agent.id);
    const objects = this._core.store?.objects;
    if (!cursor || cursor.isMoving || cursor.activeAction || cursor.queueLength > 0 || ids.length === 0 || !objects) {
      return null;
    }
    const point = getSelectionLabelPoint(this._core, ids.map(id => objects.findById(id)));
    return point && Number.isFinite(point.x) && Number.isFinite(point.y) ? point : null;
  }

  /**
   * Flies an agent's cursor to its chip in the home and parks it there, unless a new action or move takes over on the
   * way. With `start`, the flight starts there (see `getIdleLabelPoint`).
   */
  private flyHome(agent: UpmadeAgent, home: { x: number; y: number }, start?: { x: number; y: number } | null): void {
    this._parked.delete(agent.id);
    const flight = {};
    this._flyingHome.set(agent.id, flight);
    this.setHomeForCollaborators(agent.id);
    const cursors = this._core.agenticCursorManager;
    if (start) {
      cursors.setPosition(agent.id, start);
    }
    cursors
      .move(agent.id, home, { speed: agent.speed })
      .then(result => {
        if (this._flyingHome.get(agent.id) === flight) {
          this._flyingHome.delete(agent.id);
        }
        // A new action, move or removal on the way takes over; then the cursor goes where that wants it.
        if (result.completed && this._agents.get(agent.id) === agent && !this._leaving.has(agent.id)) {
          this.park(agent);
        }
      })
      .catch(() => undefined);
  }

  /** The user's selection as last seen, by its object IDs, to tell when it changes. */
  private _userSelectionKey = '';
  /** Stops watching the user's selection. */
  private _stopWatchingUserSelection: (() => void) | null = null;

  /** Watches the user's selection, once per frame while agents are added (frames run while their cursors exist). */
  private watchUserSelection(): void {
    this._stopWatchingUserSelection ??= this._core.agenticCursorManager.onBeforeFrame(() => this.yieldToUserSelection());
  }

  /**
   * The user selected objects an agent has selected: the agent lets go of its selection and its cursor flies back to
   * its chip in the home, where it waits until its next action (without a home, it stays where it is). Unlike
   * `sendHome()`, the agent does not stop: a running action on those objects ends as the user took them over
   * (`'user-selected'`), and a chat session running a prompt for it goes on. Checked whenever the user's selection
   * changes, for the objects in it then.
   */
  private yieldToUserSelection(): void {
    const ids = (this._core.store.selectionGroup as { objectIds?: string[] } | null | undefined)?.objectIds ?? [];
    const key = ids.join('\u0000');
    if (key === this._userSelectionKey) {
      return;
    }
    this._userSelectionKey = key;
    if (ids.length === 0 || this._disposed) {
      return;
    }
    const selected = new Set(ids);
    const actions = this._core.agenticActionManager;
    for (const agent of this._agents.values()) {
      if (this._leaving.has(agent.id) || !actions.getSelection(agent.id).some(id => selected.has(id))) {
        continue;
      }
      const start = this.getIdleLabelPoint(agent);
      const home = this._core.agenticCursorManager.get(agent.id) ? this.getHomePoint(agent.id) : null;
      const fliesHome = !!home && !this._parked.has(agent.id);
      // Before its selection goes: collaborators fade it out as it was (see `sendHome()`).
      if (fliesHome) this.setHomeForCollaborators(agent.id);
      actions.setSelection(agent.id, []);
      if (home && fliesHome) {
        this.flyHome(agent, home, start);
      }
    }
  }

  /** Whether the agent's cursor waits behind its chip in the home. */
  isHome(agentOrId: UpmadeAgent | string): boolean {
    return this._parked.has(typeof agentOrId === 'string' ? agentOrId : agentOrId?.id);
  }

  /**
   * Keeps the agent's cursor on the center of its chip in the home, hidden behind it, also while the chip moves, the
   * view pans or zooms, or the chip only shows after the agent was added (the cursor waits at the home's center
   * until then). It stays until anything else moves the cursor, e.g. its next action.
   */
  private park(agent: UpmadeAgent): void {
    const cursors = this._core.agenticCursorManager;
    const cursor = cursors.get(agent.id);
    if (!cursor) return;
    this._parked.set(agent.id, { ...cursor.position });
    this.setHomeForCollaborators(agent.id);
    this._stopFollowingChips ??= cursors.onBeforeFrame(() => this.followChips());
    this.followChips();
    cursors.requestFrames();
  }

  /** Puts the cursors of parked agents on their chips; lets go of those that something else moved. */
  private followChips(): void {
    const cursors = this._core.agenticCursorManager;
    this._parked.forEach((placed, id) => {
      const cursor = cursors.get(id);
      if (
        !cursor ||
        !this._agents.has(id) ||
        this._leaving.has(id) ||
        cursor.isMoving ||
        cursor.attachedTo ||
        cursor.position.x !== placed.x ||
        cursor.position.y !== placed.y
      ) {
        this._parked.delete(id);
        return;
      }
      const point = this.getHomePoint(id);
      if (point && Number.isFinite(point.x) && Number.isFinite(point.y) && (point.x !== placed.x || point.y !== placed.y)) {
        cursors.setPosition(id, point);
        this._parked.set(id, { x: point.x, y: point.y });
      }
    });
    if (this._parked.size === 0 && this._stopFollowingChips) {
      this._stopFollowingChips();
      this._stopFollowingChips = null;
    }
  }

  /**
   * Whether collaborators see the agent as home, so that they hide its cursor (its chip shows only here): from the
   * moment its cursor heads back to its chip (`sendHome()`, the user took over its selection, `remove()`) or it is
   * added there, while it waits there, and until its first flight out from there ends. Shared as `home` with
   * the agent's presence. @internal
   */
  isHomeForCollaborators(agentOrId: UpmadeAgent | string): boolean {
    return this._homeForCollaborators.has(typeof agentOrId === 'string' ? agentOrId : agentOrId?.id);
  }

  private setHomeForCollaborators(id: string): void {
    if (this._homeForCollaborators.has(id)) return;
    this._homeForCollaborators.add(id);
    this._stopWatchingHomeForCollaborators ??= this._core.agenticCursorManager.onBeforeFrame(() => this.updateHomeForCollaborators());
    this.scheduleChange();
  }

  /**
   * Lets collaborators see the agents again that left home: once they no longer wait at their chip or fly there, and
   * their cursor stopped outside their chip, i.e. their first flight out ended (e.g. where their next action happens).
   * A cursor stopped short on its way home (e.g. added again on its way out) stays hidden behind its chip here, so
   * also for collaborators.
   */
  private updateHomeForCollaborators(): void {
    const cursors = this._core.agenticCursorManager;
    this._homeForCollaborators.forEach(id => {
      const cursor = cursors.get(id);
      if (
        cursor &&
        this._agents.has(id) &&
        (this._parked.has(id) || this._leaving.has(id) || this._flyingHome.has(id) || cursor.isMoving || this.isBehindChip(id, cursor.position))
      ) {
        return;
      }
      this._homeForCollaborators.delete(id);
      this.scheduleChange();
    });
    if (this._homeForCollaborators.size === 0 && this._stopWatchingHomeForCollaborators) {
      this._stopWatchingHomeForCollaborators();
      this._stopWatchingHomeForCollaborators = null;
    }
  }

  /** Whether a world point is behind the agent's chip (or the home while it shows no chip), where it hides here. */
  private isBehindChip(agentId: string, point: { x: number; y: number }): boolean {
    const rect = this.getHomeRect(agentId);
    const state = this._core.store?.state;
    if (!rect || !state) return false;
    const x = point.x * state.scale + state.translateX;
    const y = point.y * state.scale + state.translateY;
    return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
  }

  /** Whether the agent is flying home to be removed. */
  isLeaving(agentOrId: UpmadeAgent | string): boolean {
    return this._leaving.has(typeof agentOrId === 'string' ? agentOrId : agentOrId?.id);
  }

  /** Resolves once the agent is removed (at once when it is not leaving). */
  whenRemoved(agentOrId: UpmadeAgent | string): Promise<void> {
    return this._leaving.get(typeof agentOrId === 'string' ? agentOrId : agentOrId?.id)?.done ?? Promise.resolve();
  }

  /**
   * Adds an agent and shows its cursor. Adding the same agent again does nothing.
   * Throws for anything that is not an `UpmadeAgent`, for a second agent with the same ID, and for an
   * agent that belongs to another editor that is still connected.
   */
  add(agent: UpmadeAgent): UpmadeAgent {
    if (!isUpmadeAgent(agent)) {
      throw new TypeError('addAgent() expects an UpmadeAgent.');
    }
    const existing = this._agents.get(agent.id);
    if (existing === agent) {
      // Added again on its way home: it stays.
      this.stopLeaving(agent.id);
      return agent;
    }
    if (existing) {
      throw new Error(`An agent with the ID "${agent.id}" is already added.`);
    }
    const owner = agent._owner;
    if (owner && owner !== this._core) {
      if (!owner.agentManager.isDisposed) {
        throw new Error(`Agent "${agent.id}" belongs to another editor. Remove it there first.`);
      }
      owner.agentManager.remove(agent);
    }

    const startsAtHome = agent._attach(this._core);
    this._agents.set(agent.id, agent);
    this._agentSubscriptions.set(agent.id, agent.on('change', () => this.scheduleChange()));
    this.scheduleChange();
    this.watchUserSelection();
    if (startsAtHome) {
      this.park(agent);
    }
    return agent;
  }

  /**
   * Removes an agent: its running action is rolled back, queued actions resolve with `'agent-removed'`, and its
   * cursor and history are dropped. An agent parked at its chip goes at once. Otherwise, with a home (the editor's
   * chat box), the cursor first flies back behind it, and
   * the agent is removed when it arrives (`whenRemoved()`); it accepts no actions meanwhile. `immediate` removes it at
   * once. Returns `false` if the agent was not added.
   */
  remove(agentOrId: UpmadeAgent | string, options: { immediate?: boolean } = {}): boolean {
    const id = typeof agentOrId === 'string' ? agentOrId : agentOrId?.id;
    const agent = id !== undefined ? this._agents.get(id) : undefined;
    if (!agent || (typeof agentOrId !== 'string' && agentOrId !== agent)) {
      return false;
    }
    if (this._leaving.has(agent.id)) {
      if (options.immediate) this.finishLeaving(agent.id);
      return true;
    }
    const cursor = this._core.agenticCursorManager.get(agent.id);
    // A parked cursor is home already, hidden behind its chip: no flight, or it would show as the chip goes.
    const parked = this._parked.has(agent.id) && !cursor?.isMoving;
    const home = !options.immediate && !this._disposed && !parked && cursor?.visible ? this.getHomePoint(agent.id) : null;
    if (!home) {
      this.detach(agent);
      return true;
    }

    let resolve!: () => void;
    const done = new Promise<void>(r => (resolve = r));
    const leaving: UpmadeLeavingAgent = { done, resolve, target: home, flight: 0, stopFollowing: null };
    // Stop working and let go of the selection, then fly home, from its labels when it shows only those.
    const start = this.getIdleLabelPoint(agent);
    this._leaving.set(agent.id, leaving);
    this._flyingHome.delete(agent.id);
    this.setHomeForCollaborators(agent.id);
    this._core.agenticActionManager.cancel(agent.id, 'agent-removed');
    this._core.agenticActionManager.setSelection(agent.id, []);
    this.scheduleChange();
    this._parked.delete(agent.id);
    const cursors = this._core.agenticCursorManager;
    if (start) {
      cursors.setPosition(agent.id, start);
    }
    this.flyLeaving(agent, leaving, home);
    // Its chip stays (dimmed) until it lands, but may move on the way, e.g. as it is no longer the selected one.
    leaving.stopFollowing = cursors.onBeforeFrame(() => {
      if (this._leaving.get(agent.id) !== leaving) return;
      const point = this.getHomePoint(agent.id);
      if (
        point &&
        Number.isFinite(point.x) &&
        Number.isFinite(point.y) &&
        Math.hypot(point.x - leaving.target.x, point.y - leaving.target.y) > 0.5
      ) {
        this.flyLeaving(agent, leaving, point);
      }
    });
    return true;
  }

  /** Flies a leaving agent's cursor to `target`, its chip, and removes the agent once it lands there. */
  private flyLeaving(agent: UpmadeAgent, leaving: UpmadeLeavingAgent, target: { x: number; y: number }): void {
    leaving.target = target;
    const flight = ++leaving.flight;
    this._core.agenticCursorManager
      .move(agent.id, target, { speed: agent.speed })
      .catch(() => undefined)
      // Only this exit of this flight: it may have been called off (the agent was added again, or its chip moved).
      .then(() => {
        if (this._leaving.get(agent.id) === leaving && leaving.flight === flight) this.finishLeaving(agent.id);
      });
  }

  /** Removes an agent that was flying home, if it still is. */
  private finishLeaving(id: string): void {
    const leaving = this._leaving.get(id);
    if (!leaving) return;
    this._leaving.delete(id);
    leaving.stopFollowing?.();
    const agent = this._agents.get(id);
    if (agent) this.detach(agent);
    leaving.resolve();
  }

  /** Keeps an agent that was flying home. */
  private stopLeaving(id: string): void {
    const leaving = this._leaving.get(id);
    if (!leaving) return;
    this._leaving.delete(id);
    leaving.stopFollowing?.();
    this._core.agenticCursorManager.stopAnimation(id);
    this.scheduleChange();
    leaving.resolve();
  }

  private detach(agent: UpmadeAgent): void {
    this._agents.delete(agent.id);
    this._parked.delete(agent.id);
    this._flyingHome.delete(agent.id);
    this._homeForCollaborators.delete(agent.id);
    this._agentSubscriptions.get(agent.id)?.();
    this._agentSubscriptions.delete(agent.id);
    agent._detach();
    this.scheduleChange();
  }


  get(id: string): UpmadeAgent | null {
    return this._agents.get(id) ?? null;
  }

  getAll(): UpmadeAgent[] {
    return Array.from(this._agents.values());
  }

  /** The added agents as reported in `agentsChange`. */
  getPresences(): UpmadeAgentPresence[] {
    return this.getAll().map(agent => agent.toPresence());
  }

  /**
   * Subscribes to changes of the agent list and of what is shown of them (name, color, avatar,
   * status, visibility, activity). Coalesced to one call per microtask; never called for plain motion.
   */
  onChange(listener: () => void): () => void {
    this._changeListeners.add(listener);
    return () => this._changeListeners.delete(listener);
  }

  private scheduleChange(): void {
    if (this._changeScheduled) {
      return;
    }
    this._changeScheduled = true;
    queueMicrotask(() => {
      this._changeScheduled = false;
      this._changeListeners.forEach(listener => UpmadeEventHelper.callListener(listener, 'Agents change listener'));
    });
  }
}

/** An agent flying home to be removed. */
interface UpmadeLeavingAgent {
  /** Resolves once the agent is removed. */
  done: Promise<void>;
  resolve: () => void;
  /** Where its cursor flies: the center of its chip when the flight (re)started. */
  target: { x: number; y: number };
  /** Counts the flights, so that only the last one removes the agent when it lands. */
  flight: number;
  /** Stops following its chip every frame. */
  stopFollowing: (() => void) | null;
}
