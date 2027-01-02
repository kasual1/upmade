import * as Y from 'yjs';
import { Awareness } from 'y-protocols/awareness';
import { UpmadeReviver } from '../core/reviver.class';
import { UpmadeBaseObject } from '../objects/base-object.class';
import { UpmadeLine } from '../objects/line.class';
import { UpmadeSelectionBox } from '../objects/selection-box.class';
import { UpmadeSelectionGroup } from '../objects/selection-group.class';
import { UpmadeUnknownObject } from '../objects/unknown-object.class';
import { UpmadeWidgetError } from '../objects/widget-error.class';
import { UpmadeWidgetObject, type UpmadeWidgetAvailability } from '../objects/widget-object.class';
import type { UpmadeCore } from '../core/core.class';
import { ISyncProvider } from '../../interfaces/sync-provider.interface';
import { UpmadeSyncConfig } from '../../interfaces/sync-config.interface';
import { DEFAULT_SYNC_CONFIG } from '../../configs/default-sync.config';
import { UpmadeUndoState } from '../../interfaces/undo-state.interface';
import { UpmadeDocumentType } from '../../interfaces/document-metadata.interface';
import { CURRENT_WORKSPACE_SCHEMA_VERSION } from '../../constants/schema.constants';
import { UpmadeQuadtree } from './quadtree.structure';
import { IUpmadeUser } from '../../interfaces/user.interface';
import { runMigrations } from '../../helpers/migration.helper';
import { WORKSPACE_MIGRATIONS } from '../../migrations/workspace.migrations';
import { UpmadeUserColorHelper } from '../../helpers/user-color.helper';
import { UpmadeViewportOverlayHelper } from '../../helpers/viewport-overlay.helper';
import { ObjectHelper } from '../../helpers/object.helper';
import { UpmadeAgentOrigin } from './agent-origin.class';
import type { UpmadeObjectChangeSource } from '../../interfaces/object-change-event.interface';
import type { UpmadeAwarenessAgent } from '../../interfaces/agent.interface';
import type { UpmadeRemoteTextCaret } from '../../interfaces/remote-cursor.interface';
import { UpmadeEventHelper } from '../../helpers/event.helper';
import { UpmadePath } from '../objects/path.class';
import { UPMADE_LIVE_STROKE_FIELD, UpmadeLiveStroke, UpmadeLiveStrokeHelper } from '../../helpers/live-stroke.helper';
import type { UpmadeWidgetDataChangeEvent, UpmadeWidgetUpdateOptions, UpmadeWidgetUpdateResult } from '../../interfaces/widget-data.interface';
import type { UpmadeWidgetErrorData } from '../../interfaces/widget-protocol.interface';
import type { UpmadeWidgetDataChange } from './widget-data.structure';
import { isStoredWidget, UpmadeWidgetDataStore, type UpmadeStoredWidgetData, type UpmadeWidgetDataReport } from './widget-data-store.structure';
import { COLLABORATORS, LOCAL_USER, UpmadeWidgetHistory, type UpmadeWidgetAuthor } from './widget-history.structure';

/** Per-agent history of an agentic cursor. */
interface UpmadeAgentHistory {
  origin: UpmadeAgentOrigin;
  undoManager: Y.UndoManager;
  /** Set while this agent's undo/redo runs, so the resulting events carry a source. */
  historyAction: 'undo' | 'redo' | null;
  /** Set while a rollback runs; its events are not emitted. */
  suppressEvents: boolean;
}

/** Result of an agent undo or redo. */

/** Longest status a user shares with collaborators (like an agent's status). */
const USER_STATUS_MAX_LENGTH = 200;
/** Shortest and longest time between two shares of the stroke the local user is drawing; longer strokes are shared less often. */
const LIVE_STROKE_MIN_INTERVAL_MS = 50;
const LIVE_STROKE_MAX_INTERVAL_MS = 250;
/** Points of a stroke that add 1 ms between two shares, so a long stroke sends fewer bytes per second. */
const LIVE_STROKE_POINTS_PER_MS = 4;
/**
 * How long a collaborator's stroke stays shown after they stop sharing it without it being in the document,
 * in case the finished stroke is still on its way. A stroke they gave up (e.g. a pinch) disappears after it.
 */
const REMOTE_PENDING_GRACE_MS = 1000;
/** Most collaborators' strokes shown at once; more are ignored, as awareness states can come from any client. */
const MAX_REMOTE_PENDING_STROKES = 32;
/** Most strokes of one collaborator kept for the grace period at once (e.g. quick strokes while document updates lag). */
const MAX_REMOTE_PENDING_GRACE_PER_CLIENT = 3;
/**
 * Time the receiver spends building collaborators' strokes: at most this much at once, refilled at the same rate per
 * second, so about a tenth of the main thread. A long stroke costs a few ms to build on desktop, several times more on
 * a phone, and awareness messages arrive as often as their senders (or a misbehaving client) send them. Beyond the
 * budget, a stroke is built from the collaborator's latest state once there is time again.
 */
const REMOTE_PENDING_BUILD_BUDGET_MS = 100;
/**
 * Most build time owed at once. A pause of the page while a stroke is built (a debugger, a frozen or sleeping device)
 * is counted as build time; it delays the next build by at most a few seconds.
 */
const REMOTE_PENDING_BUILD_MAX_DEBT_MS = 5 * REMOTE_PENDING_BUILD_BUDGET_MS;

/** Transaction origins for widget data that no history records: background updates, conversions and the removal of leftovers. */
const WIDGET_BACKGROUND_ORIGIN = 'widget';
const WIDGET_CONVERSION_ORIGIN = 'widget-migration';
const WIDGET_CLEANUP_ORIGIN = 'widget-cleanup';
/** Origins of changes that are nobody's, so they don't keep anyone from undoing the creation of a widget. */
const NEUTRAL_ORIGINS: ReadonlySet<unknown> = new Set([WIDGET_BACKGROUND_ORIGIN, WIDGET_CONVERSION_ORIGIN, WIDGET_CLEANUP_ORIGIN, 'migration', 'metadata']);

/** Why a widget's data can't be changed, by its availability. */
const READ_ONLY_REASONS: Record<UpmadeWidgetAvailability, string | undefined> = {
  ready: undefined,
  missing: 'is not registered, so its data can only be kept as it is',
  newer: 'has data of a later version than the one installed',
  outdated: 'has data of an earlier version, which has to be converted first',
};

function toWidgetErrorData(error: unknown): UpmadeWidgetErrorData {
  if (error instanceof UpmadeWidgetError) {
    const { code, message, path } = error;
    return path === undefined ? { code, message } : { code, message, path };
  }
  console.error("[Upmade] A widget's data could not be changed:", error);
  return { code: 'failed', message: error instanceof Error ? error.message : String(error) };
}

/** A monotonic clock in ms for the build budget. */
const remotePendingClock = (): number => (typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now());
export interface UpmadeAgentHistoryResult {
  /** `'empty'`: nothing to undo/redo. `'conflict'`: the step was fully superseded by other changes and dropped. */
  status: 'done' | 'empty' | 'conflict';
  /** IDs of the objects the step touched. */
  objectIds: string[];
}

/**
 * The objects of an `UpmadeObjectMap` by ID, counting the changes to its entries (see `UpmadeObjectMap.revision`).
 * Setting an ID to the instance it already holds is no change.
 */
class UpmadeObjectIdMap<T> extends Map<string, T> {
  revision = 0;

  override set(id: string, object: T): this {
    if (super.get(id) !== object) {
      this.revision++;
    }
    return super.set(id, object);
  }

  override delete(id: string): boolean {
    const deleted = super.delete(id);
    if (deleted) {
      this.revision++;
    }
    return deleted;
  }

  override clear(): void {
    if (this.size > 0) {
      this.revision++;
    }
    super.clear();
  }
}

/**
 * A synchronized object map that stores and manages drawable objects on the canvas.
 * This structure integrates with Yjs for real-time collaboration and persistence,
 * uses a quadtree for efficient spatial queries, and provides undo/redo functionality.
 *
 * @template T - The type of objects stored, must extend UpmadeBaseObject
 */
export class UpmadeObjectMap<T extends UpmadeBaseObject<any>> {
  private quadtree: UpmadeQuadtree<T>;
  private _ydoc: Y.Doc | null = null;
  private _objectsMap: Y.Map<any> | null = null;
  private _metadataMap: Y.Map<any> | null = null;
  private _widgetData: UpmadeWidgetDataStore | null = null;
  private _widgetHistory: UpmadeWidgetHistory | null = null;
  private _widgetDataListeners: ((event: UpmadeWidgetDataChangeEvent) => void)[] = [];
  private _widgetDataEvents: UpmadeWidgetDataChangeEvent[] = [];
  /** The undo step that the next update with the same group joins, as long as it is the newest one. */
  private _openWidgetStep: { objectId: string; group: string; step: unknown } | null = null;
  private _providers: ISyncProvider[] = [];
  private _undoManager: Y.UndoManager | null = null;
  private _reviver: UpmadeReviver | null = null;
  private _core: UpmadeCore | null = null;
  private _workspaceId: string | null = null;
  private _isReady: boolean = false;
  private _temporaryItemsCount: number = 0;
  private _idMap = new UpmadeObjectIdMap<T>();
  private _awareness: Awareness | null = null;
  private _networkSyncPromise: Promise<void> | null = null;
  private _fullSyncPromise: Promise<boolean> | null = null;
  private _isFullySynced = false;
  /** When true this map is a background worker: it never renders, emits, or wires awareness. */
  private _headless: boolean = false;

  // Store observer/listener references for cleanup
  private _objectsObserver: ((event: Y.YMapEvent<any>) => void) | null = null;
  private _stackItemAddedHandler: ((event: any) => void) | null = null;
  private _stackItemPoppedHandler: ((event: any) => void) | null = null;
  private _awarenessChangeHandler: ((change: { added: number[]; updated: number[]; removed: number[] }, origin: string) => void) | null = null;
  private _awarenessChangeCallbacks: ((states: Map<number, Record<string, any>>) => void)[] = [];
  private _objectsChangeCallbacks: (() => void)[] = [];
  private _localObjectsChangeCallbacks: ((keys: Set<string>) => void)[] = [];
  private _lastAwarenessEmitTime: number = 0;
  private _awarenessEmitTimeout: ReturnType<typeof setTimeout> | null = null;
  private readonly AWARENESS_THROTTLE_INTERVAL = 100; // milliseconds

  /**
   * While greater than zero, update() only modifies local state (quadtree + idMap)
   * without writing to Yjs. Used during drag operations to avoid
   * redundant full serializations of every child object per frame.
   */
  private _localOnlyDepth = 0;

  /** Stack of agent origins; writes use the top one instead of `'local'`. */
  private _originStack: UpmadeAgentOrigin[] = [];
  /** Objects whose local writes go to an agent's running action (see `routeLocalWrites`). */
  private readonly _routedObjects = new Map<string, UpmadeAgentOrigin>();
  /** Routed objects a running `transaction()` changed: written once it ends. */
  private readonly _deferredRoutedWrites = new Map<string, UpmadeAgentOrigin>();
  /** Nesting depth of `transaction()`. */
  private _transactionDepth = 0;
  /** Per-agent histories, keyed by agentic cursor ID. */
  private _agents = new Map<string, UpmadeAgentHistory>();
  private _beforeDestroyCallbacks: (() => void)[] = [];
  private _historyClearedCallbacks: (() => void)[] = [];
  /** Object the local user is drawing; also tracked without awareness. */
  private _localActiveDrawingObjectId: string | null = null;
  /**
   * Objects the local user is still making, e.g. a brush stroke while it is drawn. They are kept in the
   * quadtree and idMap only, and written to Yjs once, by `commit()`. See `insert(object, { pending: true })`.
   */
  private _pendingIds = new Set<string>();
  /**
   * The pending stroke the local user is drawing, shared with collaborators through awareness (field `pendingStroke`)
   * until it is committed, so they see it grow. Shares are throttled. Every awareness message carries the whole local
   * state, so other fields set meanwhile (cursor, agents, ...) are stashed and go out with the next share.
   */
  private _liveStrokeId: string | null = null;
  private _liveStrokeVersion = 0;
  /** The payload of the live stroke's latest state. */
  private _liveStrokePayload: UpmadeLiveStroke | null = null;
  /** The payload in the local awareness state, `null` when the field holds no stroke. */
  private _liveStrokeSharedPayload: UpmadeLiveStroke | null = null;
  private _liveStrokeLastShareTime = 0;
  private _liveStrokeShareTimeout: ReturnType<typeof setTimeout> | null = null;
  private _liveStrokeStash = new Map<string, unknown>();
  /**
   * Strokes collaborators are drawing, built from their awareness state. They are kept apart from the quadtree
   * and idMap, so queries, selection, tools, events and writes never see them; only rendering, new zIndexes and
   * the cursor tip do. The finished stroke replaces one when it arrives through Yjs.
   */
  private _remotePending = new Map<string, { object: T; clientId: number; version: number; truncated: boolean }>();
  /** The stroke each collaborator is drawing, by awareness client ID. */
  private _remotePendingIdByClient = new Map<number, string>();
  /** Strokes a collaborator stopped sharing that are not in the document (yet), with the timer that drops them. */
  private _remotePendingGraceTimeouts = new Map<string, ReturnType<typeof setTimeout>>();
  /** Build time left, in ms, see `REMOTE_PENDING_BUILD_BUDGET_MS`, and when it was last refilled. */
  private _remotePendingBuildBudget = REMOTE_PENDING_BUILD_BUDGET_MS;
  private _remotePendingBuildBudgetTime: number | null = null;
  /**
   * Collaborators whose shared stroke changed while the build budget was spent, longest waiting first, with the ID of
   * the stroke they wait for: as when it is shown, the first collaborator to share an ID owns it.
   */
  private _remotePendingDeferredClients = new Map<number, string>();
  private _remotePendingDeferredTimeout: ReturnType<typeof setTimeout> | null = null;
  /** Set while deferred strokes are built, which then do not queue behind each other. */
  private _isApplyingDeferredRemoteLiveStrokes = false;
  /** Stack item meta key holding the object IDs an agent step touched. */
  private static readonly AGENT_IDS_META = 'upmade:objectIds';
  /** Stack item meta key holding the group (e.g. a chat prompt) of steps moved to the user's history. */
  private static readonly ACTOR_GROUP_META = 'upmade:actorGroup';

  /**
   * Tracks whether we're currently executing inside a `transaction()`
   * callback. While true, `markUndoBoundary()` is a no-op so nested
   * insert/remove calls don't split the in-progress undo step.
   */
  private _inTransaction = false;

  /**
   * Indicates whether the object map has been initialized and is ready for use.
   * @returns `true` if providers are connected and the map is operational
   */
  get isReady(): boolean {
    return this._isReady;
  }

  /**
   * Promise that settles when network providers finish connecting.
   * Resolves immediately if no network providers. Awaited by the loading overlay.
   */
  whenNetworkSynced(): Promise<void> {
    return this._networkSyncPromise ?? Promise.resolve();
  }

