import type { UpmadeCore } from '../core/core.class';
import type { UpmadePoint } from '../../interfaces/point.interface';
import type { UpmadeAgenticAttachment, UpmadeAgenticCaret, UpmadeAgenticCursor } from '../../interfaces/agentic-cursor.interface';
import type { UpmadeAgenticActionType } from '../../interfaces/agentic-action.interface';
import type { UpmadeAwarenessAgent, UpmadeRemoteAgentPresence } from '../../interfaces/agent.interface';
import { AGENT_BROADCAST_INTERVAL_MS, AGENT_BROADCAST_MAX_IDS, AGENT_BROADCAST_MAX_STATUS_LENGTH } from './agent-broadcast.manager';
import { isAgenticAnchor } from '../../helpers/agentic-geometry.helper';
import { UpmadeEventHelper } from '../../helpers/event.helper';
import { UpmadeMathHelper } from '../../helpers/math.helper';
import { UpmadeViewportOverlayHelper } from '../../helpers/viewport-overlay.helper';

/** A collaborator's agent as the cursor overlay draws it. */
export interface UpmadeRemoteAgentCursor extends UpmadeAgenticCursor {
  /** Unique across clients: `r:<clientId>:<agentId>`. */
  key: string;
  clientId: number;
  isRemote: true;
  avatarUrl?: string;
  /**
   * The agent went home (see `UpmadeAwarenessAgent.home`): the cursor is shown as it last was before, to fade out
   * there, and stays hidden until the agent is back at work. Omitted otherwise.
   */
  home?: true;
}

interface RemoteAgentEntry {
  key: string;
  clientId: number;
  agent: UpmadeAwarenessAgent;
  hostUser?: { id: string; displayName?: string; color?: string };
  /** Where the cursor is drawn. */
  rendered: UpmadePoint;
  from: UpmadePoint;
  to: UpmadePoint;
  startedAt: number;
  /** While the agent is home: the agent as it was last shown before, and where, so that it fades out there. */
  homeSnapshot: { agent: UpmadeAwarenessAgent; position: UpmadePoint } | null;
}

const MAX_NAME_LENGTH = 100;

/** Actions that only change the data of a widget, which several can do at once. */
const WIDGET_DATA_ACTIONS: ReadonlySet<string | null> = new Set<UpmadeAgenticActionType>(['updateWidget', 'callWidget']);

/**
 * The agents collaborators share through awareness. Keeps one entry per agent and client, glides each
 * cursor to its latest position (updates arrive at most every 100 ms) and keeps attached cursors on
 * their objects locally, so they stick exactly while the objects move. An agent its owner sent home does not glide
 * to its chip, which shows only on the owner's screen: it stays where it was shown last, for the overlay to fade it
 * out there, and shows again where its first flight out from home ends.
 */
export class UpmadeRemoteAgentManager {
  private readonly _core: UpmadeCore;
  private readonly _entries = new Map<string, RemoteAgentEntry>();
  private readonly _changeListeners = new Set<() => void>();
  private readonly _frameListeners = new Set<() => void>();
  private _structureKey = '';
  private _rafId: number | null = null;
  /** Object IDs, with whether an agent does more with the object than change the data of a widget. */
  private _claimed = new Map<string, boolean>();
  private _selected = new Map<string, boolean>();
  private _generation = 0;

  constructor(core: UpmadeCore) {
    this._core = core;
  }

