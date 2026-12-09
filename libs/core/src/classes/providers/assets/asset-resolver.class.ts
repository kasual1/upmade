import { UpmadeAsset } from '../../../interfaces/asset.interface';
import {
  AssetProviderConfig,
  AssetProviderFactory,
  IAssetStorageProvider,
  UpmadeAssetPutMetadata,
} from '../../../interfaces/asset-provider.interface';
import { UpmadeAssetStorageConfig } from '../../../interfaces/asset-storage-config.interface';
import { IndexedDBAssetProvider } from './indexeddb-asset-provider.class';
import { getAssetRequestRetryPolicy } from './asset-request-error.class';

/** In-memory retry state for a pending remote upload. */
interface PendingUpload {
  id: string;
  providerName: string;
  /** Monotonically increasing retry counter for exponential backoff. */
  attempts: number;
  /** Next earliest retry time (ms since epoch). */
  nextAttemptAt: number;
}

const BASE_RETRY_DELAY_MS = 2_000;
const MAX_RETRY_DELAY_MS = 5 * 60_000; // 5 minutes

/**
 * Thrown when an asset id cannot be located in any configured provider.
 *
 * This is distinct from transport / network errors: callers (e.g.
 * {@link UpmadeImage.ensureResolved}) use the type to decide whether a
 * failure is permanent (asset truly missing) or transient (network blip,
 * remote temporarily unreachable) and should be retried without
 * burning the per-page-load attempt budget.
 */
export class AssetNotFoundError extends Error {
  readonly assetId: string;
  constructor(assetId: string, message?: string) {
    super(message ?? `[UpmadeAssetResolver] Asset ${assetId} not found in any configured provider.`);
    this.name = 'AssetNotFoundError';
    this.assetId = assetId;
  }
}

/**
 * Orchestrates asset storage across one or more providers.
 *
 * Responsibilities:
 *  - Instantiates providers from a {@link UpmadeAssetStorageConfig}.
 *  - Always ensures an {@link IndexedDBAssetProvider} is present as the
 *    local cache / optimistic write buffer.
 *  - Implements a write-through upload pipeline: bytes are written to the
 *    local provider immediately (so UI renders instantly), and remote
 *    providers that accept uploads receive a copy via an in-memory retry
 *    loop with exponential backoff. Failures that retrying can't fix
 *    (e.g. 401, 413) are not retried; see `getAssetRequestRetryPolicy`.
 *  - Resolves asset ids to URLs by walking providers in order; the local
 *    provider serves as a cache for remote assets.
 *
 * Crash / reload resilience: the "needs upload" state is stored directly
 * on the asset's metadata record in the local IndexedDB provider (as
 * `UpmadeAsset.pendingRemotes`). On `init()` the resolver scans for any
 * such records and re-enqueues them, so uploads that were interrupted
 * by a reload eventually complete without requiring a separate queue DB.
 */
export class UpmadeAssetResolver {
  private _providers: IAssetStorageProvider[] = [];
  private _local: IndexedDBAssetProvider | null = null;
  /** Remote providers ordered as configured. */
  private _remoteProviders: IAssetStorageProvider[] = [];
  /** Remote providers that receive uploads (`canUpload !== false`). */
  private _uploadProviders: IAssetStorageProvider[] = [];
  private _initialized = false;
  /**
   * Promise that resolves when the resolver is ready to serve requests.
   *
   * Created lazily so that callers issuing `resolve()` / `fetchBlob()` /
   * `put()` before {@link init} has been invoked are queued instead of
   * rejected. This eliminates a race on reload where the renderer
   * triggers `UpmadeImage.ensureResolved()` before the engine has
   * finished wiring up the asset storage layer.
   */
  private _readyPromise: Promise<void> | null = null;
  private _resolveReady: (() => void) | null = null;
  private _rejectReady: ((err: Error) => void) | null = null;
  /** In-memory retry state keyed by `${id}::${providerName}`. */
  private _pending = new Map<string, PendingUpload>();
  private _flushTimer: ReturnType<typeof setTimeout> | null = null;
  /**
   * Generation of the flush that is running, or null. Flushes of the
   * same generation never overlap; one left over from before destroy()
   * does not hold up the next generation.
   */
  private _flushingGeneration: number | null = null;
  /** Set when a flush was requested while one was running. */
  private _flushRequested = false;
  /**
   * Incremented by {@link destroy}, so a flush that started before
   * `destroy()` (or before a later `init()`) stops instead of touching
   * the new state.
   */
  private _generation = 0;
  private _destroyed = false;
  private _quiet = true;
  /** Retries waiting uploads once the browser is back online. */
  private _onlineListener: (() => void) | null = null;
  /** Dedupes concurrent resolves of the same id. */
  private _resolvePromises = new Map<string, Promise<string>>();