  /**
   * Whether every network provider has received the whole document at least once, so nothing that others did before is
   * missing here. Unlike `whenNetworkSynced()`, a failed connection doesn't count. `true` without network providers.
   */
  get isFullySynced(): boolean {
    return this._isFullySynced;
  }

  /**
   * Resolves with `true` once `isFullySynced` is, and with `false` if a provider failed for good. Stays pending while
   * a provider is still trying, e.g. offline.
   */
  whenFullySynced(): Promise<boolean> {
    return this._fullSyncPromise ?? Promise.resolve(false);
  }

  /**
   * Whether this map runs detached from the rendered canvas.
   */
  get isHeadless(): boolean {
    return this._headless;
  }

  /**
   * Returns the Yjs Awareness instance, if a network provider is available.
   */
  get awareness(): Awareness | null {
    return this._awareness;
  }

  /**
   * Whether a network awareness instance is available.
   */
  get hasAwareness(): boolean {
    return !!this._awareness;
  }

  /**
   * Returns the local client ID from the awareness instance.
   * Used to filter out the local user when rendering remote cursors.
   */
  get localClientId(): number | null {
    return this._awareness?.clientID ?? null;
  }

  /**
   * The Yjs client ID of this document. Equals the awareness client ID whenever awareness exists,
   * and also identifies this tab when there is no awareness.
   */
  get docClientId(): number | null {
    return this._ydoc?.clientID ?? null;
  }

  /** ID of the object the local user is currently drawing, also without awareness. */
  get localActiveDrawingObjectId(): string | null {
    return this._localActiveDrawingObjectId;
  }

  /** The agent origin writes currently use, or `null` for regular `'local'` writes. */
  get activeAgentOrigin(): UpmadeAgentOrigin | null {
    return this._originStack.length > 0 ? this._originStack[this._originStack.length - 1] : null;
  }

  /** Origin for persisted writes. */
  private get writeOrigin(): 'local' | UpmadeAgentOrigin {
    return this.activeAgentOrigin ?? 'local';
  }

  /**
   * Routes the local user's writes to an object through an agent origin until the returned function is called:
   * they then belong to that agent's running action, e.g. the user moving a placeholder the action waits to fill,
   * so rolling the action back or undoing it covers them too. Inside `transaction()` they are written right after
   * it, in a transaction of their own. @internal
   */
  routeLocalWrites(objectId: string, origin: UpmadeAgentOrigin): () => void {
    this._routedObjects.set(objectId, origin);
    return () => {
      if (this._routedObjects.get(objectId) === origin) {
        this._routedObjects.delete(objectId);
      }
    };
  }

  /** The origin a local write to an object is routed through, if any (see `routeLocalWrites`). */
  private routedOrigin(objectId: string): UpmadeAgentOrigin | undefined {
    return this.activeAgentOrigin ? undefined : this._routedObjects.get(objectId);
  }

  /** Writes the routed objects a `transaction()` changed, each in a transaction with its origin. */
  private flushRoutedWrites(): void {
    if (this._deferredRoutedWrites.size === 0) {
      return;
    }
    const writes = Array.from(this._deferredRoutedWrites);
    this._deferredRoutedWrites.clear();
    for (const [id, origin] of writes) {
      const object = this._idMap.get(id);
      this._ydoc?.transact(() => {
        if (object && this.isPersistable(object)) {
          this._objectsMap?.set(id, this.serializeForDocument(object));
        } else if (!object) {
          this.deleteFromDocument(id);
        }
      }, origin);
    }
  }

  /**
   * Whether a Yjs transaction or its observer phase is running. Undo managers must not be
   * driven from inside one: Yjs would record the resulting changes as part of the running undo.
   */
  get isInsideYjsCallback(): boolean {
    const doc = this._ydoc as (Y.Doc & { _transaction: unknown; _transactionCleanups: unknown[] }) | null;
    return !!doc && (doc._transaction !== null || doc._transactionCleanups.length > 0);
  }

  /**
   * Runs `fn` with an agent origin: every write inside goes to that agent's history instead of the
   * user's. `fn` must be synchronous so the origin never leaks to other code.
   */
  withOrigin<R>(origin: UpmadeAgentOrigin, fn: () => R): R {
    if (!origin) {
      throw new TypeError('An agent origin is required.');
    }
    this._originStack.push(origin);
    try {
      const result = fn();
      if (result && typeof (result as unknown as PromiseLike<unknown>).then === 'function') {
        throw new TypeError('withOrigin callbacks must be synchronous.');
      }
      return result;
    } finally {
      this._originStack.pop();
    }
  }

  /**
   * Sets the local user identity in the awareness state.
   * This broadcasts the user's identity to all connected peers.
   */
  setLocalUser(user?: IUpmadeUser): void {
    if (!this._awareness || !user) {
      return;
    }
    const displayName = user.displayName || user.firstName || 'Anonymous';
    this.setLocalAwarenessField('user', {
      id: user.id,
      displayName,
      color: user.color || UpmadeUserColorHelper.generateColorFromName(displayName),
      ...(UpmadeViewportOverlayHelper.getCursorIconSrc(user.cursorIcon) ? { cursorIcon: user.cursorIcon } : {}),
    });
  }

  /**
   * Shares what the local user is doing (e.g. `'typing…'`) with collaborators, who see it in place of the user's
   * name on their cursor label (awareness field `status`). `null` or `''` removes it. Cut to 200 characters.
   */
  setLocalStatus(status: string | null): void {
    if (!this._awareness || this._headless) {
      return;
    }
    this.setLocalAwarenessField('status', status ? status.slice(0, USER_STATUS_MAX_LENGTH) : null);
  }

  /**
   * Shares the agents of this client with collaborators (awareness field `agents`); `null` or an
   * empty list removes the field. No-op without awareness and for background maps.
   */
  setLocalAgents(agents: UpmadeAwarenessAgent[] | null): void {
    if (!this._awareness || this._headless) {
      return;
    }
    this.setLocalAwarenessField('agents', agents && agents.length > 0 ? agents : null);
  }

  /**
   * Shares where the local user's caret is while they edit a text or a shape's text (awareness field `textCaret`), so
   * collaborators see it there; `null` removes it. No-op without awareness and for background maps.
   */
  setLocalTextCaret(caret: UpmadeRemoteTextCaret | null): void {
    if (!this._awareness || this._headless) {
      return;
    }
    this.setLocalAwarenessField('textCaret', caret ? { objectId: caret.objectId, head: caret.head } : null);
  }

  /**
   * Updates the local cursor position in the awareness state.
   * This broadcasts the cursor position to all connected peers.
   */
  updateCursorPosition(x: number, y: number): void {
    if (!this._awareness) {
      return;
    }
    this.setLocalAwarenessField('cursor', { x, y });
  }

  /**
   * Clears the local cursor position (e.g., when the pointer leaves the canvas).
   */
  clearCursorPosition(): void {
    if (!this._awareness) {
      return;
    }
    this.setLocalAwarenessField('cursor', null);
  }

  /**
   * Sets the ID of the object currently being drawn by the local user.
   * Remote clients use this to derive cursor position from the object's latest
   * coordinates instead of the throttled awareness cursor, reducing desync.
   * Pass `null` when drawing ends.
   */
  setActiveDrawingObject(objectId: string | null): void {
    this._localActiveDrawingObjectId = objectId;
    if (!this._awareness) {
      return;
    }
    this.setLocalAwarenessField('activeObjectId', objectId);
  }

  /**
   * Broadcasts the local user's selection box bounds via awareness.
   * Remote clients use this to render the selection rectangle in the user's color.
   */
  setLocalSelectionBox(box: { x: number; y: number; width: number; height: number }): void {
    if (!this._awareness) {
      return;
    }
    this.setLocalAwarenessField('selectionBox', box);
  }

  /**
   * Clears the local selection box from awareness (e.g., when selection completes or is cancelled).
   */
  clearLocalSelectionBox(): void {
    if (!this._awareness) {
      return;
    }
    this.setLocalAwarenessField('selectionBox', null);
  }

  /**
   * Removes selection groups whose owner is no longer present in awareness.
   * Called when remote clients disconnect to prevent orphaned selection groups
   * from persisting in the workspace state.
   */
  removeOrphanedSelectionGroups(): void {
    if (!this._awareness) {
      return;
    }

    const states = this._awareness.getStates();
    const activeUserIds = new Set<string>();
    states.forEach(state => {
      const userId = (state.user as { id?: string } | undefined)?.id;
      if (userId) {
        activeUserIds.add(userId);
      }
    });

    const localUserId = this._core?.user?.id;

    const orphanedGroups = this.quadtree.filter(
      o => o instanceof UpmadeSelectionGroup
        && o.userId != null
        && o.userId !== localUserId
        && !activeUserIds.has(o.userId),
    );

    for (const group of orphanedGroups) {
      this.quadtree.remove(o => o.id === group.id);
      this._idMap.delete(group.id);

      if (this._objectsMap) {
        this._ydoc!.transact(() => {
          this._objectsMap!.delete(group.id);
        }, 'local');
      }
    }

    if (orphanedGroups.length > 0) {
      this._core?.store.invalidateSelectionCache();
      this.requestRerender();
    }
  }

  /** Rerenders the canvas unless this map is running headless. */
  private requestRerender(): void {
    if (this._headless) {
      return;
    }
    this._core?.rerender();
  }

  /**
   * Strokes collaborators are drawing right now, as they last shared them, until the finished stroke reaches this
   * client. They are not part of the workspace: `allObjects()`, `findById()`, queries and writes never include them.
   */
  get remotePendingObjects(): T[] {
    if (this._remotePending.size === 0) {
      return [];
    }
    return Array.from(this._remotePending.values(), entry => entry.object);
  }

  /** Whether `objectId` is a stroke a collaborator is drawing, see `remotePendingObjects`. */
  isRemotePending(objectId: string): boolean {
    return this._remotePending.has(objectId);
  }

  /** The stroke a collaborator is drawing with this ID, see `remotePendingObjects`. */
  findRemotePendingById(objectId: string): T | undefined {
    return this._remotePending.get(objectId)?.object;
  }

  /**
   * Whether the collaborator's stroke `objectId` has more points than are shared, so it ends short of their pointer
   * (see `UPMADE_LIVE_STROKE_MAX_POINTS`).
   */
  isRemotePendingTruncated(objectId: string): boolean {
    return !!this._remotePending.get(objectId)?.truncated;
  }

  /**
   * Sets a field of the local awareness state. While a stroke is shared it goes out with the stroke's next share:
   * every awareness message carries the whole local state, so a message of its own would send the stroke again.
   */
  private setLocalAwarenessField(field: string, value: unknown): void {
    if (!this._awareness) {
      return;
    }
    if (this._liveStrokeId) {
      this._liveStrokeStash.set(field, value);
      this.scheduleLiveStrokeShare();
      return;
    }
    // A stroke that ended inside a Yjs transaction sends its stash afterwards: it must not bring back an older value.
    this._liveStrokeStash.delete(field);
    this._awareness.setLocalStateField(field, value);
  }

  /**
   * Starts sharing a pending path the local user draws with collaborators. Its first share waits one interval, like
   * the next ones, so a stroke given up right away (the first finger of a pinch) is never sent.
   */
  private startLiveStroke(object: T): void {
    if (!this._awareness || this._headless || !(object instanceof UpmadePath)) {
      return;
    }
    this._liveStrokeId = object.id;
    this._liveStrokeVersion = 0;
    this._liveStrokePayload = null;
    this._liveStrokeLastShareTime = Date.now();
    this.scheduleLiveStrokeShare();
  }

  /** Shares the next state of the live stroke `objectId`, see `scheduleLiveStrokeShare()`. */
  private liveStrokeChanged(objectId: string): void {
    if (this._liveStrokeId !== objectId) {
      return;
    }
    this._liveStrokeVersion++;
    this.scheduleLiveStrokeShare();
  }

  /**
   * Shares the live stroke once the last share is one interval ago, between 50 ms and 250 ms: every awareness message
   * carries the whole stroke, so a long one is shared less often. Never synchronously, so the changes a gesture makes
   * at once go out together, and the last ones before `commit()` not at all.
   */
  private scheduleLiveStrokeShare(): void {
    if (this._liveStrokeShareTimeout !== null) {
      return;
    }
    const points = this._liveStrokePayload ? this._liveStrokePayload.points.length / 2 : 0;
    const interval = Math.min(LIVE_STROKE_MAX_INTERVAL_MS, Math.max(LIVE_STROKE_MIN_INTERVAL_MS, points / LIVE_STROKE_POINTS_PER_MS));
    const elapsed = Date.now() - this._liveStrokeLastShareTime;
    this._liveStrokeShareTimeout = setTimeout(() => {
      this._liveStrokeShareTimeout = null;
      this.shareLiveStroke();
    }, Math.max(0, interval - elapsed));
    if (typeof this._liveStrokeShareTimeout.unref === 'function') {
      this._liveStrokeShareTimeout.unref();
    }
  }

  /** Writes the live stroke and the stashed fields to the local awareness state, as one message. */
  private shareLiveStroke(): void {
    if (this._liveStrokeShareTimeout !== null) {
      clearTimeout(this._liveStrokeShareTimeout);
      this._liveStrokeShareTimeout = null;
    }
    const awareness = this._awareness;
    const state = awareness?.getLocalState();
    const object = this._liveStrokeId ? this._idMap.get(this._liveStrokeId) : undefined;
    if (!awareness || !state || !(object instanceof UpmadePath)) {
      return;
    }
    const previous = this._liveStrokePayload;
    if (!previous || previous.v !== this._liveStrokeVersion) {
      const payload = UpmadeLiveStrokeHelper.toPayload(object, this._liveStrokeVersion);
      // Past the points that are shared, new points change nothing: keep the previous version, which receivers skip.
      this._liveStrokePayload = previous?.truncated && UpmadeLiveStrokeHelper.isSameStroke(previous, payload) ? previous : payload;
    }
    if (this._liveStrokeSharedPayload === this._liveStrokePayload && this._liveStrokeStash.size === 0) {
      return;
    }
    const next: Record<string, unknown> = { ...state, [UPMADE_LIVE_STROKE_FIELD]: this._liveStrokePayload };
    this._liveStrokeStash.forEach((value, field) => (next[field] = value));
    this._liveStrokeStash.clear();
    this._liveStrokeSharedPayload = this._liveStrokePayload;
    this._liveStrokeLastShareTime = Date.now();
    awareness.setLocalState(next);
  }