  /** Reads the `agents` fields of all other clients. Called with every awareness change. @internal */
  handleAwarenessStates(states: Map<number, Record<string, unknown>>, localClientId: number | null): void {
    const now = performance.now();
    const seen = new Set<string>();
    states.forEach((state, clientId) => {
      if (clientId === localClientId || !state || !Array.isArray(state['agents'])) {
        return;
      }
      const hostUser = parseHostUser(state['user']);
      for (const raw of state['agents'] as unknown[]) {
        const agent = parseAgent(raw);
        if (!agent) {
          continue;
        }
        const key = `r:${clientId}:${agent.id}`;
        seen.add(key);
        const existing = this._entries.get(key);
        if (existing) {
          if (agent.home || existing.agent.home) {
            if (agent.home && !existing.agent.home) {
              // It heads for a chip that shows only on its owner's screen: it fades out where it was shown last.
              existing.homeSnapshot = { agent: existing.agent, position: { ...existing.rendered } };
            } else if (!agent.home) {
              existing.homeSnapshot = null;
            }
            // Hidden while home, and back where its first flight out ended rather than gliding there.
            existing.rendered = { ...agent.position };
            existing.from = { ...agent.position };
            existing.to = { ...agent.position };
            existing.startedAt = now;
          } else if (existing.to.x !== agent.position.x || existing.to.y !== agent.position.y) {
            existing.from = { ...existing.rendered };
            existing.to = { ...agent.position };
            existing.startedAt = now;
          }
          existing.agent = agent;
          existing.hostUser = hostUser;
        } else {
          this._entries.set(key, {
            key,
            clientId,
            agent,
            hostUser,
            rendered: { ...agent.position },
            from: { ...agent.position },
            to: { ...agent.position },
            startedAt: now,
            homeSnapshot: null,
          });
        }
      }
    });
    for (const key of Array.from(this._entries.keys())) {
      if (!seen.has(key)) {
        this._entries.delete(key);
      }
    }
    this.rebuildClaims();
    this.emitChangeIfStructural();
    this.ensureLoop();
  }

  /** Remote agents as the cursor overlay draws them. */
  getAll(): UpmadeRemoteAgentCursor[] {
    const now = performance.now();
    return Array.from(this._entries.values()).map(entry => {
      // While home, the cursor as it was last shown before (it fades out there, its caret with it), with the agent's
      // current look.
      const home = !!entry.agent.home;
      const shown = entry.homeSnapshot?.agent ?? entry.agent;
      return {
        key: entry.key,
        clientId: entry.clientId,
        isRemote: true as const,
        id: entry.agent.id,
        name: entry.agent.name,
        color: entry.agent.color,
        ...(entry.agent.avatarUrl ? { avatarUrl: entry.agent.avatarUrl } : {}),
        ...(entry.agent.cursorIcon ? { cursorIcon: entry.agent.cursorIcon } : {}),
        status: shown.status ?? undefined,
        visible: entry.agent.visible,
        position: { ...(entry.homeSnapshot?.position ?? entry.rendered) },
        attachedTo: home ? null : entry.agent.attachedTo,
        isMoving: !home && this.isGliding(entry, now),
        selectedObjectIds: [...shown.selectedObjectIds],
        isPressed: home ? false : entry.agent.isPressed,
        pressCount: shown.pressCount,
        activeAction: shown.activeAction as UpmadeAgenticActionType | null,
        queueLength: shown.queueLength,
        canUndo: false,
        canRedo: false,
        ...(shown.caret ? { caret: { ...shown.caret } } : {}),
        ...(home ? { home: true as const } : {}),
      };
    });
  }

  /** Remote agents as reported in `agentsChange`. */
  getPresences(): UpmadeRemoteAgentPresence[] {
    return Array.from(this._entries.values()).map(entry => ({
      id: entry.agent.id,
      kind: 'agent' as const,
      name: entry.agent.name,
      displayName: entry.agent.name,
      color: entry.agent.color,
      ...(entry.agent.avatarUrl ? { avatarUrl: entry.agent.avatarUrl, profileImageUrl: entry.agent.avatarUrl } : {}),
      status: entry.agent.status,
      visible: entry.agent.visible,
      activeAction: entry.agent.activeAction as UpmadeAgenticActionType | null,
      queueLength: entry.agent.queueLength,
      isRemote: true as const,
      clientId: entry.clientId,
      ...(entry.hostUser ? { hostUser: entry.hostUser } : {}),
      ...(entry.agent.home ? { isHome: true as const } : {}),
    }));
  }

  /**
   * Whether a remote agent works on the object. Targets conflict with remote agents' running actions and
   * selections, references only with their running actions. An action that is already `isExecuting` doesn't conflict
   * with agents who only change the data of a widget.
   */
  isClaimed(objectId: string, kind: 'target' | 'reference', isExecuting = false): boolean {
    const conflicts = (claims: Map<string, boolean>) => (isExecuting ? claims.get(objectId) === true : claims.has(objectId));
    return conflicts(this._claimed) || (kind === 'target' && conflicts(this._selected));
  }