  /** Enables or disables resolver diagnostic logging. */
  setShowInfo(show: boolean): void {
    this._quiet = !show;
  }

  /**
   * Whether any remote provider is configured. Used by the engine to
   * decide whether to warn about a missing remote provider when Yjs is
   * configured for network sync.
   */
  get hasRemoteProvider(): boolean {
    return this._remoteProviders.length > 0;
  }

  /**
   * Whether any remote provider receives uploads. When false (no remote,
   * or only read-only ones), assets added on this device stay local.
   */
  get hasRemoteUploadProvider(): boolean {
    return this._uploadProviders.length > 0;
  }

  /** Returns the local (IndexedDB) provider instance, if available. */
  get localProvider(): IndexedDBAssetProvider | null {
    return this._local;
  }

  /**
   * Initializes the resolver with the given configuration. Idempotent.
   *
   * @param config - User-supplied provider list. An `IndexedDBAssetProvider`
   *                 is automatically prepended when the list contains none,
   *                 so local caching is always available.
   */
  async init(config?: UpmadeAssetStorageConfig): Promise<void> {
    if (this._initialized) return;
    // A resolver can be initialized again after destroy() (see the
    // engine's reinitSync); without this, uploads would never flush.
    this._destroyed = false;
    // Ensure the deferred ready promise exists before any async work so
    // concurrent callers awaiting `ensureReady()` are unblocked together.
    this.getReadyPromise();

    const providers = this.instantiateProviders(config?.providers ?? []);

    // Ensure a local provider always exists so uploads can be optimistic
    // and remote misses can be cached for later offline access.
    const hasLocal = providers.some(p => p.type === 'local');
    if (!hasLocal) {
      providers.unshift(new IndexedDBAssetProvider());
    }

    // Normalize order: local providers first so resolution always
    // hits the local cache before making network requests.
    providers.sort((a, b) => {
      if (a.type === 'local' && b.type !== 'local') return -1;
      if (a.type !== 'local' && b.type === 'local') return 1;
      return 0;
    });

    this._providers = providers;
    // Use type + name instead of `instanceof` to find the local provider.
    // `instanceof` can fail across module boundaries when the external app
    // bundles its own copy of IndexedDBAssetProvider.
    this._local = (providers.find(
      p => p.type === 'local' && p.name === 'IndexedDBAssetProvider',
    ) as IndexedDBAssetProvider) ?? null;
    this._remoteProviders = providers.filter(p => p.type === 'remote');
    this._uploadProviders = this._remoteProviders.filter(p => p.canUpload !== false);

    // Initialize the local provider first (must succeed), then remote
    // providers individually so a failing remote does not block init.
    if (this._local) {
      await this._local.init();
    }
    for (const provider of this._remoteProviders) {
      try {
        await provider.init();
      } catch (err) {
        if (this.canLogInfo()) {
          console.warn(
            `[Upmade] Asset resolver remote provider "${provider.name}" failed to initialize. ` +
              `Assets will be served from the local provider until the remote becomes available.`,
            err,
          );
        }
      }
    }

    // Re-enqueue any uploads that were interrupted before completing.
    await this.recoverPendingUploads();

    this._initialized = true;
    // Release any callers that were queued behind init.
    if (this._resolveReady) {
      this._resolveReady();
      this._resolveReady = null;
      this._rejectReady = null;
    }

    if (this.canLogInfo()) {
      this.logProviderConfiguration();
    }

    // Uploads that failed while offline back off up to minutes; send them as
    // soon as the connection is back, so collaborators see the assets.
    const canListen = typeof window !== 'undefined' && typeof window.addEventListener === 'function';
    if (this._uploadProviders.length > 0 && canListen) {
      this._onlineListener = () => this.retryPendingUploadsNow();
      window.addEventListener('online', this._onlineListener);
    }

    if (this._pending.size > 0) {
      this.scheduleFlush(0);
    }
  }