  /**
   * Stops sharing the live stroke `objectId`: removes it from the local awareness state, with the stashed fields.
   * After `commit()` this follows its Yjs write, so collaborators get the finished stroke before the shared one goes.
   * Inside a Yjs transaction or its observers that write is sent once they are done, so the removal waits too.
   *
   * @param options.discarded - The stroke was given up rather than committed: it is replaced with a marker, so
   *                            collaborators drop it at once instead of waiting for the finished stroke
   */
  private endLiveStroke(objectId: string, options: { discarded?: boolean } = {}): void {
    if (this._liveStrokeId !== objectId) {
      return;
    }
    this._liveStrokeId = null;
    this._liveStrokePayload = null;
    if (this._liveStrokeShareTimeout !== null) {
      clearTimeout(this._liveStrokeShareTimeout);
      this._liveStrokeShareTimeout = null;
    }

    const removeFromAwareness = () => {
      const awareness = this._awareness;
      const state = awareness?.getLocalState();
      // A stroke started meanwhile shares the stash and replaces the field.
      if (this._liveStrokeId) {
        return;
      }
      if (!awareness || !state) {
        this._liveStrokeStash.clear();
        return;
      }
      if (!this._liveStrokeSharedPayload && this._liveStrokeStash.size === 0) {
        return;
      }
      const next: Record<string, unknown> = { ...state };
      this._liveStrokeStash.forEach((value, field) => (next[field] = value));
      this._liveStrokeStash.clear();
      if (this._liveStrokeSharedPayload) {
        next[UPMADE_LIVE_STROKE_FIELD] = options.discarded ? UpmadeLiveStrokeHelper.toDiscarded(objectId) : null;
        this._liveStrokeSharedPayload = null;
      }
      awareness.setLocalState(next);
    };

    if (this._ydoc && this.isInsideYjsCallback) {
      this._ydoc.once('afterAllTransactions', removeFromAwareness);
    } else {
      removeFromAwareness();
    }
  }

  /**
   * Shows the strokes collaborators are drawing, from the awareness states of the clients in `change`. Runs on every
   * awareness change, before the throttled callbacks, so a stroke and the cursor at its tip follow each message.
   */
  private applyRemoteLiveStrokes(change: { added: number[]; updated: number[]; removed: number[] }): void {
    const awareness = this._awareness;
    if (!awareness) {
      return;
    }
    let changed = false;
    for (const clientId of change.removed) {
      changed = this.dropRemotePendingOfClient(clientId) || changed;
    }
    const states = awareness.getStates();
    for (const clientIds of [change.added, change.updated]) {
      for (const clientId of clientIds) {
        if (clientId !== awareness.clientID) {
          // One stroke failing to build does not keep the others in the message from being shown.
          UpmadeEventHelper.callListener(() => {
            changed = this.applyRemoteLiveStroke(clientId, states.get(clientId)) || changed;
          }, 'Showing a collaborator\'s stroke');
        }
      }
    }
    if (changed) {
      this.remotePendingChanged();
    }
  }

  /**
   * Shows the stroke a collaborator shares in their awareness state, or lets go of the one they stopped sharing.
   * @returns Whether the shown strokes changed
   */
  private applyRemoteLiveStroke(clientId: number, state: Record<string, any> | undefined): boolean {
    const deferred = this._remotePendingDeferredClients;
    const wasWaiting = deferred.has(clientId);
    let isDeferred = false;
    try {
      const result = this.applyRemoteLiveStrokeState(clientId, state, wasWaiting);
      isDeferred = result.isDeferred;
      return result.changed;
    } finally {
      // A collaborator waiting for a build keeps their place in line, as the build reads their latest state. Any other
      // outcome (built, given up, ended, outdated, ignored) means nothing waits for them any more.
      if (!isDeferred) {
        deferred.delete(clientId);
      }
    }
  }

  private applyRemoteLiveStrokeState(clientId: number, state: Record<string, any> | undefined, wasWaiting: boolean): { changed: boolean; isDeferred: boolean } {
    const done = (changed: boolean) => ({ changed, isDeferred: false });
    const value = state?.[UPMADE_LIVE_STROKE_FIELD];
    const currentId = this._remotePendingIdByClient.get(clientId);

    // Most messages only move the cursor: skip a stroke already shown in this version without checking its points.
    if (currentId !== undefined && value && typeof value === 'object' && value.id === currentId && value.v === this._remotePending.get(currentId)?.version) {
      return done(false);
    }

    // A stroke the collaborator gave up goes at once.
    const discardedId = UpmadeLiveStrokeHelper.parseDiscarded(value);
    if (discardedId !== null) {
      let changed = false;
      if (currentId !== undefined) {
        this._remotePendingIdByClient.delete(clientId);
        changed = currentId !== discardedId && this.releaseRemotePending(currentId);
      }
      if (this._remotePending.get(discardedId)?.clientId === clientId) {
        this.forgetRemotePending(discardedId);
        changed = true;
      }
      return done(changed);
    }

    const payload = UpmadeLiveStrokeHelper.parse(value);
    let changed = false;
    if (currentId !== undefined && currentId !== payload?.id) {
      this._remotePendingIdByClient.delete(clientId);
      changed = this.releaseRemotePending(currentId);
    }
    if (!payload || !this._core) {
      return done(changed);
    }
    // The finished stroke is in the document already (or the ID is taken): what was shared is outdated.
    if (this._objectsMap?.has(payload.id) || this._idMap.has(payload.id)) {
      return done(changed);
    }
    // The first collaborator to share an ID owns it, whether their stroke is shown or still waits to be built.
    const shownOwner = this._remotePending.get(payload.id)?.clientId;
    const owner = shownOwner ?? this.deferredClaimantOf(payload.id);
    if (owner !== undefined && owner !== clientId) {
      return done(changed);
    }
    // A new stroke counts against the cap with those shown and those waiting to be shown, which keeps the line short too.
    if (shownOwner === undefined && this._remotePending.size + this.countWaitingNewStrokes(clientId) >= MAX_REMOTE_PENDING_STROKES) {
      return done(changed);
    }

    // Building is what costs time; everything above is cheap or proportional to the bytes received. While others
    // wait for the budget, a new state waits behind them, so one collaborator sending often can not take it all.
    const othersWaiting = this._remotePendingDeferredClients.size - (wasWaiting ? 1 : 0);
    const isQueued = !this._isApplyingDeferredRemoteLiveStrokes && othersWaiting > 0;
    if (isQueued || !this.hasRemotePendingBuildBudget()) {
      this.deferRemoteLiveStroke(clientId, payload.id);
      return { changed, isDeferred: true };
    }

    this.cancelRemotePendingGrace(payload.id);
    const userId = typeof state?.['user']?.id === 'string' ? state['user'].id : undefined;
    const started = remotePendingClock();
    const object = UpmadeLiveStrokeHelper.toPath(this._core, payload, { workspaceId: this._workspaceId, userId }) as unknown as T;
    const cost = Math.max(0, remotePendingClock() - started);
    this._remotePendingBuildBudget = Math.max(-REMOTE_PENDING_BUILD_MAX_DEBT_MS, this._remotePendingBuildBudget - cost);
    this._remotePending.set(payload.id, { object, clientId, version: payload.v, truncated: !!payload.truncated });
    this._remotePendingIdByClient.set(clientId, payload.id);
    return done(true);
  }

  /** Strokes not shown yet that other collaborators wait to have built. */
  private countWaitingNewStrokes(exceptClientId: number): number {
    let count = 0;
    for (const [clientId, strokeId] of this._remotePendingDeferredClients) {
      if (clientId !== exceptClientId && !this._remotePending.has(strokeId)) {
        count++;
      }
    }
    return count;
  }

  /** The collaborator waiting to have a stroke with this ID built, if any. */
  private deferredClaimantOf(strokeId: string): number | undefined {
    for (const [clientId, waitingId] of this._remotePendingDeferredClients) {
      if (waitingId === strokeId) {
        return clientId;
      }
    }
    return undefined;
  }

  /** Refills the build budget for the time passed, and tells whether any of it is left. */
  private hasRemotePendingBuildBudget(): boolean {
    const now = remotePendingClock();
    if (this._remotePendingBuildBudgetTime !== null && now > this._remotePendingBuildBudgetTime) {
      const refill = ((now - this._remotePendingBuildBudgetTime) * REMOTE_PENDING_BUILD_BUDGET_MS) / 1000;
      this._remotePendingBuildBudget = Math.min(REMOTE_PENDING_BUILD_BUDGET_MS, this._remotePendingBuildBudget + refill);
    }
    this._remotePendingBuildBudgetTime = now;
    return this._remotePendingBuildBudget > 0;
  }

  /**
   * Builds a collaborator's stroke later, from their state at that time, once the build budget allows it. A collaborator
   * already waiting keeps their place.
   */
  private deferRemoteLiveStroke(clientId: number, strokeId: string): void {
    this._remotePendingDeferredClients.set(clientId, strokeId);
    this.scheduleDeferredRemoteLiveStrokes();
  }

  private scheduleDeferredRemoteLiveStrokes(): void {
    if (this._remotePendingDeferredTimeout !== null) {
      return;
    }
    // Until the budget is positive again, and no sooner than the senders' own shortest interval.
    const wait = Math.max(LIVE_STROKE_MIN_INTERVAL_MS, Math.ceil((-this._remotePendingBuildBudget * 1000) / REMOTE_PENDING_BUILD_BUDGET_MS) + 1);
    this._remotePendingDeferredTimeout = setTimeout(() => {
      this._remotePendingDeferredTimeout = null;
      UpmadeEventHelper.callListener(() => this.applyDeferredRemoteLiveStrokes(), 'Building collaborators\' strokes');
    }, wait);
    if (typeof this._remotePendingDeferredTimeout.unref === 'function') {
      this._remotePendingDeferredTimeout.unref();
    }
  }

  /** Builds the deferred strokes, longest waiting first, as far as the budget goes; the others wait for the next turn. */
  private applyDeferredRemoteLiveStrokes(): void {
    const awareness = this._awareness;
    if (!awareness) {
      this._remotePendingDeferredClients.clear();
      return;
    }
    const states = awareness.getStates();
    let changed = false;
    this._isApplyingDeferredRemoteLiveStrokes = true;
    try {
      for (const clientId of Array.from(this._remotePendingDeferredClients.keys())) {
        if (!this._remotePendingDeferredClients.has(clientId)) {
          continue;
        }
        if (!this.hasRemotePendingBuildBudget()) {
          break;
        }
        // One stroke failing to build does not keep the others waiting.
        UpmadeEventHelper.callListener(() => {
          changed = this.applyRemoteLiveStroke(clientId, states.get(clientId)) || changed;
        }, 'Building a collaborator\'s stroke');
      }
    } finally {
      this._isApplyingDeferredRemoteLiveStrokes = false;
      if (this._remotePendingDeferredClients.size > 0) {
        this.scheduleDeferredRemoteLiveStrokes();
      }
      if (changed) {
        this.remotePendingChanged();
      }
    }
  }

  private clearDeferredRemoteLiveStrokes(): void {
    this._remotePendingDeferredClients.clear();
    if (this._remotePendingDeferredTimeout !== null) {
      clearTimeout(this._remotePendingDeferredTimeout);
      this._remotePendingDeferredTimeout = null;
    }
  }

  /**
   * Lets go of a stroke a collaborator stopped sharing. Its finished version normally arrived through Yjs just before
   * and replaced it already. If not, it is kept for a moment in case that is still on its way, then dropped. Only the
   * last few of each collaborator are kept that way.
   * @returns Whether the shown strokes changed: only if an earlier one of the collaborator was dropped for it
   */
  private releaseRemotePending(objectId: string): boolean {
    const entry = this._remotePending.get(objectId);
    if (!entry || this._remotePendingGraceTimeouts.has(objectId)) {
      return false;
    }
    let changed = false;
    // Oldest first: timeouts are kept in the order they were added.
    const waiting = Array.from(this._remotePendingGraceTimeouts.keys()).filter(otherId => this._remotePending.get(otherId)?.clientId === entry.clientId);
    for (let i = 0; i <= waiting.length - MAX_REMOTE_PENDING_GRACE_PER_CLIENT; i++) {
      this.forgetRemotePending(waiting[i]);
      changed = true;
    }
    const timeout = setTimeout(() => {
      this._remotePendingGraceTimeouts.delete(objectId);
      if (this._remotePending.delete(objectId)) {
        this.remotePendingChanged();
      }
    }, REMOTE_PENDING_GRACE_MS);
    if (typeof timeout.unref === 'function') {
      timeout.unref();
    }
    this._remotePendingGraceTimeouts.set(objectId, timeout);
    return changed;
  }

  private cancelRemotePendingGrace(objectId: string): void {
    const timeout = this._remotePendingGraceTimeouts.get(objectId);
    if (timeout !== undefined) {
      clearTimeout(timeout);
      this._remotePendingGraceTimeouts.delete(objectId);
    }
  }

  /** Forgets a collaborator's stroke, e.g. because the finished stroke arrived. */
  private forgetRemotePending(objectId: string): void {
    const entry = this._remotePending.get(objectId);
    if (!entry) {
      return;
    }
    this._remotePending.delete(objectId);
    this.cancelRemotePendingGrace(objectId);
    if (this._remotePendingIdByClient.get(entry.clientId) === objectId) {
      this._remotePendingIdByClient.delete(entry.clientId);
    }
  }

  /** Drops the strokes of a collaborator who left: what they did not finish will not come. */
  private dropRemotePendingOfClient(clientId: number): boolean {
    this._remotePendingIdByClient.delete(clientId);
    this._remotePendingDeferredClients.delete(clientId);
    let changed = false;
    for (const [objectId, entry] of this._remotePending) {
      if (entry.clientId === clientId) {
        this.forgetRemotePending(objectId);
        changed = true;
      }
    }
    return changed;
  }

  /** Rerenders and tells the subscribers of remote object changes (e.g. awareness cursors, which follow stroke tips). */
  private remotePendingChanged(): void {
    this.requestRerender();
    for (const callback of this._objectsChangeCallbacks) {
      UpmadeEventHelper.callListener(callback, 'Objects change callback');
    }
  }

  /**
   * Registers a callback to be invoked when the awareness state changes.
   * The callback receives the full awareness states map.
   */
  onAwarenessChange(callback: (states: Map<number, Record<string, any>>) => void): () => void {
    this._awarenessChangeCallbacks.push(callback);

    return () => {
      this._awarenessChangeCallbacks = this._awarenessChangeCallbacks.filter(existingCallback => existingCallback !== callback);
    };
  }

  /**
   * Registers a callback for object changes written with the user's (`'local'`/`'temporary'`)
   * origin, with the changed object IDs. Agent writes and remote changes are not included.
   * Used to stop agentic actions when the user or host code changes one of their objects.
   */
  onLocalObjectsChange(callback: (keys: Set<string>) => void): () => void {
    this._localObjectsChangeCallbacks.push(callback);
    return () => {
      this._localObjectsChangeCallbacks = this._localObjectsChangeCallbacks.filter(existing => existing !== callback);
    };
  }

  /**
   * Registers a callback to be invoked when remote object changes are received.
   * Used by the awareness cursors component to re-derive cursor positions
   * from the latest object data when a remote user is actively drawing.
   */
  onObjectsChange(callback: () => void): () => void {
    this._objectsChangeCallbacks.push(callback);

    return () => {
      this._objectsChangeCallbacks = this._objectsChangeCallbacks.filter(existingCallback => existingCallback !== callback);
    };
  }