  /** Subscribes to structural changes (agents added or removed, name, color, icon, status, activity, selection). */
  onChange(listener: () => void): () => void {
    this._changeListeners.add(listener);
    return () => this._changeListeners.delete(listener);
  }

  /** Subscribes to animation frames while remote agents exist. */
  onFrame(listener: () => void): () => void {
    this._frameListeners.add(listener);
    return () => this._frameListeners.delete(listener);
  }

  /**
   * Advances gliding cursors and resolves attachments. Called by the internal loop; public for testing.
   */
  tick(now: number = performance.now()): void {
    this._entries.forEach(entry => {
      // One entry that fails (it comes from another client) must not stop the others or the frame listeners.
      UpmadeEventHelper.callListener(() => {
        // Hidden while home: it shows again where it is when it is back.
        if (entry.agent.home) {
          entry.rendered = { ...entry.to };
          return;
        }
        const attached = entry.agent.attachedTo ? this._core.agenticCursorManager?.resolveTarget(entry.agent.attachedTo) : null;
        if (attached && !this.isGliding(entry, now)) {
          entry.rendered = attached;
          return;
        }
        const progress = Math.min(1, Math.max(0, (now - entry.startedAt) / AGENT_BROADCAST_INTERVAL_MS));
        entry.rendered = {
          x: entry.from.x + (entry.to.x - entry.from.x) * progress,
          y: entry.from.y + (entry.to.y - entry.from.y) * progress,
        };
      }, 'Remote agent listener');
    });
    this._frameListeners.forEach(listener => UpmadeEventHelper.callListener(listener, 'Remote agent listener'));
  }

  /**
   * Counts the calls to `clear()`: what was drawn of the agents before, e.g. cursors still fading out, belongs to the
   * workspace that was left.
   */
  get generation(): number {
    return this._generation;
  }

  /** Forgets all remote agents, e.g. on a workspace switch. */
  clear(): void {
    this._generation++;
    if (this._entries.size === 0) {
      return;
    }
    this._entries.clear();
    this.rebuildClaims();
    this.emitChangeIfStructural();
    this.stopLoop();
  }

  private isGliding(entry: RemoteAgentEntry, now: number): boolean {
    return now - entry.startedAt < AGENT_BROADCAST_INTERVAL_MS && (entry.from.x !== entry.to.x || entry.from.y !== entry.to.y);
  }

  private rebuildClaims(): void {
    this._claimed = new Map();
    this._selected = new Map();
    this._entries.forEach(({ agent }) => {
      const isExclusive = !WIDGET_DATA_ACTIONS.has(agent.activeAction);
      agent.claimedObjectIds.forEach(id => this._claimed.set(id, isExclusive || this._claimed.get(id) === true));
      agent.selectedObjectIds.forEach(id => this._selected.set(id, isExclusive || this._selected.get(id) === true));
    });
  }

  private emitChangeIfStructural(): void {
    const key = JSON.stringify(
      Array.from(this._entries.values()).map(entry => {
        const { position: _position, attachedTo: _attachedTo, isPressed: _isPressed, ...rest } = entry.agent;
        return [entry.key, rest, entry.hostUser?.displayName ?? null];
      }),
    );
    if (key === this._structureKey) {
      return;
    }
    this._structureKey = key;
    this._changeListeners.forEach(listener => UpmadeEventHelper.callListener(listener, 'Remote agent listener'));
  }

  private ensureLoop(): void {
    if (this._rafId !== null || this._entries.size === 0 || typeof requestAnimationFrame !== 'function') {
      return;
    }
    const loop = (time: number) => {
      this._rafId = null;
      try {
        this.tick(time);
      } finally {
        if (this._entries.size > 0 && this._rafId === null) {
          this._rafId = requestAnimationFrame(loop);
        }
      }
    };
    this._rafId = requestAnimationFrame(loop);
  }

  private stopLoop(): void {
    if (this._rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this._rafId);
    }
    this._rafId = null;
  }
}