  /** Tears down the resolver and all providers. */
  destroy(): void {
    if (this.canLogInfo()) {
      console.info('[Upmade] Asset resolver destroyed');
    }
    this._destroyed = true;
    this._generation++;
    this._flushRequested = false;
    if (this._flushTimer) {
      clearTimeout(this._flushTimer);
      this._flushTimer = null;
    }
    if (this._onlineListener) {
      window.removeEventListener('online', this._onlineListener);
      this._onlineListener = null;
    }
    for (const provider of this._providers) {
      try {
        provider.destroy();
      } catch {
        /* ignore */
      }
    }
    this._providers = [];
    this._local = null;
    this._remoteProviders = [];
    this._uploadProviders = [];
    this._pending.clear();
    this._resolvePromises.clear();
    this._initialized = false;
    // Reject any callers still waiting on init so they don't hang forever.
    if (this._rejectReady) {
      this._rejectReady(new Error('[UpmadeAssetResolver] Destroyed before initialization completed.'));
    }
    this._readyPromise = null;
    this._resolveReady = null;
    this._rejectReady = null;
  }

  /**
   * Uploads a blob through the write-through pipeline.
   *
   *   1. The local provider stores the bytes immediately and assigns the id.
   *   2. Remote providers that accept uploads are marked pending on the
   *      local metadata and scheduled via the in-memory retry loop.
   *
   * Callers receive the asset descriptor synchronously after the local
   * write completes; remote replication happens in the background.
   *
   * Without `metadata.id`, the id is the SHA-256 of the bytes (64 lowercase
   * hex characters; a random UUID where Web Crypto is unavailable, i.e.
   * outside secure contexts). A server can check that the bytes match the
   * id, so whoever learns the id of an asset (every collaborator does,
   * before its upload completes) can't upload other bytes under it. The
   * same bytes always get the same id.
   */
  async put(blob: Blob, metadata: UpmadeAssetPutMetadata): Promise<UpmadeAsset> {
    await this.ensureReady();

    const id = metadata.id ?? (await this.generateAssetId(blob));
    const fullMetadata: UpmadeAssetPutMetadata = { ...metadata, id };

    // Always write to the local provider first so the UI can render
    // immediately and offline usage is supported.
    let asset: UpmadeAsset | null = null;
    if (this._local) {
      asset = await this._local.put(blob, fullMetadata);
    }

    if (this._uploadProviders.length > 0) {
      const providerNames = this._uploadProviders.map(p => p.name);
      // Persist the pending list on the metadata so a reload can
      // rediscover in-flight uploads.
      if (this._local) {
        await this._local.setPendingRemotes(id, providerNames);
      }
      for (const name of providerNames) {
        this._pending.set(this.pendingKey(id, name), {
          id,
          providerName: name,
          attempts: 0,
          nextAttemptAt: Date.now(),
        });
      }
    }

    if (!asset) {
      // No local provider? Upload synchronously to the first remote.
      if (this._uploadProviders.length === 0) {
        throw new Error('[UpmadeAssetResolver] No providers configured to store asset.');
      }
      asset = await this._uploadProviders[0].put(blob, fullMetadata);
    }

    this.scheduleFlush(0);
    return asset;
  }

  /**
   * Resolves an asset id to a URL usable as `<img src>`. Providers are
   * tried in order; the first successful response wins.
   *
   * Remote hits are cached into the local provider for future offline use.
   */
  async resolve(id: string): Promise<string> {
    await this.ensureReady();

    const inflight = this._resolvePromises.get(id);
    if (inflight) return inflight;

    const promise = (async () => {
      // Fast path: local cache.
      if (this._local && this._local.canResolve(id)) {
        return this._local.resolve(id);
      }

      // Walk remote providers.
      let lastError: unknown;
      let remoteAttempts = 0;
      for (const provider of this._providers) {
        if (provider === this._local) continue;
        remoteAttempts++;
        try {
          // Fetch the bytes so they can be cached locally; on failure, try
          // the next remote provider.
          const blob = await provider.fetch(id);
          if (this._local) {
            try {
              await this._local.put(blob, {
                id,
                mimeType: blob.type || 'application/octet-stream',
                kind: 'file',
              });
            } catch {
              /* caching failure is non-fatal */
            }
            return this._local.resolve(id);
          }
          return URL.createObjectURL(blob);
        } catch (err) {
          lastError = err;
          // Try next provider.
        }
      }

      // No remote providers were tried (only local exists and missed):
      // the asset is definitively absent locally and nowhere else to
      // look. Surface a typed error so callers can distinguish a true
      // miss from a transient network failure.
      if (remoteAttempts === 0) {
        throw new AssetNotFoundError(id);
      }

      // Remotes were tried and all failed. Without HTTP-status visibility
      // we cannot tell "truly missing" from "network blip", so surface a
      // generic error and let the caller treat it as transient.
      throw new Error(`[UpmadeAssetResolver] Failed to resolve asset ${id}: ${String(lastError)}`);
    })();

    this._resolvePromises.set(id, promise);
    try {
      return await promise;
    } finally {
      this._resolvePromises.delete(id);
    }
  }