  /**
   * Returns the Yjs UndoManager instance for managing undo/redo operations.
   * @returns The UndoManager instance, or `null` if not initialized
   */
  get undoManager(): Y.UndoManager | null {
    return this._undoManager;
  }

  /**
   * Returns the unique identifier of the workspace this object map belongs to.
   * @returns The workspace ID, or `null` if not initialized
   */
  get workspaceId(): string | null {
    return this._workspaceId;
  }

  /**
   * Returns the current state of the undo/redo system.
   * @returns An object containing undo/redo availability and stack sizes
   */
  get undoState(): UpmadeUndoState {
    return {
      canUndo: this._undoManager ? this._undoManager.canUndo() : false,
      canRedo: this._undoManager ? this._undoManager.canRedo() : false,
      undoStackSize: this._undoManager ? this._undoManager.undoStack.length : 0,
      redoStackSize: this._undoManager ? this._undoManager.redoStack.length : 0,
    };
  }

  /**
   * Returns the total number of objects stored in the map.
   * @returns The count of all objects in the quadtree
   */
  get totalCount(): number {
    return this.quadtree.size;
  }

  /**
   * Changes whenever an object is added or removed, or replaced by another instance (e.g. by a synced update), so data
   * derived from which objects there are can be kept until it changes. Updating an object in place does not change it.
   */
  get revision(): number {
    return this._idMap.revision;
  }

  /**
   * Retrieves an object from the map by its ID in O(1) time.
   * @param id - The ID of the object to find
   * @returns The object if found, or undefined
   */
  findById(id: string): T | undefined {
    return this._idMap.get(id);
  }

  /**
   * Creates a new UpmadeObjectMap instance with an empty quadtree.
   * The map must be initialized with `initialize()` before use.
   */
  constructor() {
    this.quadtree = new UpmadeQuadtree<T>(
      {
        x: -Infinity,
        y: -Infinity,
        z: 0,
        width: Infinity,
        height: Infinity,
      },
      8
    );
  }

  /**
   * Initializes the object map with Yjs document, sync providers, and undo manager.
   * This must be called before using any other methods on the object map.
   *
   * @param core - The UpmadeCore instance that owns this object map
   * @param workspaceId - A unique identifier for the workspace, used to namespace the Yjs document
   * @param config - Optional sync configuration; defaults to DEFAULT_SYNC_CONFIG if not provided
   * @param options - Optional behavior flags
   * @param options.headless - Run detached from the rendered canvas (no rerenders, events, or awareness)
   * @param options.workspaceName - Workspace name to write into document metadata; defaults to the active workspace's name
   * @returns A promise that resolves when all providers are connected and the map is ready
   */
  async initialize(
    core: UpmadeCore,
    workspaceId: string,
    config?: UpmadeSyncConfig,
    options?: { headless?: boolean; workspaceName?: string },
  ): Promise<void> {
    this._core = core;
    this._workspaceId = workspaceId;
    this._headless = options?.headless ?? false;
    this._reviver = new UpmadeReviver(core);

    // Create a dedicated Y.Doc for this workspace
    this._ydoc = new Y.Doc();
    this._objectsMap = this._ydoc.getMap('objects');
    this._metadataMap = this._ydoc.getMap('metadata');
    this._widgetData = new UpmadeWidgetDataStore(this._ydoc);
    this._widgetHistory = new UpmadeWidgetHistory(this._ydoc, this._objectsMap, this._widgetData);

    const docName = core.editorId ? `upmade-workspace-${core.editorId}-${workspaceId}` : `upmade-workspace-${workspaceId}`;
    const finalConfig = config ?? DEFAULT_SYNC_CONFIG;

    // Instantiate providers from configuration
    const showSyncProviderInfo = !!core.store?.state?.debugInfo?.showSyncProviderInfo;
    const quiet = !showSyncProviderInfo;
    for (const providerConfig of finalConfig.providers) {
      let provider: ISyncProvider;

      // Check if it's a class constructor or a factory
      if (typeof providerConfig === 'function') {
        // It's a class constructor
        provider = new providerConfig(docName, this._ydoc, { quiet });
      } else {
        // It's a factory with a create method
        provider = providerConfig.create(docName, this._ydoc, { quiet });
      }

      this._providers.push(provider);
    }

    if (showSyncProviderInfo) {
      const providerList = this._providers.map(p => `${p.constructor.name} (${p.type})`).join(', ');
      console.info(`[Upmade] Workspace sync providers initialized for ${docName}: ${providerList || 'none'}`);
    }

    // captureTimeout is effectively infinite — undo-step boundaries are
    // marked explicitly via markUndoBoundary() in insert/remove/reset and
    // at stroke/gesture boundaries in the tools. This prevents a single
    // brush stroke from being split when the user pauses after pointerdown.
    this._undoManager = new Y.UndoManager([this._objectsMap, this._widgetData.map], {
      captureTimeout: Number.MAX_SAFE_INTEGER,
      trackedOrigins: new Set(['local', 'temporary']),
      ignoreRemoteMapChanges: true,
    });

    // Store handler references for cleanup
    this._stackItemAddedHandler = event => {
      if (event.type === 'undo') {
        // Track if this was a temporary item
        if (event.origin === 'temporary') {
          this._temporaryItemsCount++;
        }
      }
    };

    this._stackItemPoppedHandler = event => {
      if (event.type === 'undo') {
        // Reduce temporary count when items are undone
        if (event.origin === 'temporary' && this._temporaryItemsCount > 0) {
          this._temporaryItemsCount--;
        }
      }
    };

    this._undoManager.on('stack-item-added', this._stackItemAddedHandler);
    this._undoManager.on('stack-item-popped', this._stackItemPoppedHandler);
    this._widgetHistory.track(this._undoManager);

    // Observe changes to objects and sync with application state
    this._objectsObserver = event => {
      this.handleObjectsChange(event);
    };
    this._objectsMap.observe(this._objectsObserver);
    // Around the observers of the document: the objects that change with their data already find it there.
    this._ydoc.on('beforeObserverCalls', transaction => this.refreshWidgetData(transaction));
    this._ydoc.on('afterTransaction', transaction => this.reportWidgetData(transaction));

    // Separate local providers (IndexedDB, BroadcastChannel) from network providers (Hocuspocus, WebSocket)
    // Local providers are awaited so data is available immediately; network providers sync in the background
    // via Yjs observers that are already registered above.
    const localProviders = this._providers.filter(p => p.type === 'local');
    const networkProviders = this._providers.filter(p => p.type === 'network');

    // Await local providers for immediate data availability
    const localResults = await Promise.allSettled(localProviders.map(p => p.connect()));
    if (showSyncProviderInfo) {
      const connectedLocalCount = localResults.filter(result => result.status === 'fulfilled').length;
      console.info(`[Upmade] Workspace local providers connected: ${connectedLocalCount}/${localProviders.length}`);
    }
    localResults.forEach((result, i) => {
      if (showSyncProviderInfo && result.status === 'rejected') {
        console.error(`[Upmade] Sync provider "${localProviders[i]?.constructor.name}" failed to connect:`, result.reason);
      }
    });

    // Connect network providers in the background (remote data arrives via Yjs observers)
    if (showSyncProviderInfo && networkProviders.length > 0) {
      console.info(`[Upmade] Workspace network providers connecting in background: ${networkProviders.length}`);
    }
    const networkConnectPromises = networkProviders.map(provider =>
      provider.connect().then(
        () => true,
        err => {
          if (showSyncProviderInfo) {
            console.error(`[Upmade] Network sync provider "${provider.constructor.name}" failed to connect:`, err);
          }
          return false;
        },
      ),
    );
    // Network sync awaited by loading overlay to show remote workspace hydration
    this._networkSyncPromise = networkConnectPromises.length > 0 ? Promise.allSettled(networkConnectPromises).then(() => undefined) : null;
    this._fullSyncPromise = this.waitForFullSync(networkProviders, networkConnectPromises);
    this._isReady = true;

    // Find the first provider that exposes awareness: network providers first, then local ones that opt in
    // (BroadcastSyncProvider.with({ awareness: true })). Awareness exists right after construction.
    for (const provider of [...networkProviders, ...localProviders]) {
      if (provider.awareness) {
        this._awareness = provider.awareness;
        break;
      }
    }

    // Subscribe to awareness changes
    if (this._awareness && !this._headless) {
      this._awarenessChangeHandler = (change: { added: number[]; updated: number[]; removed: number[] }) => {
        // Clean up selection groups belonging to disconnected users
        if (change.removed.length > 0) {
          this.removeOrphanedSelectionGroups();
        }

        UpmadeEventHelper.callListener(() => this.applyRemoteLiveStrokes(change), 'Applying collaborators\' strokes');

        const now = Date.now();
        const timeSinceLastEmit = now - this._lastAwarenessEmitTime;

        // Clear any pending timeout since we have a new event
        if (this._awarenessEmitTimeout !== null) {
          clearTimeout(this._awarenessEmitTimeout);
          this._awarenessEmitTimeout = null;
        }

        if (timeSinceLastEmit >= this.AWARENESS_THROTTLE_INTERVAL) {
          // Enough time has passed, emit immediately
          this._lastAwarenessEmitTime = now;
          const states = this._awareness!.getStates();
          for (const callback of this._awarenessChangeCallbacks) {
            callback(states);
          }
        } else {
          // Schedule emission for the remaining time
          const delayMs = this.AWARENESS_THROTTLE_INTERVAL - timeSinceLastEmit;
          this._awarenessEmitTimeout = setTimeout(() => {
            this._lastAwarenessEmitTime = Date.now();
            this._awarenessEmitTimeout = null;
            const states = this._awareness!.getStates();
            for (const callback of this._awarenessChangeCallbacks) {
              callback(states);
            }
          }, delayMs);
          if (typeof this._awarenessEmitTimeout.unref === 'function') {
            this._awarenessEmitTimeout.unref();
          }
        }
      };
      this._awareness.on('change', this._awarenessChangeHandler);
    }

    // Initialize document metadata (only if not already set by a previous client)
    const workspaceName = options?.workspaceName ?? core.store?.state?.activeWorkspace?.name ?? '';
    this.initializeMetadata('workspace', workspaceId, workspaceName);

    // Run any pending schema migrations before loading data
    const quietMigrations = !core.store?.state?.debugInfo?.showMigrationInfo;
    runMigrations(this._ydoc, this._metadataMap, { objects: this._objectsMap, widgetData: this._widgetData.map }, WORKSPACE_MIGRATIONS, CURRENT_WORKSPACE_SCHEMA_VERSION, { quiet: quietMigrations });

    // Load objects from Yjs
    this.loadFromYjs();

    // Collaborators who were drawing before this map subscribed: their states never fire 'change'.
    if (this._awareness && !this._headless) {
      const awareness = this._awareness;
      UpmadeEventHelper.callListener(
        () => this.applyRemoteLiveStrokes({ added: Array.from(awareness.getStates().keys()), updated: [], removed: [] }),
        'Applying collaborators\' strokes',
      );
    }
  }

  /**
   * Handles changes to the Yjs objects map, synchronizing remote changes with local state.
   * For local changes, only triggers a re-render. For remote changes, deserializes objects
   * and updates the quadtree, handling SelectionGroups specially to maintain correct dimensions.
   *
   * @param event - The Yjs map event containing information about changed keys and their actions
   */
  private handleObjectsChange(event: Y.YMapEvent<any>): void {
    const origin = event.transaction.origin;

    // Agent changes are local too: the instances are already up to date. Record the changed
    // keys for the running action and keep selection frames that contain them in sync.
    if (origin instanceof UpmadeAgentOrigin) {
      origin.recordKeyChanges(event.changes.keys as Map<string, { action: 'add' | 'update' | 'delete' }>);
      this.refreshSelectionGroupsContaining(new Set(event.keysChanged), new Set());
      this.requestRerender();
      return;
    }

    // Skip Map updates for local changes (already done), but still trigger re-render
    // 'temporary' is also a local change that shouldn't be re-deserialized
    if (origin === 'local' || origin === 'temporary') {
      if (this._agents.size > 0 || this._localObjectsChangeCallbacks.length > 0) {
        const keys = new Set<string>(event.keysChanged);
        // A local write saved the whole instance, including any pending agent changes:
        // agents must not write these objects again when they commit.
        this._agents.forEach(agent => agent.origin.forgetLocalOnly(keys));
        this._localObjectsChangeCallbacks.forEach(callback => UpmadeEventHelper.callListener(() => callback(keys), 'Local objects change callback'));
      }
      this.requestRerender();
      return;
    }

    // Skip migration transactions — data will be loaded fresh via loadFromYjs()
    if (event.transaction.origin === 'migration') {
      return;
    }

    const changedKeys: string[] = [];
    const deletedKeys: string[] = [];
    event.keysChanged.forEach(key => (event.changes.keys.get(key)?.action === 'delete' ? deletedKeys : changedKeys).push(key));
    this.applyStoredChanges(changedKeys, deletedKeys, origin);
  }