/** Awareness comes from other clients: accept only well-formed agents, with bounded strings and lists. */
function parseAgent(raw: unknown): UpmadeAwarenessAgent | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const value = raw as Record<string, unknown>;
  const position = value['position'] as Record<string, unknown> | undefined;
  if (
    typeof value['id'] !== 'string' ||
    value['id'].length === 0 ||
    typeof value['name'] !== 'string' ||
    typeof value['color'] !== 'string' ||
    !position ||
    !UpmadeMathHelper.isFiniteNumber(position['x']) ||
    !UpmadeMathHelper.isFiniteNumber(position['y'])
  ) {
    return null;
  }
  return {
    id: value['id'].slice(0, MAX_NAME_LENGTH),
    name: value['name'].slice(0, MAX_NAME_LENGTH),
    color: value['color'].slice(0, MAX_NAME_LENGTH),
    ...(UpmadeViewportOverlayHelper.isSafeImageUrl(value['avatarUrl']) ? { avatarUrl: value['avatarUrl'] } : {}),
    // Only icons the overlay can draw (as an image, never as markup).
    ...(UpmadeViewportOverlayHelper.getCursorIconSrc(value['cursorIcon']) ? { cursorIcon: value['cursorIcon'] as string } : {}),
    status: typeof value['status'] === 'string' && value['status'] ? value['status'].slice(0, AGENT_BROADCAST_MAX_STATUS_LENGTH) : null,
    visible: value['visible'] !== false,
    activeAction: typeof value['activeAction'] === 'string' ? value['activeAction'] : null,
    queueLength: UpmadeMathHelper.isFiniteNumber(value['queueLength']) ? Math.max(0, Math.floor(value['queueLength'])) : 0,
    position: { x: position['x'] as number, y: position['y'] as number },
    attachedTo: parseAttachment(value['attachedTo']),
    isPressed: value['isPressed'] === true,
    pressCount: UpmadeMathHelper.isFiniteNumber(value['pressCount']) ? Math.max(0, Math.floor(value['pressCount'])) : 0,
    selectedObjectIds: parseIds(value['selectedObjectIds']),
    claimedObjectIds: parseIds(value['claimedObjectIds']),
    ...parseCaret(value['caret']),
    ...(value['home'] === true ? { home: true as const } : {}),
  };
}

function parseCaret(raw: unknown): { caret?: UpmadeAgenticCaret } {
  if (!raw || typeof raw !== 'object') {
    return {};
  }
  const value = raw as Record<string, unknown>;
  if (typeof value['objectId'] !== 'string' || value['objectId'].length === 0 || value['objectId'].length > MAX_NAME_LENGTH) {
    return {};
  }
  const key = UpmadeMathHelper.isFiniteNumber(value['key']) ? Math.max(0, Math.floor(value['key'])) : 0;
  return { caret: { objectId: value['objectId'], isTyping: value['isTyping'] === true, key } };
}

function parseAttachment(raw: unknown): UpmadeAgenticAttachment | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const value = raw as Record<string, unknown>;
  const offset = value['offset'] as Record<string, unknown> | undefined;
  if (typeof value['objectId'] !== 'string' || value['objectId'].length === 0 || value['objectId'].length > MAX_NAME_LENGTH) {
    return null;
  }
  // An element inside an object can only be resolved where its content reports it: follow the position instead
  // of sticking to the object's anchor.
  if (value['selector'] !== undefined) {
    return null;
  }
  return {
    objectId: value['objectId'],
    // Known anchors only: an inherited key such as "toString" would break the anchor lookup.
    anchor: isAgenticAnchor(value['anchor']) ? value['anchor'] : 'center',
    offset: { x: UpmadeMathHelper.isFiniteNumber(offset?.['x']) ? (offset!['x'] as number) : 0, y: UpmadeMathHelper.isFiniteNumber(offset?.['y']) ? (offset!['y'] as number) : 0 },
  };
}

function parseIds(raw: unknown): string[] {
  return Array.isArray(raw) ? raw.filter((id): id is string => typeof id === 'string' && id.length > 0).slice(0, AGENT_BROADCAST_MAX_IDS) : [];
}

function parseHostUser(raw: unknown): { id: string; displayName?: string; color?: string } | undefined {
  if (!raw || typeof raw !== 'object' || typeof (raw as Record<string, unknown>)['id'] !== 'string') {
    return undefined;
  }
  const value = raw as Record<string, unknown>;
  return {
    id: value['id'] as string,
    ...(typeof value['displayName'] === 'string' ? { displayName: value['displayName'] } : {}),
    ...(typeof value['color'] === 'string' ? { color: value['color'] } : {}),
  };
}