  /**
   * Returns the raw bytes for an asset. Used for export flows that embed
   * the bytes inline (e.g. SVG export).
   */
  async fetchBlob(id: string): Promise<Blob> {
    await this.ensureReady();
    let lastError: unknown;
    let localTried = false;
    let localMissed = false;
    let remoteAttempts = 0;
    // Prefer local to avoid network round-trips.
    const ordered = this._local
      ? [this._local, ...this._providers.filter(p => p !== this._local)]
      : this._providers;
    for (const provider of ordered) {
      if (provider === this._local) {
        localTried = true;
      } else {
        remoteAttempts++;
      }
      try {
        return await provider.fetch(id);
      } catch (err) {
        if (provider === this._local) {
          localMissed = true;
        }
        lastError = err;
      }
    }
    // Same logic as resolve(): only flag as definitively missing when no
    // remote providers were available to mask a transient failure.
    if (remoteAttempts === 0 && (localTried ? localMissed : true)) {
      throw new AssetNotFoundError(id);
    }
    throw new Error(`[UpmadeAssetResolver] Failed to fetch blob for ${id}: ${String(lastError)}`);
  }

  /**
   * Uploads a legacy data-URL and returns the new asset. Used by the
   * migration step for existing `UpmadeImage.src` payloads.
   */
  async putDataUrl(dataUrl: string, metadata: Omit<UpmadeAssetPutMetadata, 'mimeType'> & { mimeType?: string }): Promise<UpmadeAsset> {
    const blob = await this.dataUrlToBlob(dataUrl);
    return this.put(blob, {
      ...metadata,
      mimeType: metadata.mimeType ?? blob.type ?? 'application/octet-stream',
    });
  }

  // ------------------------------------------------------------------
  // Internals
  // ------------------------------------------------------------------

  private logProviderConfiguration(): void {
    const lines: string[] = [
      `[Upmade] Asset resolver initialized with ${this._providers.length} provider(s):`,
    ];
    for (const provider of this._providers) {
      const role = provider === this._local ? 'local (primary write target)' : provider.type;
      lines.push(`  - ${provider.name} [${role}]`);
    }
    if (this._local) {
      lines.push(`Write strategy: local-first (${this._local.name} → immediate, remote → background queue)`);
    }
    if (this._uploadProviders.length > 0) {
      lines.push(`Remote replication: ${this._uploadProviders.map(p => p.name).join(', ')}`);
    }
    const readOnly = this._remoteProviders.filter(p => !this._uploadProviders.includes(p));
    if (readOnly.length > 0) {
      lines.push(`Read-only remotes: ${readOnly.map(p => p.name).join(', ')}`);
    }
    if (this._pending.size > 0) {
      lines.push(`Pending uploads recovered: ${this._pending.size}`);
    }
    console.info(lines.join('\n'));
  }

  private instantiateProviders(configs: AssetProviderConfig[]): IAssetStorageProvider[] {
    return configs.map(config => {
      // A class constructor is a function; anything else is a factory
      // object with a `create` method.
      if (typeof config === 'function') {
        return new (config as new () => IAssetStorageProvider)();
      }
      return (config as AssetProviderFactory).create();
    });
  }

  private pendingKey(id: string, providerName: string): string {
    return `${id}::${providerName}`;
  }