  /**
   * Brings the local objects in line with the document, after changes that weren't made through this map: by
   * collaborators, undo, redo and rollbacks.
   *
   * @param changedKeys - IDs of objects that were added or changed
   * @param deletedKeys - IDs of objects that were deleted
   * @param origin - The origin of the transaction
   */
  private applyStoredChanges(changedKeys: string[], deletedKeys: string[], origin: unknown): void {
    // A collaborator's finished stroke replaces what they shared while drawing it, and is reported as added.
    if (this._remotePending.size > 0) {
      [...changedKeys, ...deletedKeys].forEach(key => this.forgetRemotePending(key));
    }
    const previousSelection = this._core?.store.selectionGroup;
    const objectsToUpdate: any[] = [];
    const selectionGroupsToUpdate: UpmadeSelectionGroup[] = [];
    const objectsToDelete = [...deletedKeys];

    // The reverse anchor index (targetObjectId -> anchored lines) is derived runtime
    // state that is NOT synced via Yjs. When line anchor connections arrive through a
    // remote change it must be rebuilt, otherwise getLinesAnchoredTo/updateAnchorsForObject
    // return stale/empty results on this client (e.g. anchored lines fail to follow a
    // locally-moved target, leaving selection UI and anchors visually offset).
    let anchorIndexNeedsRebuild = deletedKeys.some(key => this._idMap.get(key) instanceof UpmadeLine);

    changedKeys.forEach(key => {
      const object = this.reviveStored(key, this._objectsMap?.get(key));
      if (object) {
        // Separate SelectionGroups to process them after regular objects
        if (object instanceof UpmadeSelectionGroup) {
          selectionGroupsToUpdate.push(object);
        } else {
          objectsToUpdate.push(object);
          if (object instanceof UpmadeLine) {
            anchorIndexNeedsRebuild = true;
          }
        }
      } else if (this._idMap.get(key) instanceof UpmadeWidgetObject) {
        // Its data is gone: someone deleted it while someone else moved it.
        objectsToDelete.push(key);
      }
    });

    // Delete objects from local map
    objectsToDelete.forEach(objectId => {
      const existingObject = this._idMap.get(objectId);
      if (existingObject instanceof UpmadeSelectionGroup) {
        // Remote deletion of a selection group must also clear the transient
        // selection flags it had applied to its children locally.
        existingObject.deselectAllChildren?.();
      }

      // Deletes from collaborators, undo/redo and agent rollbacks never pass through
      // core.removeObject(), and the viewport sweep can no longer find the object once it
      // is gone: release iframes and renderers here, or their listeners leak.
      if (ObjectHelper.isUpmadeEmbeddedObject(existingObject)) {
        existingObject.unmount();
      }

      this.quadtree.remove(o => o.id === objectId);
      this._idMap.delete(objectId);
    });

    // Track which objects are added vs updated for granular events
    const addedObjects: UpmadeBaseObject<any>[] = [];
    const updatedObjects: UpmadeBaseObject<any>[] = [];

    // First, update or insert regular objects
    objectsToUpdate.forEach(object => {
      const existed = this._idMap.has(object.id);
      if (existed) {
        const previous = this._idMap.get(object.id);
        if (previous && typeof object.adoptTransientStateFrom === 'function') {
          object.adoptTransientStateFrom(previous);
        }
        this.quadtree.reindex(object);
        this._idMap.set(object.id, object);
        updatedObjects.push(object);
      } else {
        this.quadtree.insert(object);
        this._idMap.set(object.id, object);
        addedObjects.push(object);
      }
    });

    // Then, update or insert SelectionGroups
    const updatedSelectionGroupIds = new Set<string>();
    selectionGroupsToUpdate.forEach(object => {
      const existed = this._idMap.has(object.id);
      if (existed) {
        const previous = this._idMap.get(object.id);
        if (previous && typeof (object as any).adoptTransientStateFrom === 'function') {
          (object as any).adoptTransientStateFrom(previous);
        }
        this.quadtree.reindex(object as unknown as T);
        this._idMap.set(object.id, object as unknown as T);
      } else {
        this.quadtree.insert(object as unknown as T);
        this._idMap.set(object.id, object as unknown as T);
      }
      updatedSelectionGroupIds.add(object.id);

      // After undo/redo, the SelectionGroup's dimensions may be stale because:
      // 1. The serialized state contains the old bounding box
      // 2. The child objects have been reverted to their previous positions
      // We need to invalidate the cache and recalculate dimensions
      // skipPersist=true prevents creating new undo entries
      object.invalidateObjectsCache();
      object.refreshObjectDimensions(undefined, true);
      object.captureUnchangedSnapshots();
      // Update quadtree again with corrected dimensions
      this.quadtree.reindex(object as unknown as T);
    });

    // If regular objects were changed but their SelectionGroup wasn't explicitly updated,
    // we still need to refresh that SelectionGroup's dimensions
    if (objectsToUpdate.length > 0 || objectsToDelete.length > 0) {
      const changedObjectIds = new Set<string>([
        ...objectsToUpdate.map(o => o.id),
        ...objectsToDelete
      ]);
      this.refreshSelectionGroupsContaining(changedObjectIds, updatedSelectionGroupIds);
    }

    if (this._headless) {
      return;
    }

    // Changes made by an agent's undo/redo carry that agent as source; its rollbacks are silent.
    const agent = this.findAgentByUndoManager(origin);
    const suppressEvents = !!agent?.suppressEvents;
    const source: UpmadeObjectChangeSource | undefined = agent?.historyAction
      ? { type: 'agent', agentId: agent.origin.agentId, actionType: agent.historyAction }
      : undefined;

    // Rebuild the anchor index if any line anchor connections may have changed, so that
    // subsequent local operations (moving a target, refreshing selection UI) resolve the
    // correct anchored lines on this client.
    if (anchorIndexNeedsRebuild) {
      this._core?.anchorManager.rebuildIndex();
    }

    // Invalidate the store's selection cache so it fetches the updated SelectionGroup
    this._core?.store.invalidateSelectionCache();
    if (this._core?.store.selectionGroup !== previousSelection) {
      this.updateInteractivity();
    }

    this._core?.rerender();

    // Emit granular lifecycle events
    if (!suppressEvents) {
      if (addedObjects.length > 0) {
        if (source) {
          this._core?.engine.emitObjectsAdded(addedObjects, source);
        } else {
          this._core?.engine.emitObjectsAdded(addedObjects);
        }
      }
      if (objectsToDelete.length > 0) {
        // For deleted objects we only have IDs, not the full objects
        // Create minimal object references with the IDs
        const removedObjects = objectsToDelete.map(id => ({ id } as UpmadeBaseObject<any>));
        if (source) {
          this._core?.engine.emitObjectsRemoved(removedObjects, source);
        } else {
          this._core?.engine.emitObjectsRemoved(removedObjects);
        }
      }
      if (updatedObjects.length > 0) {
        const updated = updatedObjects.map(obj => ({ object: obj, changedProperties: [] as string[] }));
        if (source) {
          this._core?.engine.emitObjectsUpdated(updated, source);
        } else {
          this._core?.engine.emitObjectsUpdated(updated);
        }
      }
    }

    // Notify subscribers of remote object changes (e.g., awareness cursors)
    for (const callback of this._objectsChangeCallbacks) {
      callback();
    }
  }

  /**
   * Embedded content takes pointer input only while it is selected. Undo and redo change the selection without
   * `addSelectionGroup()` and `removeSelectionGroup()`, which normally see to that.
   */
  private updateInteractivity(): void {
    const selectedIds = new Set(this._core!.store.selectionGroup?.objectIds);
    this._idMap.forEach(object => {
      const isSelected = selectedIds.has(object.id);
      if (object.isInteractive !== isSelected && ObjectHelper.isUpmadeEmbeddedObject(object)) {
        object.setIsInteractive(isSelected);
      }
    });
  }

  /**
   * Refreshes the frame of every stored selection group that contains one of `changedIds`.
   * Snapshots are not recaptured while the user is transforming, so a running drag, resize
   * or rotation keeps its stable starting point.
   */
  private refreshSelectionGroupsContaining(changedIds: Set<string>, skipGroupIds: Set<string>): void {
    if (changedIds.size === 0) {
      return;
    }
    const state = this._core?.store?.state;
    const isTransforming = !!state && (state.isDragging || state.isResizing || state.isRotating);
    const selectionGroups = this.quadtree.filter(
      o => o instanceof UpmadeSelectionGroup && !skipGroupIds.has(o.id),
    ) as unknown as UpmadeSelectionGroup[];

    for (const selectionGroup of selectionGroups) {
      if (!selectionGroup.objectIds.some(id => changedIds.has(id))) {
        continue;
      }
      selectionGroup.invalidateObjectsCache();
      selectionGroup.refreshObjectDimensions(undefined, true);
      if (!isTransforming) {
        selectionGroup.captureUnchangedSnapshots();
      }
      // Update quadtree with corrected dimensions
      this.quadtree.reindex(selectionGroup as unknown as T);
    }
  }

  /**
   * Initializes document metadata if not already set.
   * Uses 'metadata' transaction origin which is NOT tracked by the UndoManager.
   */
  private initializeMetadata(type: UpmadeDocumentType, workspaceId: string, workspaceName: string): void {
    if (!this._metadataMap || !this._ydoc) {
      return;
    }

    this._ydoc.transact(() => {
      if (!this._metadataMap?.get('type')) {
        this._metadataMap?.set('type', type);
      }
      if (this._metadataMap?.get('isPublic') === undefined) {
        this._metadataMap?.set('isPublic', false);
      }
      if (this._metadataMap?.get('schemaVersion') === undefined) {
        this._metadataMap?.set('schemaVersion', CURRENT_WORKSPACE_SCHEMA_VERSION);
      }
      this._metadataMap?.set('workspaceId', workspaceId);
      this._metadataMap?.set('workspaceName', workspaceName);
    }, 'metadata');
  }

  /**
   * Returns whether the document is publicly accessible.
   */
  getIsPublic(): boolean {
    return this._metadataMap?.get('isPublic') ?? false;
  }

  /**
   * Sets whether the document is publicly accessible.
   * This change is synced to all connected clients and the server,
   * but is NOT tracked by the UndoManager.
   */
  setIsPublic(isPublic: boolean): void {
    if (!this._metadataMap || !this._ydoc) {
      return;
    }

    this._ydoc?.transact(() => {
      this._metadataMap?.set('isPublic', isPublic);
    }, 'metadata');
  }

  /**
   * Returns the document type stored in metadata.
   */
  getDocumentType(): UpmadeDocumentType {
    return this._metadataMap?.get('type') ?? 'workspace';
  }

  /**
   * Returns the workspace name stored in metadata.
   */
  getWorkspaceName(): string {
    return this._metadataMap?.get('workspaceName') ?? '';
  }

  /**
   * Sets the workspace name in metadata.
   * This change is synced to all connected clients and the server,
   * but is NOT tracked by the UndoManager.
   */
  setWorkspaceName(name: string): void {
    if (!this._metadataMap || !this._ydoc) {
      return;
    }

    this._ydoc?.transact(() => {
      this._metadataMap?.set('workspaceName', name);
    }, 'metadata');
  }

  /**
   * Returns the workspace ID stored in metadata.
   */
  getMetadataWorkspaceId(): string {
    return this._metadataMap?.get('workspaceId') ?? '';
  }

  /**
     * Executes a callback within a Yjs transaction, grouping multiple operations
     * into a single undo step. All changes made within the callback will be
     * tracked as a single 'local' origin transaction.
     *
     * @param callback - The function containing operations to execute within the transaction
     */
  transaction(callback: () => void): void {
    if (this._ydoc) {
      this._inTransaction = true;
      this._transactionDepth++;
      try {
        this._ydoc.transact(callback, this.writeOrigin);
      } finally {
        this._inTransaction = false;
        if (--this._transactionDepth === 0) {
          this.flushRoutedWrites();
        }
      }
    }
  }

  /**
   * Closes the current undo stack item so the next tracked change starts
   * a new one. Call at gesture/stroke boundaries (e.g. drag/resize/rotate
   * end, brush/line/shape stroke end).
   *
   * No-op while a transaction() is open.
   */
  stopUndoCapturing(): void {
    this.markUndoBoundary();
  }

  /**
   * Internal: closes the current undo stack item. No-op while inside a
   * transaction() so wrapped multi-op work stays a single undo step.
   */
  private markUndoBoundary(): void {
    // Agent writes never close the user's undo step; agent boundaries are set by the action runner.
    if (this._inTransaction || this.activeAgentOrigin) {
      return;
    }
    this._undoManager?.stopCapturing();
  }

  /**
   * Executes a callback where all update() calls only modify local state
   * (quadtree + idMap) without writing to Yjs. This avoids expensive full
   * serializations during continuous operations like dragging many objects.
   *
   * Objects updated inside this callback must be persisted later
   * (e.g., via a normal update() call at drag end).
   *
   * @param callback - The function containing operations to execute locally
   */
  withLocalUpdatesOnly<R>(callback: () => R): R {
    this._localOnlyDepth++;
    try {
      return callback();
    } finally {
      this._localOnlyDepth--;
    }
  }

  /**
   * Revives an object stored in the Yjs objects map. One this version can't read becomes an `UpmadeUnknownObject`, so
   * it never keeps the others from loading. A value that is no object at all can't be shown and is left alone, and so
   * is a widget without its data: it was deleted, or its data hasn't arrived yet.
   *
   * @param key - The key the object is stored under
   * @param stored - The stored value
   * @returns The object, or `null` if there is none
   */
  private reviveStored(key: string, stored: unknown): T | null {
    if (!ObjectHelper.isPlainObject(stored)) {
      return null;
    }
    const widget = isStoredWidget(stored) ? this._widgetData?.get(key) : undefined;
    if (isStoredWidget(stored) && !widget) {
      return null;
    }

    let object: T | undefined;
    try {
      object = this._reviver?.revive<T>(stored);
    } catch (error) {
      console.error(`[Upmade] Object "${key}" could not be read and is shown as a placeholder:`, error);
    }
    if (typeof object?.serialize !== 'function') {
      object = UpmadeUnknownObject.create(this._core!).deserialize<T>(stored);
    }
    if (object instanceof UpmadeUnknownObject) {
      object.id = key;
    }
    if (object instanceof UpmadeWidgetObject && widget) {
      object.id = key;
      object.adoptData(widget.data, widget.version);
    }
    return object;
  }

  /**
   * Loads all objects from the Yjs objects map into the local quadtree.
   * Clears the existing quadtree and repopulates it by deserializing each
   * object stored in the Yjs map. Objects that are on the canvas already, because
   * they were added or synced while the workspace was opening, stay mounted.
   */
  loadFromYjs(): void {
    if (!this._objectsMap || !this._reviver) {
      return;
    }

    // Pending objects are not in Yjs yet: keep them, e.g. a stroke the user is drawing while a provider syncs.
    const pendingObjects = Array.from(this._pendingIds, id => this._idMap.get(id)).filter((object): object is T => !!object);
    const previousObjects = new Map(this._idMap);

    this.quadtree.reset();
    this._idMap.clear();
    this._pendingIds.clear();

    const localUserId = this._core?.user?.id;
    const staleSelectionGroupIds: string[] = [];

    this._objectsMap.forEach((serialized, key) => {
      const object = this.reviveStored(key, serialized);

      // Remove remote selection groups on startup — they are transient UI state
      // that should not survive an app restart. The owning user's session is gone.
      if (object instanceof UpmadeSelectionGroup && object.userId != null && object.userId !== localUserId) {
        staleSelectionGroupIds.push(key);
        return;
      }

      if(!object) {
        return;
      }

      const previous = previousObjects.get(object.id);
      if (previous) {
        object.adoptTransientStateFrom?.(previous);
      }
      this.quadtree.insert(object);
      this._idMap.set(object.id, object);
    });

    for (const object of pendingObjects) {
      if (!this._idMap.has(object.id)) {
        this.quadtree.insert(object);
        this._idMap.set(object.id, object);
        this._pendingIds.add(object.id);
      }
    }
    if (this._liveStrokeId && !this._pendingIds.has(this._liveStrokeId)) {
      this.endLiveStroke(this._liveStrokeId);
    }
    // Collaborators' strokes that are in the document now have been finished.
    for (const objectId of Array.from(this._remotePending.keys())) {
      if (this._objectsMap.has(objectId)) {
        this.forgetRemotePending(objectId);
      }
    }

    // Clean up stale remote selection groups from Yjs
    if (staleSelectionGroupIds.length > 0) {
      this._ydoc!.transact(() => {
        for (const id of staleSelectionGroupIds) {
          this._objectsMap!.delete(id);
        }
      }, 'local');
    }
  }

  /**
   * Resets the object map by clearing both the local quadtree and the Yjs objects map.
   * This removes all objects from the workspace. The operation is tracked as a 'local'
   * transaction for undo/redo purposes.
   */
  reset(): void {
    this.quadtree.reset();
    this._idMap.clear();
    this._pendingIds.clear();
    if (this._liveStrokeId) {
      this.endLiveStroke(this._liveStrokeId, { discarded: true });
    }
    this.markUndoBoundary();
    this._ydoc?.transact(() => {
      this._objectsMap?.clear();
      this._widgetData?.clear();
    }, this.writeOrigin);
  }

  /**
   * Inserts a new object into both the local quadtree and the Yjs objects map.
   * The object must have a valid ID. Non-persistable objects (like SelectionBox)
   * are only added to the quadtree, not to Yjs.
   *
   * With `pending`, the object is only added locally, as one the local user is still making (e.g. a brush
   * stroke while it is drawn): `update()` changes it locally too, and it reaches Yjs, collaborators and the
   * undo history only when `commit()` writes it. This keeps the many intermediate states of a gesture out
   * of the document and its persisted updates. `discard()` and `remove()` drop it without a Yjs write.
   *
   * @param object - The object to insert; must have a valid `id` property
   * @param options - Optional settings for the insertion
   * @param options.pending - If `true`, keeps the object local until `commit()` is called
   * @returns `true` if the object was successfully inserted, `false` if the object has no ID, or is a widget without data
   */
  insert(object: T, options: { pending?: boolean } = {}): boolean {
    if (!object.id) {
      return false;
    }
    if (object instanceof UpmadeWidgetObject && !object.hasData) {
      console.error(`[Upmade] Widget "${object.id}" has no data and can't be added.`);
      return false;
    }
    if (this._idMap.has(object.id)) {
      // E.g. when an export is loaded while its objects are still on the board.
      this.quadtree.remove(({ id }) => id === object.id);
    }
    this.quadtree.insert(object);
    this._idMap.set(object.id, object);

    if (options.pending) {
      this._pendingIds.add(object.id);
      this.startLiveStroke(object);
      this.requestRerender();
      return true;
    }

    if (this._objectsMap && this.isPersistable(object)) {
      this.markUndoBoundary();
      this._ydoc?.transact(() => this.addToDocument(object), this.writeOrigin);
    }

    return true;
  }

  /**
   * Writes an object inserted with `insert(object, { pending: true })` to Yjs in its current state. Like a
   * regular `insert()`, the write starts a new undo step; close it with `stopUndoCapturing()` once the gesture
   * is done.
   *
   * @param objectId - The ID of the pending object
   * @returns `true` if the object was pending and has been written, `false` if it is not pending (never was,
   *          already committed, or discarded or removed in the meantime)
   */
  commit(objectId: string): boolean {
    if (!this._pendingIds.delete(objectId)) {
      return false;
    }
    const object = this._idMap.get(objectId);
    if (!object) {
      this.endLiveStroke(objectId);
      return false;
    }

    if (this._objectsMap && this.isPersistable(object)) {
      this.markUndoBoundary();
      this._ydoc?.transact(() => this.addToDocument(object), this.writeOrigin);
    }
    // After the write, so collaborators get the finished object before the shared one goes.
    this.endLiveStroke(objectId);

    return true;
  }

  /**
   * Whether an object was inserted with `insert(object, { pending: true })` and has not been committed yet.
   *
   * @param objectId - The ID of the object
   */
  isPending(objectId: string): boolean {
    return this._pendingIds.has(objectId);
  }

  /**
   * Updates an existing object in both the local quadtree and the Yjs objects map.
   * The object must already exist in the map. Supports temporary updates that can
   * be consolidated later (e.g., for incremental text input).
   *
   * @param object - The object with updated properties; must have a valid `id` that exists in the map
   * @param options - Optional settings for the update operation
   * @param options.temporary - If `true`, marks this as a temporary change that can be consolidated
   *                            with other temporary changes into a single undo step
   * @returns `true` if the object was successfully updated, `false` if the object doesn't exist or has no ID
   *
   * A pending object (see `insert()`) is only updated locally; `commit()` writes its latest state.
   */
  update(object: T, options: { temporary?: boolean; skipReindex?: boolean } = {}): boolean {
    if (!object.id) {
      return false;
    }
    const existed = this._idMap.has(object.id);
    if (!existed) {
      return false;
    }
    const localOnly = this._localOnlyDepth > 0;
    const pending = this._pendingIds.has(object.id);
    if (localOnly || pending || options.skipReindex) {
      this.quadtree.update(object);
    } else {
      this.quadtree.reindex(object);
    }
    this._idMap.set(object.id, object);
    this.adoptWidgetData(object.id);

    if (pending) {
      // Written by commit(). Without a Yjs write there is no observer to rerender.
      this.liveStrokeChanged(object.id);
      this.requestRerender();
      return true;
    }

    if (localOnly) {
      // Remember agent changes that still have to be written when the action commits.
      this.activeAgentOrigin?.markLocalOnly(object.id);
    }

    if (!localOnly && this._objectsMap && this.isPersistable(object)) {
      const serialized = this.serializeForDocument(object);

      const routed = this.routedOrigin(object.id);
      if (routed && this._transactionDepth > 0) {
        // Written after the transaction, under its own origin.
        this._deferredRoutedWrites.set(object.id, routed);
        return true;
      }
      // Inside an agent scope even 'temporary' writes (e.g. text input) go to the agent's history.
      const origin = this.activeAgentOrigin ?? routed ?? (options.temporary ? 'temporary' : 'local');

      this._ydoc?.transact(() => {
        this._objectsMap?.set(object.id, serialized);
      }, origin);
    }

    return true;
  }

  /**
   * Removes objects matching the given predicate from both the quadtree and Yjs map.
   * Each removal is tracked as a separate 'local' transaction for undo/redo.
   *
   * @param predicate - A function that returns `true` for objects that should be removed
   */
  remove(predicate: (object: T) => boolean): void {
    const objectsToRemove = this.quadtree.filter(predicate);
    if (objectsToRemove.length === 0) {
      return;
    }
    this.markUndoBoundary();
    for (const object of objectsToRemove) {
      const persistable = this.isPersistable(object);
      this.quadtree.remove(o => o.id === object.id);
      this._idMap.delete(object.id);
      this._pendingIds.delete(object.id);
      this.endLiveStroke(object.id, { discarded: true });

      if (this._objectsMap && persistable) {
        const routed = this.routedOrigin(object.id);
        if (routed && this._transactionDepth > 0) {
          this._deferredRoutedWrites.set(object.id, routed);
          continue;
        }
        this._ydoc?.transact(() => this.deleteFromDocument(object.id), routed ?? this.writeOrigin);
      }
    }
  }

  /**
   * Removes an object the local user started but did not finish, as if it had never been made,
   * e.g. a brush stroke whose first finger turned out to be the start of a pinch-zoom.
   *
   * Unlike `remove()`, which records the removal as an undo step of its own (so undo would bring
   * the half-made object back), the deletion joins the still open undo step that recorded the
   * object's insertion. Yjs never restores what was created and deleted in the same step. If that
   * step holds nothing else, it is dropped, so the next undo reverts the user's previous action.
   * A pending object (see `insert()`) was never written, so it is only removed locally.
   *
   * @param objectId - The ID of the object to discard
   */
  discard(objectId: string): void {
    if (!this._idMap.has(objectId)) {
      return;
    }
    this.quadtree.remove(o => o.id === objectId);
    this._idMap.delete(objectId);
    this._pendingIds.delete(objectId);
    if (this._localActiveDrawingObjectId === objectId) {
      // Before the stroke ends, so both changes go out in one awareness message.
      this.setActiveDrawingObject(null);
    }
    this.endLiveStroke(objectId, { discarded: true });

    if (this._objectsMap?.has(objectId)) {
      const undoManager = this._undoManager;
      const stackLength = undoManager?.undoStack.length ?? 0;
      const origin = this.writeOrigin;

      // No undo boundary before the deletion, so it merges into the step of the insertion.
      this._ydoc?.transact(() => this.deleteFromDocument(objectId), origin);

      const top = undoManager?.undoStack[stackLength - 1];
      if (
        undoManager &&
        top &&
        origin === 'local' &&
        this._transactionDepth === 0 &&
        this._temporaryItemsCount === 0 &&
        undoManager.undoStack.length === stackLength &&
        Y.equalDeleteSets(top.insertions, top.deletions)
      ) {
        // The step deleted exactly what it created: undoing it would change nothing.
        undoManager.undoStack.pop();
      }
    }

    this.markUndoBoundary();
  }

  /**
   * Filters objects in the quadtree based on a predicate function.
   *
   * @param predicate - A function that returns `true` for objects to include in the result
   * @returns An array of objects that match the predicate
   */
  filter(predicate: (object: T) => boolean): T[] {
    return this.quadtree.filter(predicate);
  }

  /**
   * Checks whether any object in the map satisfies a predicate, stopping at the first match.
   * Cheaper than `filter()` or `allObjects()` when only the existence of an object matters.
   *
   * @param predicate - A function that returns `true` for a matching object
   * @returns `true` if at least one object matches, `false` otherwise
   */
  some(predicate: (object: T) => boolean): boolean {
    return this.quadtree.some(predicate);
  }

  /**
   * Returns all objects stored in the quadtree.
   *
   * @returns An array containing all objects in the map
   */
  allObjects(): T[] {
    return this.quadtree.allObjects();
  }

  /**
   * Queries the quadtree for objects within or intersecting a given 3D range.
   * This is an efficient spatial query that avoids iterating over all objects.
   *
   * @param range - The bounding box to query
   * @param range.x - The x-coordinate of the range's origin
   * @param range.y - The y-coordinate of the range's origin
   * @param range.z - The z-coordinate (layer) of the range's origin
   * @param range.width - The width of the range
   * @param range.height - The height of the range
   * @param range.depth - Optional depth for 3D queries
   * @returns An array of objects within or intersecting the specified range
   */
  query(range: { x: number; y: number; z: number; width: number; height: number; depth?: number }): T[] {
    return this.quadtree.query(range);
  }

  /**
   * Determines whether an object should be persisted to the Yjs document.
   * Certain objects like SelectionBox are transient and should not be synced, and pending
   * objects are not written until they are committed.
   *
   * @param object - The object to check for persistability
   * @returns `true` if the object should be persisted, `false` otherwise
   */
  private isPersistable(object: T): boolean {
    if (object instanceof UpmadeSelectionBox) {
      return false;
    }

    // Written by commit() once the local user has finished making it.
    if (this._pendingIds.has(object.id)) {
      return false;
    }

    return true;
  }

  /** What is stored about an object in the document's `objects`. */
  private serializeForDocument(object: T): unknown {
    return object instanceof UpmadeWidgetObject ? object.serializeWithoutData() : object.serialize();
  }

  /** Writes a new object, a widget with its data. Call it in a transaction. */
  private addToDocument(object: T): void {
    const replaced = this._objectsMap?.get(object.id);
    this._objectsMap?.set(object.id, this.serializeForDocument(object));
    if (object instanceof UpmadeWidgetObject) {
      const { id, data, dataVersion } = object;
      if (replaced?.widgetId === object.widgetId && this._widgetData?.get(id)?.version === dataVersion) {
        // The same widget, for example from an import. Others may be working in it.
        this._widgetData?.overwrite(id, data);
        return;
      }
      this._widgetData?.add(id, { data, version: dataVersion });
    }
  }

  /** Deletes an object with its widget data, if it has some. Call it in a transaction. */
  private deleteFromDocument(objectId: string): void {
    this._objectsMap?.delete(objectId);
    this._widgetData?.delete(objectId);
  }

  // ─── Widget data ─────────────────────────────────────────────────────────────

  /** The data of a widget on the board, or `null` if there is no such widget. */
  getWidgetData(objectId: string): UpmadeStoredWidgetData | null {
    const object = this._idMap.get(objectId);
    return object instanceof UpmadeWidgetObject ? { data: object.data, version: object.dataVersion } : null;
  }

  /**
   * Changes the data of a widget with JSON Merge Patches, which are applied in order and written together. Inside an
   * agent's action the change belongs to the action; otherwise it is the user's, and an undo step of its own unless the
   * options say something else. Nothing is written if the patches or the result aren't valid.
   */
  updateWidgetData(objectId: string, patches: readonly unknown[], options: UpmadeWidgetUpdateOptions = {}): UpmadeWidgetUpdateResult {
    const store = this._widgetData;
    const object = this._idMap.get(objectId);
    if (!store || !(object instanceof UpmadeWidgetObject)) {
      return { error: { code: 'gone', message: `There is no widget "${objectId}" on the board.` } };
    }
    const reason = this._pendingIds.has(objectId) ? 'is still being added' : READ_ONLY_REASONS[object.availability];
    if (reason) {
      return { error: { code: 'read-only', message: `The widget "${object.widgetId}" ${reason}.` } };
    }

    let change: UpmadeWidgetDataChange | null;
    try {
      change = store.prepare(objectId, patches, object.definition!.data.schema);
    } catch (error) {
      return { error: toWidgetErrorData(error) };
    }
    if (change) {
      this.writeWidgetStep(objectId, () => store.commit(objectId, change), options);
      // The events of a running action follow when it ends, and those of a transaction come from its caller.
      if (!this.activeAgentOrigin && !this.routedOrigin(objectId) && this._transactionDepth === 0) {
        this.emitObjectsChange();
      }
    }
    return { patch: change?.patch ?? {} };
  }

  /**
   * Stores data that was converted to the version of the registered widget, without an undo step. Possible only when
   * `isFullySynced`, because an old local copy could otherwise replace what others did since, and only while the stored
   * data is still the one that was converted.
   *
   * @param convertedFrom - The data that was converted, as `getWidgetData()` returned it
   */
  storeConvertedWidgetData(objectId: string, version: number, data: unknown, convertedFrom: unknown): UpmadeWidgetUpdateResult {
    const store = this._widgetData;
    const stored = this.getWidgetData(objectId);
    if (!store || !stored || this._pendingIds.has(objectId)) {
      return { error: { code: 'gone', message: `There is no widget "${objectId}" on the board.` } };
    }
    if (!this._isFullySynced) {
      return { error: { code: 'read-only', message: 'Converted data can be stored once the board has synced.' } };
    }
    if (stored.version >= version || stored.data !== convertedFrom) {
      return { error: { code: 'failed', message: 'The data has changed since it was converted.' } };
    }
    let change: UpmadeWidgetDataChange | null;
    try {
      change = store.prepareConverted(objectId, data);
    } catch (error) {
      return { error: toWidgetErrorData(error) };
    }
    this.writeWidgetData(objectId, () => store.commit(objectId, change, version), WIDGET_CONVERSION_ORIGIN);
    this.emitObjectsChange();
    return { patch: change?.patch ?? {} };
  }

  /**
   * Registers a callback for every change of a widget's data, by anyone. It doesn't matter whether a synced update
   * replaces the widget's object meanwhile. Whoever applies all patches of a widget in order has the same data, from
   * when it appears on the board until it is removed. One that comes back starts anew with `getWidgetData()`.
   */
  onWidgetDataChange(callback: (event: UpmadeWidgetDataChangeEvent) => void): () => void {
    this._widgetDataListeners.push(callback);
    return () => {
      this._widgetDataListeners = this._widgetDataListeners.filter(existing => existing !== callback);
    };
  }