  /**
   * Reads pending uploads back from the local provider's metadata and
   * seeds the in-memory retry map. Only uploads targeting remote
   * providers that are still configured are re-enqueued.
   *
   * A pending upload for a provider that is configured but read-only
   * (e.g. a guest session in a browser where a signed-in user still has
   * unsent uploads; the local store is shared) keeps its flag, so it is
   * sent once that provider accepts uploads again.
   */
  private async recoverPendingUploads(): Promise<void> {
    if (!this._local || this._remoteProviders.length === 0) return;

    const pending = await this._local.listAssetsWithPendingRemotes();
    const configured = new Set(this._remoteProviders.map(p => p.name));
    const uploadable = new Set(this._uploadProviders.map(p => p.name));
    const now = Date.now();
    let recoveredCount = 0;

    for (const asset of pending) {
      const names = (asset.pendingRemotes ?? []).filter(n => configured.has(n));
      if (names.length === 0) {
        // None of the previously pending providers are still configured.
        await this._local.setPendingRemotes(asset.id, []);
        continue;
      }
      for (const name of names.filter(n => uploadable.has(n))) {
        this._pending.set(this.pendingKey(asset.id, name), {
          id: asset.id,
          providerName: name,
          attempts: 0,
          nextAttemptAt: now,
        });
        recoveredCount++;
      }
    }

    if (this.canLogInfo() && recoveredCount > 0) {
      console.info(`[Upmade] Asset resolver recovered ${recoveredCount} pending upload(s)`);
    }
  }

  private scheduleFlush(delayMs: number): void {
    if (this._destroyed) return;
    if (this._flushTimer) clearTimeout(this._flushTimer);
    this._flushTimer = setTimeout(() => {
      this._flushTimer = null;
      void this.flushQueue();
    }, Math.max(0, delayMs));
  }

  /** Sends every waiting upload now instead of after its backoff. */
  private retryPendingUploadsNow(): void {
    if (this._destroyed || this._pending.size === 0) return;
    const now = Date.now();
    for (const job of this._pending.values()) {
      job.nextAttemptAt = now;
    }
    this.scheduleFlush(0);
  }

  private async flushQueue(): Promise<void> {
    if (this._destroyed) return;
    // Never run two flushes at once: a second one would upload the jobs
    // the first is still waiting on a second time.
    if (this._flushingGeneration === this._generation) {
      this._flushRequested = true;
      return;
    }
    const generation = this._generation;
    this._flushingGeneration = generation;
    let failed = false;
    try {
      await this.runFlush(generation);
    } catch (err) {
      // E.g. IndexedDB failed. Jobs that didn't finish are still pending.
      failed = true;
      if (this.canLogInfo()) {
        console.warn('[Upmade] Asset resolver upload queue failed; retrying.', err);
      }
    } finally {
      if (this._flushingGeneration === generation) {
        this._flushingGeneration = null;
      }
    }
    if (generation !== this._generation || this._destroyed) return;
    if (this._flushRequested) {
      this._flushRequested = false;
      this.scheduleFlush(0);
    } else if (failed && this._pending.size > 0) {
      this.scheduleFlush(BASE_RETRY_DELAY_MS);
    }
  }

  private async runFlush(generation: number): Promise<void> {
    const local = this._local;
    if (!local) return; // Cannot flush without local source of truth.
    const isCurrent = () => !this._destroyed && generation === this._generation;

    const now = Date.now();
    let nextRetryIn = Number.POSITIVE_INFINITY;

    for (const [key, job] of Array.from(this._pending.entries())) {
      if (!isCurrent()) return;
      if (job.nextAttemptAt > now) {
        nextRetryIn = Math.min(nextRetryIn, job.nextAttemptAt - now);
        continue;
      }

      const provider = this._uploadProviders.find(p => p.name === job.providerName);
      if (!provider) {
        this._pending.delete(key);
        continue;
      }

      let blob: Blob;
      let metadata: UpmadeAsset | undefined;
      try {
        [blob, metadata] = await Promise.all([
          local.fetch(job.id),
          local.getMetadata(job.id),
        ]);
      } catch {
        // Bytes no longer available locally (asset deleted?). Drop job.
        this._pending.delete(key);
        continue;
      }
      if (!isCurrent()) return;

      try {
        await provider.put(blob, {
          id: job.id,
          mimeType: metadata?.mimeType ?? blob.type ?? 'application/octet-stream',
          kind: metadata?.kind,
          width: metadata?.width,
          height: metadata?.height,
          durationMs: metadata?.durationMs,
          originalFilename: metadata?.originalFilename,
        });
        if (!isCurrent()) return;
        this._pending.delete(key);
        await this.clearPendingRemoteSafely(job.id, job.providerName);
        if (this.canLogInfo()) {
          console.info(`[Upmade] Asset resolver uploaded ${job.id} to ${provider.name}`);
        }
      } catch (err) {
        if (!isCurrent()) return;
        const policy = getAssetRequestRetryPolicy(err);
        if (policy !== 'retry') {
          // Retrying won't help: stop for this page load. 'later' keeps
          // the pending flag so a later page load tries once more (e.g.
          // after signing in again); 'never' drops it for good.
          this._pending.delete(key);
          if (policy === 'never') {
            await this.clearPendingRemoteSafely(job.id, job.providerName);
          }
          if (this.canLogInfo()) {
            console.warn(
              `[Upmade] Asset resolver upload to ${provider.name} failed for ${job.id}; ` +
                (policy === 'never'
                  ? 'the asset stays local-only.'
                  : 'not retrying until the next page load.'),
              err,
            );
          }
          continue;
        }

        job.attempts += 1;
        const delay = Math.min(
          MAX_RETRY_DELAY_MS,
          BASE_RETRY_DELAY_MS * Math.pow(2, job.attempts - 1),
        );
        job.nextAttemptAt = Date.now() + delay;
        nextRetryIn = Math.min(nextRetryIn, delay);
        if (this.canLogInfo()) {
          console.warn(
            `[Upmade] Asset resolver upload to ${provider.name} failed for ${job.id} (attempt ${job.attempts}). ` +
              `Retrying in ${Math.round(delay / 1000)}s.`,
            err,
          );
        }
      }
    }

    if (this._pending.size > 0 && Number.isFinite(nextRetryIn)) {
      this.scheduleFlush(nextRetryIn);
    }
  }

  /**
   * Removes `providerName` from the `pendingRemotes` list on the asset's
   * metadata record. Clears the field entirely when no providers remain.
   */
  private async clearPendingRemote(id: string, providerName: string): Promise<void> {
    if (!this._local) return;
    const meta = await this._local.getMetadata(id);
    if (!meta) return;
    const remaining = (meta.pendingRemotes ?? []).filter(n => n !== providerName);
    await this._local.setPendingRemotes(id, remaining);
  }

  /**
   * {@link clearPendingRemote} for a job the queue is done with. A failure
   * only means the next page load sends the asset again (uploads of an
   * existing id are no-ops), so it must not stop the rest of the queue.
   */
  private async clearPendingRemoteSafely(id: string, providerName: string): Promise<void> {
    try {
      await this.clearPendingRemote(id, providerName);
    } catch (err) {
      if (this.canLogInfo()) {
        console.warn(`[Upmade] Asset resolver could not clear the pending upload flag of ${id}.`, err);
      }
    }
  }

  /**
   * Returns a promise that resolves once {@link init} has completed.
   *
   * Callers issuing requests before initialization are queued via this
   * promise instead of being rejected. If the resolver is destroyed
   * before init completes, the promise rejects so callers do not hang.
   */
  private ensureReady(): Promise<void> {
    if (this._initialized) return Promise.resolve();
    if (this._destroyed) {
      return Promise.reject(new Error('[UpmadeAssetResolver] Resolver was destroyed.'));
    }
    return this.getReadyPromise();
  }

  private getReadyPromise(): Promise<void> {
    if (!this._readyPromise) {
      this._readyPromise = new Promise<void>((resolve, reject) => {
        this._resolveReady = resolve;
        this._rejectReady = reject;
      });
    }
    return this._readyPromise;
  }

  /**
   * The id of a new asset: the hex SHA-256 of its bytes, or a random UUID
   * where Web Crypto's digest is unavailable (outside secure contexts).
   */
  private async generateAssetId(blob: Blob): Promise<string> {
    const subtle = typeof crypto !== 'undefined' ? crypto.subtle : undefined;
    if (subtle && typeof subtle.digest === 'function') {
      try {
        const digest = await subtle.digest('SHA-256', await blob.arrayBuffer());
        return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
      } catch {
        /* fall back to a random id */
      }
    }
    return this.generateUuid();
  }

  private generateUuid(): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }

  private async dataUrlToBlob(dataUrl: string): Promise<Blob> {
    const res = await fetch(dataUrl);
    return res.blob();
  }

  private canLogInfo(): boolean {
    return !this._quiet;
  }
}