  /** Writes widget data as the agent whose action runs, or as the user with the undo step the options ask for. */
  private writeWidgetStep(objectId: string, write: () => void, { group, history }: UpmadeWidgetUpdateOptions): void {
    const agent = this.activeAgentOrigin ?? this.routedOrigin(objectId);
    const undoManager = this._undoManager;
    if (agent || this._transactionDepth > 0 || !undoManager) {
      this.writeWidgetData(objectId, write, agent ?? 'local');
      return;
    }
    if (history === false) {
      this.writeWidgetData(objectId, write, WIDGET_BACKGROUND_ORIGIN);
      return;
    }

    const { undoStack, lastChange } = undoManager;
    // Text the user is typing meanwhile stays on top, in a step of its own that remains open.
    const typing = this._temporaryItemsCount > 0 ? undoStack.splice(-this._temporaryItemsCount) : [];
    try {
      const open = this._openWidgetStep;
      if (group !== undefined && open?.objectId === objectId && open.group === group && open.step === undoStack[undoStack.length - 1]) {
        undoManager.lastChange = Date.now();
      } else {
        undoManager.stopCapturing();
      }
      this.writeWidgetData(objectId, write, 'local');
      undoManager.stopCapturing();
      this._openWidgetStep = group === undefined ? null : { objectId, group, step: undoStack[undoStack.length - 1] };
    } finally {
      if (typing.length > 0) {
        undoStack.push(...typing);
        undoManager.lastChange = lastChange;
      }
    }
  }

  private writeWidgetData(objectId: string, write: () => void, origin: unknown): void {
    this._ydoc!.transact(() => {
      write();
      this.adoptWidgetData(objectId);
    }, origin);
  }

  /** Gives the live object of a widget the data as it is stored now. */
  private adoptWidgetData(objectId: string): void {
    const object = this._idMap.get(objectId);
    if (object instanceof UpmadeWidgetObject) {
      const widget = this._widgetData?.get(objectId);
      if (widget) {
        object.adoptData(widget.data, widget.version);
      }
    }
  }

  /** Runs before the observers of a transaction, so they find the data as it is now. */
  private refreshWidgetData(transaction: Y.Transaction): void {
    const store = this._widgetData;
    if (!store) {
      return;
    }
    const ids = store.refresh(transaction);
    transaction.meta.set(store, ids);
    ids.forEach(id => this.adoptWidgetData(id));

    const author = this.authorOf(transaction.origin);
    if (author !== null) {
      ids.forEach(id => this._widgetHistory?.recordAuthor(id, author));
      transaction.changed.get(this._objectsMap as Y.AbstractType<any>)?.forEach(id => {
        if (id !== null && isStoredWidget(this._objectsMap?.get(id))) {
          this._widgetHistory?.recordAuthor(id, author);
        }
      });
    }
  }

  /** Runs after the observers of a transaction and tells everyone what changed. */
  private reportWidgetData(transaction: Y.Transaction): void {
    const store = this._widgetData;
    const ids: Set<string> | undefined = transaction.meta.get(store);
    if (!store || !ids || ids.size === 0) {
      return;
    }
    const { origin } = transaction;
    const agent = this.findAgentByUndoManager(origin);

    // For others, the data of a widget can arrive or go without its object.
    if (!NEUTRAL_ORIGINS.has(origin) && origin !== 'local' && origin !== 'temporary' && !(origin instanceof UpmadeAgentOrigin)) {
      const changedKeys = Array.from(ids).filter(id => {
        const isShown = this._idMap.has(id);
        return !this._pendingIds.has(id) && isStoredWidget(this._objectsMap?.get(id)) && isShown !== store.has(id);
      });
      if (changedKeys.length > 0) {
        this.applyStoredChanges(changedKeys, [], origin);
      }
    }

    ids.forEach(id => {
      if (origin instanceof UpmadeAgentOrigin) {
        origin.recordDataChange(id);
      }
      const report = store.takeReport(id);
      if (!report) {
        return;
      }
      const author = this.authorOf(origin);
      const isHistory = !!agent || origin === this._undoManager;
      this.notifyWidgetDataChange(id, report, isHistory ? 'history' : author === COLLABORATORS ? 'remote' : author instanceof UpmadeAgentOrigin ? 'agent' : 'user');
      if (!agent?.suppressEvents && !(origin instanceof UpmadeAgentOrigin)) {
        this.emitWidgetDataChange(id, agent?.historyAction ? { type: 'agent', agentId: agent.origin.agentId, actionType: agent.historyAction } : undefined);
      }
    });
  }

  private notifyWidgetDataChange(objectId: string, { patch, data, version }: UpmadeWidgetDataReport, origin: UpmadeWidgetDataChangeEvent['origin']): void {
    if (!this._idMap.has(objectId)) {
      return;
    }
    this._widgetDataEvents.push({ objectId, patch, data, version, origin });
    if (this._widgetDataEvents.length > 1) {
      // A listener made this change. The others have to hear of the previous one first.
      return;
    }
    while (this._widgetDataEvents.length > 0) {
      const [event] = this._widgetDataEvents;
      this._widgetDataListeners.forEach(listener => UpmadeEventHelper.callListener(() => listener(event), 'Widget data callback'));
      this._widgetDataEvents.shift();
    }
  }

  private emitObjectsChange(): void {
    if (!this._headless) {
      this._core?.engine.emitObjectsChange();
    }
  }

  private emitWidgetDataChange(objectId: string, source?: UpmadeObjectChangeSource): void {
    const object = this._idMap.get(objectId);
    if (!object || this._headless) {
      return;
    }
    const updated = [{ object, changedProperties: ['data'] }];
    if (source) {
      this._core?.engine.emitObjectsUpdated(updated, source);
    } else {
      this._core?.engine.emitObjectsUpdated(updated);
    }
  }

  /** Who made a change, or `null` if it is nobody's. */
  private authorOf(origin: unknown): UpmadeWidgetAuthor | null {
    if (NEUTRAL_ORIGINS.has(origin)) {
      return null;
    }
    if (origin instanceof UpmadeAgentOrigin) {
      return origin;
    }
    if (origin === 'local' || origin === 'temporary' || (origin && origin === this._undoManager)) {
      return LOCAL_USER;
    }
    return this.findAgentByUndoManager(origin)?.origin ?? COLLABORATORS;
  }

  /** Resolves with whether all network providers have received the whole document, see `whenFullySynced()`. */
  private async waitForFullSync(providers: ISyncProvider[], connections: Promise<boolean>[]): Promise<boolean> {
    const doc = this._ydoc;
    const results = await Promise.all(
      providers.map((provider, index) =>
        provider.synced
          ? provider.synced.then(
              () => true,
              () => false,
            )
          : connections[index],
      ),
    );
    if (!results.every(Boolean) || this._ydoc !== doc) {
      return false;
    }
    this._isFullySynced = true;
    this.removeWidgetDataWithoutObject();
    return true;
  }

  /** Both entries of a widget are always written together, so data that is still alone after the sync is a leftover. */
  private removeWidgetDataWithoutObject(): void {
    const store = this._widgetData;
    if (!store || this._headless) {
      return;
    }
    const leftovers = new Set<string>();
    store.map.forEach((_entry, id) => leftovers.add(id));
    this._objectsMap?.forEach((_object, id) => leftovers.delete(id));
    if (leftovers.size > 0) {
      this._ydoc?.transact(() => leftovers.forEach(id => store.delete(id)), WIDGET_CLEANUP_ORIGIN);
    }
  }

  /**
   * Undoes the last operation if possible.
   * Reverts the most recent change in the undo stack and emits an objects change event.
   */
  undo(): void {
    if (this._undoManager && this._undoManager.canUndo()) {
      this.applyUserHistory(this._undoManager, 'undo');
      this._core?.anchorManager.rebuildIndex();
      this._core?.engine.emitObjectsChange();
    }
  }

  /**
   * Redoes the last undone operation if possible.
   * Reapplies the most recent change from the redo stack and emits an objects change event.
   */
  redo(): void {
    if (this._undoManager && this._undoManager.canRedo()) {
      this.applyUserHistory(this._undoManager, 'redo');
      this._core?.anchorManager.rebuildIndex();
      this._core?.engine.emitObjectsChange();
    }
  }

  /**
   * Undoes or redoes the user's newest step. If nothing of it is left, e.g. because a collaborator deleted the object,
   * the step before follows, as Yjs does it. But a step that only changed widget data is always the last one: what the
   * person sees afterwards would otherwise have nothing to do with the widget they work in.
   */
  private applyUserHistory(undoManager: Y.UndoManager, direction: 'undo' | 'redo'): void {
    const stack = direction === 'undo' ? undoManager.undoStack : undoManager.redoStack;
    const history = this._widgetHistory!;
    if (!stack.some(step => history.hasWidgets(step))) {
      undoManager[direction]();
      return;
    }
    let result: 'done' | 'empty' | 'refused';
    let changesOnlyData: boolean;
    do {
      changesOnlyData = history.changesOnlyData(stack[stack.length - 1]);
      result = this.applyStep(undoManager, direction, LOCAL_USER);
    } while (result === 'empty' && !changesOnlyData && stack.length > 0);
  }

  /**
   * Undoes or redoes the newest step of a history and no other: Yjs keeps going until a step changes something.
   * @returns `'empty'` if nothing of the step was left, `'refused'` if it would have removed a widget that others
   *          changed. The step is gone in both cases.
   */
  private applyStep(undoManager: Y.UndoManager, direction: 'undo' | 'redo', author: UpmadeWidgetAuthor): 'done' | 'empty' | 'refused' {
    const stack = direction === 'undo' ? undoManager.undoStack : undoManager.redoStack;
    const older = stack.splice(0, stack.length - 1);
    const { ignoreRemoteMapChanges } = undoManager;
    try {
      if (!this._widgetHistory!.prepare(stack[0], direction, author)) {
        stack.pop();
        return 'refused';
      }
      undoManager.ignoreRemoteMapChanges = ignoreRemoteMapChanges || this._widgetHistory!.hasWidgets(stack[0]);
      return undoManager[direction]() ? 'done' : 'empty';
    } finally {
      undoManager.ignoreRemoteMapChanges = ignoreRemoteMapChanges;
      stack.unshift(...older);
    }
  }

  /**
   * Checks whether an undo operation is available.
   *
   * @returns `true` if there are operations in the undo stack, `false` otherwise
   */
  canUndo(): boolean {
    return this._undoManager ? this._undoManager.canUndo() : false;
  }

  /**
   * Checks whether a redo operation is available.
   *
   * @returns `true` if there are operations in the redo stack, `false` otherwise
   */
  canRedo(): boolean {
    return this._undoManager ? this._undoManager.canRedo() : false;
  }

  /**
   * Clears all undo and redo history.
   * After calling this, no undo or redo operations will be available.
   * Also resets the temporary items counter.
   */
  clearHistory(): void {
    if (this._undoManager) {
      this._undoManager.clear();
      this._temporaryItemsCount = 0;
    }
    this._agents.forEach(agent => agent.undoManager.clear());
    this._historyClearedCallbacks.forEach(callback => UpmadeEventHelper.callListener(callback, 'onHistoryCleared callback'));
  }

  /**
   * Registers a callback that runs after `clearHistory()`, e.g. to update what agents report as undoable.
   * @returns A function that unregisters the callback
   */
  onHistoryCleared(callback: () => void): () => void {
    this._historyClearedCallbacks.push(callback);
    return () => {
      this._historyClearedCallbacks = this._historyClearedCallbacks.filter(existing => existing !== callback);
    };
  }

  // ─── Agent histories ─────────────────────────────────────────────────────────

  /**
   * Returns the origin of an agentic cursor, creating its history on first use.
   * Returns `null` when the map is not initialized or headless.
   */
  getAgentOrigin(cursorId: string): UpmadeAgentOrigin | null {
    if (!this._objectsMap || !this._ydoc || this._headless) {
      return null;
    }
    let agent = this._agents.get(cursorId);
    if (!agent) {
      const origin = new UpmadeAgentOrigin(cursorId);
      const undoManager = new Y.UndoManager([this._objectsMap, this._widgetData!.map], {
        captureTimeout: Number.MAX_SAFE_INTEGER,
        // Track exactly this origin instance (never the class: Yjs also matches origin.constructor).
        trackedOrigins: new Set<unknown>([origin]),
        // Agent undo never overwrites keys someone else changed since.
        ignoreRemoteMapChanges: false,
      });
      this._widgetHistory!.track(undoManager);
      agent = { origin, undoManager, historyAction: null, suppressEvents: false };
      this._agents.set(cursorId, agent);
    }
    return agent.origin;
  }

  /** Closes the current step of an agent's history, so the next change starts a new step. */
  stopAgentCapturing(cursorId: string): void {
    this._agents.get(cursorId)?.undoManager.stopCapturing();
  }

  /** Number of steps in an agent's undo stack. */
  getAgentUndoStackLength(cursorId: string): number {
    return this._agents.get(cursorId)?.undoManager.undoStack.length ?? 0;
  }

  /** Undo state of an agent's history. */
  getAgentUndoState(cursorId: string): UpmadeUndoState {
    const undoManager = this._agents.get(cursorId)?.undoManager;
    return {
      canUndo: !!undoManager && undoManager.undoStack.length > 0,
      canRedo: !!undoManager && undoManager.redoStack.length > 0,
      undoStackSize: undoManager?.undoStack.length ?? 0,
      redoStackSize: undoManager?.redoStack.length ?? 0,
    };
  }

  /** Stores the object IDs touched by an agent's newest step on that step. */
  tagLastAgentStackItem(cursorId: string, objectIds: string[]): void {
    const stack = this._agents.get(cursorId)?.undoManager.undoStack;
    if (stack && stack.length > 0) {
      stack[stack.length - 1].meta.set(UpmadeObjectMap.AGENT_IDS_META, [...objectIds]);
    }
  }

  /** Object IDs touched by the newest step of an agent's undo or redo stack. */
  peekAgentObjectIds(cursorId: string, stack: 'undo' | 'redo'): string[] {
    const undoManager = this._agents.get(cursorId)?.undoManager;
    const items = stack === 'undo' ? undoManager?.undoStack : undoManager?.redoStack;
    if (!items || items.length === 0) {
      return [];
    }
    const ids = items[items.length - 1].meta.get(UpmadeObjectMap.AGENT_IDS_META) as string[] | undefined;
    return ids ? [...ids] : [];
  }

  /** Whether the newest step of an agent's undo or redo stack changed nothing but the data of widgets. */
  changesOnlyWidgetData(cursorId: string, stack: 'undo' | 'redo'): boolean {
    const undoManager = this._agents.get(cursorId)?.undoManager;
    const step = (stack === 'undo' ? undoManager?.undoStack : undoManager?.redoStack)?.at(-1);
    return !!step && this._widgetHistory!.changesOnlyData(step);
  }

  /** Undoes the newest step of an agent's history. Older steps are never touched. */
  undoAgent(cursorId: string): UpmadeAgentHistoryResult {
    return this.applyAgentHistory(cursorId, 'undo');
  }

  /** Redoes the newest undone step of an agent's history. */
  redoAgent(cursorId: string): UpmadeAgentHistoryResult {
    return this.applyAgentHistory(cursorId, 'redo');
  }

  /**
   * Reverts every agent step recorded after `undoLengthBefore` without emitting events,
   * and makes them non-redoable. Used to roll back an aborted action.
   * @returns `true` if something was rolled back
   */
  rollbackAgent(cursorId: string, undoLengthBefore: number): boolean {
    this.assertNotInsideYjsCallback();
    const agent = this._agents.get(cursorId);
    if (!agent) {
      return false;
    }
    const undoManager = agent.undoManager;
    undoManager.stopCapturing();
    if (undoManager.undoStack.length <= undoLengthBefore) {
      return false;
    }
    // Isolate the action's steps so popping can never fall through to older steps.
    const older = undoManager.undoStack.splice(0, undoLengthBefore);
    agent.suppressEvents = true;
    try {
      while (undoManager.undoStack.length > 0) {
        this._widgetHistory!.keepChangedWidgets(undoManager.undoStack[undoManager.undoStack.length - 1], agent.origin);
        this.applyStep(undoManager, 'undo', agent.origin);
      }
    } finally {
      agent.suppressEvents = false;
      undoManager.undoStack.unshift(...older);
    }
    // The aborted action must not be redoable.
    undoManager.clear(false, true);
    this._core?.anchorManager.rebuildIndex();
    this.requestRerender();
    return true;
  }

  /**
   * Takes an agent's redo steps aside while an action runs. Yjs would otherwise clear (and release)
   * them on the action's first write, so a rolled-back action could not leave the history as it was.
   * @returns The steps to pass to `resumeAgentRedo`
   */
  suspendAgentRedo(cursorId: string): unknown[] {
    const undoManager = this._agents.get(cursorId)?.undoManager;
    return undoManager ? undoManager.redoStack.splice(0) : [];
  }

  /**
   * Ends `suspendAgentRedo`. With `restore`, the steps become redoable again (after a rollback);
   * otherwise they are discarded properly, as a new change does.
   */
  resumeAgentRedo(cursorId: string, steps: unknown[], restore: boolean): void {
    const undoManager = this._agents.get(cursorId)?.undoManager;
    if (!undoManager || steps.length === 0) {
      return;
    }
    if (restore) {
      undoManager.redoStack.unshift(...(steps as typeof undoManager.redoStack));
      return;
    }
    undoManager.redoStack.unshift(...(steps as typeof undoManager.redoStack));
    undoManager.clear(false, true);
  }

  /**
   * Moves the steps an actor recorded after `fromLength` into the user's undo stack, as one step, so
   * changes made on the user's behalf undo like the user's own. The step goes to `userIndex` (the length of
   * the user's stack when the action started), but never above pending temporary items (typing that is
   * consolidated later). With a `group`, it merges into the step below when that one has the same group, so
   * all actions of one prompt undo together. The user's redo stack is cleared, like after any new change.
   * @returns `true` if a step was moved
   */
  moveActorStepToUser(actorId: string, options: { fromLength: number; userIndex: number; group?: string }): boolean {
    const agent = this._agents.get(actorId);
    const userUndo = this._undoManager;
    if (!agent || !userUndo) {
      return false;
    }
    const actorUndo = agent.undoManager;
    actorUndo.stopCapturing();
    const from = Math.max(0, options.fromLength);
    if (actorUndo.undoStack.length <= from) {
      return false;
    }

    const items = actorUndo.undoStack.splice(from);
    const ids = new Set<string>();
    items.forEach(item => ((item.meta.get(UpmadeObjectMap.AGENT_IDS_META) as string[] | undefined) ?? []).forEach(id => ids.add(id)));
    const step = items[0];
    if (items.length > 1) {
      step.insertions = Y.mergeDeleteSets(items.map(item => item.insertions));
      step.deletions = Y.mergeDeleteSets(items.map(item => item.deletions));
      this._widgetHistory!.mergeSteps(step, items.slice(1));
    }
    this._widgetHistory!.moveToUser(step, agent.origin, actorUndo.undoStack);

    // A new change invalidates what the user could redo.
    userUndo.clear(false, true);
    const stack = userUndo.undoStack;
    const top = Math.max(0, stack.length - this._temporaryItemsCount);
    const index = Math.min(Math.max(0, options.userIndex), top);
    const below = index > 0 ? stack[index - 1] : undefined;

    if (options.group !== undefined && below && below.meta.get(UpmadeObjectMap.ACTOR_GROUP_META) === options.group) {
      below.insertions = Y.mergeDeleteSets([below.insertions, step.insertions]);
      below.deletions = Y.mergeDeleteSets([below.deletions, step.deletions]);
      this._widgetHistory!.mergeSteps(below, [step]);
      const merged = new Set<string>((below.meta.get(UpmadeObjectMap.AGENT_IDS_META) as string[] | undefined) ?? []);
      ids.forEach(id => merged.add(id));
      below.meta.set(UpmadeObjectMap.AGENT_IDS_META, Array.from(merged));
    } else {
      step.meta.set(UpmadeObjectMap.AGENT_IDS_META, Array.from(ids));
      if (options.group !== undefined) {
        step.meta.set(UpmadeObjectMap.ACTOR_GROUP_META, options.group);
      } else {
        step.meta.delete(UpmadeObjectMap.ACTOR_GROUP_META);
      }
      stack.splice(index, 0, step);
    }
    if (index >= stack.length - 1 - this._temporaryItemsCount) {
      // The moved step is the user's newest: their next change must not merge into it.
      userUndo.stopCapturing();
    }
    return true;
  }

  /** Destroys the history of an agentic cursor. */
  disposeAgent(cursorId: string): void {
    const agent = this._agents.get(cursorId);
    if (agent) {
      agent.undoManager.destroy();
      this._agents.delete(cursorId);
    }
  }

  /**
   * Registers a callback that runs at the start of `destroy()`, while the map is still usable.
   * @returns A function that unregisters the callback
   */
  onBeforeDestroy(callback: () => void): () => void {
    this._beforeDestroyCallbacks.push(callback);
    return () => {
      this._beforeDestroyCallbacks = this._beforeDestroyCallbacks.filter(existing => existing !== callback);
    };
  }

  private applyAgentHistory(cursorId: string, direction: 'undo' | 'redo'): UpmadeAgentHistoryResult {
    this.assertNotInsideYjsCallback();
    const agent = this._agents.get(cursorId);
    const undoManager = agent?.undoManager;
    const stack = direction === 'undo' ? undoManager?.undoStack : undoManager?.redoStack;
    if (!agent || !undoManager || !stack || stack.length === 0) {
      return { status: 'empty', objectIds: [] };
    }
    undoManager.stopCapturing();
    const objectIds = (stack[stack.length - 1].meta.get(UpmadeObjectMap.AGENT_IDS_META) as string[] | undefined) ?? [];

    agent.historyAction = direction;
    let result: 'done' | 'empty' | 'refused';
    try {
      // Never an older step, which was not conflict-checked.
      result = this.applyStep(undoManager, direction, agent.origin);
    } finally {
      agent.historyAction = null;
    }

    if (result !== 'done') {
      // The step was fully superseded by other changes and is dropped.
      return { status: 'conflict', objectIds: [...objectIds] };
    }

    const target = direction === 'undo' ? undoManager.redoStack : undoManager.undoStack;
    if (target.length > 0) {
      target[target.length - 1].meta.set(UpmadeObjectMap.AGENT_IDS_META, [...objectIds]);
    }
    this._core?.anchorManager.rebuildIndex();
    this._core?.engine.emitObjectsChange();
    return { status: 'done', objectIds: [...objectIds] };
  }

  private findAgentByUndoManager(origin: unknown): UpmadeAgentHistory | null {
    if (!origin || this._agents.size === 0) {
      return null;
    }
    for (const agent of this._agents.values()) {
      if (agent.undoManager === origin) {
        return agent;
      }
    }
    return null;
  }

  private assertNotInsideYjsCallback(): void {
    if (this.isInsideYjsCallback) {
      throw new Error('Agent history cannot be changed from inside a Yjs transaction or observer.');
    }
  }

  /**
   * Consolidates all temporary items in the undo stack into a single undo item.
   * This is useful when you want to merge multiple incremental changes (e.g., individual
   * keystrokes during text editing) into a single undoable action.
   *
   * The method works by undoing all temporary items and then redoing them within
   * a single 'local' transaction, effectively merging them into one undo step.
   * After consolidation, the temporary items counter is reset to zero.
   *
   * @example
   * // After multiple temporary text updates
   * objectMap.update(textObject, { temporary: true }); // keystroke 1
   * objectMap.update(textObject, { temporary: true }); // keystroke 2
   * objectMap.consolidateTemporaryItems(); // merge into single undo step
   */
  consolidateTemporaryItems(): void {
    if (!this._undoManager || this._temporaryItemsCount === 0) {
      return;
    }

    // Get current stack length
    const stackLength = this._undoManager.undoStack.length;

    if (stackLength === 0) {
      this._temporaryItemsCount = 0;
      return;
    }

    // Stop tracking temporarily
    this._undoManager.stopCapturing();

    // The temporary items should be at the end of the stack
    // We'll need to undo them all, then redo as a single transaction
    const itemsToConsolidate = Math.min(this._temporaryItemsCount, stackLength);

    if (itemsToConsolidate > 1) {
      // Store the current state before undoing
      const undoneItems: any[] = [];

      // Undo all temporary items
      for (let i = 0; i < itemsToConsolidate; i++) {
        if (this._undoManager.canUndo()) {
          undoneItems.push(this._undoManager.undoStack[this._undoManager.undoStack.length - 1]);
          this._undoManager.undo();
        }
      }

      // Now redo them all as a single 'local' transaction
      // This will consolidate them into one undo item
      this._ydoc?.transact(() => {
        for (let i = itemsToConsolidate - 1; i >= 0; i--) {
          if (this._undoManager?.canRedo()) {
            this._undoManager.redo();
          }
        }
      }, 'local');
    } else if (itemsToConsolidate === 1) {
      // If only one temporary item, just change its origin to 'local'
      // This is implicit - next transaction will be separate
    }

    this._temporaryItemsCount = 0;
  }

  /**
   * Removes all temporary items from the undo stack without consolidating them.
   * Use this to discard temporary changes completely when they should not be
   * preserved in the undo history (e.g., when cancelling an operation).
   *
   * Unlike `consolidateTemporaryItems`, this method does not preserve the changes
   * as a single undo step - it simply removes them from history entirely.
   */
  clearTemporaryItems(): void {
    if (!this._undoManager || this._temporaryItemsCount === 0) {
      return;
    }

    const stackLength = this._undoManager.undoStack.length;
    const itemsToRemove = Math.min(this._temporaryItemsCount, stackLength);

    // Remove items from the end of the stack
    for (let i = 0; i < itemsToRemove; i++) {
      if (this._undoManager.undoStack.length > 0) {
        this._undoManager.undoStack.pop();
      }
    }

    this._temporaryItemsCount = 0;
  }

  /**
   * Hot-swaps sync providers on the existing Y.Doc without destroying the document,
   * objects, undo manager, or quadtree. Tears down old awareness subscriptions,
  /**
   * Destroys the object map and releases all resources.
   * Callbacks registered with `onBeforeDestroy()` run first, then pending objects that are left are committed. Then
   * this removes all observers, destroys the undo manager,
   * disconnects all providers, and destroys the Yjs document. After calling this, the object map cannot be used.
   */
  destroy(): void {
    // Let owners (e.g. running agentic actions, a brush stroke being drawn) finish while the map is still usable
    const beforeDestroyCallbacks = this._beforeDestroyCallbacks;
    this._beforeDestroyCallbacks = [];
    beforeDestroyCallbacks.forEach(callback => UpmadeEventHelper.callListener(callback, 'onBeforeDestroy callback'));

    // Keep what the local user was still making and no owner finished, as it was so far.
    Array.from(this._pendingIds).forEach(id => this.commit(id));

    // Destroy agent histories
    this._agents.forEach(agent => agent.undoManager.destroy());
    this._agents.clear();
    this._originStack = [];
    this._localOnlyDepth = 0;
    this._localActiveDrawingObjectId = null;
    this._pendingIds.clear();
    this._liveStrokeId = null;
    this._liveStrokePayload = null;
    this._liveStrokeSharedPayload = null;
    this._liveStrokeStash.clear();
    if (this._liveStrokeShareTimeout !== null) {
      clearTimeout(this._liveStrokeShareTimeout);
      this._liveStrokeShareTimeout = null;
    }
    this._remotePendingGraceTimeouts.forEach(timeout => clearTimeout(timeout));
    this._remotePendingGraceTimeouts.clear();
    this.clearDeferredRemoteLiveStrokes();
    this._remotePending.clear();
    this._remotePendingIdByClient.clear();

    // Unobserve the objects map
    if (this._objectsMap && this._objectsObserver) {
      this._objectsMap.unobserve(this._objectsObserver);
      this._objectsObserver = null;
    }

    // Remove undo manager event listeners
    if (this._undoManager) {
      if (this._stackItemAddedHandler) {
        this._undoManager.off('stack-item-added', this._stackItemAddedHandler);
        this._stackItemAddedHandler = null;
      }
      if (this._stackItemPoppedHandler) {
        this._undoManager.off('stack-item-popped', this._stackItemPoppedHandler);
        this._stackItemPoppedHandler = null;
      }
      this._undoManager.destroy();
      this._undoManager = null;
    }

    // Reset quadtree
    this.quadtree.reset();
    this._idMap.clear();

    // Clean up awareness
    if (this._awareness && this._awarenessChangeHandler) {
      this._awareness.off('change', this._awarenessChangeHandler);
      this._awarenessChangeHandler = null;
    }
    if (this._awarenessEmitTimeout !== null) {
      clearTimeout(this._awarenessEmitTimeout);
      this._awarenessEmitTimeout = null;
    }
    this._awareness = null;
    this._awarenessChangeCallbacks = [];
    this._localObjectsChangeCallbacks = [];

    // Destroy providers (destroy handles disconnection internally)
    this._providers.forEach(p => {
      p.destroy();
    });
    this._providers = [];

    // Clear object map references
    this._objectsMap = null;
    this._metadataMap = null;
    this._widgetData = null;
    this._widgetHistory = null;
    this._widgetDataListeners = [];
    this._openWidgetStep = null;
    this._isFullySynced = false;
    this._fullSyncPromise = null;

    // Destroy Y.Doc
    if (this._ydoc) {
      this._ydoc.destroy();
      this._ydoc = null;
    }

    // Clear remaining references
    this._core = null;
    this._reviver = null;
    this._workspaceId = null;
    this._isReady = false;
    this._temporaryItemsCount = 0;
  }
}
