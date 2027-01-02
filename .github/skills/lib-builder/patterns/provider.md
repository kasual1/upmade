# Provider Pattern

## Location

`libs/core/src/classes/providers/`

Organized into:
- `assets/` — Asset storage/retrieval (images, and files of widgets)
- `sync/` — Real-time collaboration backends

## Sync Providers

### Default Behavior

- `upmade-editor` defaults to `syncConfig.providers = []`
- With no sync providers configured:
  - Object state is not persisted across page reloads
  - Object state is not persisted when switching to another workspace and coming back

### Persistence Scope Guide

| Goal | Recommended Provider | Persists Across Workspace Switches | Persists Across Page Reloads |
|------|-----------------------|------------------------------------|------------------------------|
| Deterministic demo state after reload | None (`providers: []`) | No | No |
| Real local persistence for product usage | `IndexedDBSyncProvider` | Yes | Yes |
| Demo-only workspace persistence in current session | `InMemorySyncProvider` | Yes | No |

### Demo Guidance

- Default for demos: do not configure a sync provider so each reload starts clean
- Exception: workspace concept demos should configure `InMemorySyncProvider` to demonstrate workspace switching while still resetting on reload

### Interface

All sync providers implement `ISyncProvider` (`interfaces/sync-provider.interface.ts`):

| Member | Purpose |
|--------|---------|
| `type` | `'local'` or `'network'`, see below |
| `connect()` | Connects. Resolves when the provider can be used |
| `disconnect()`, `reconnect()`, `destroy()` | Lifecycle |
| `synced` (optional) | Promise that resolves once the provider has received the whole document for the first time. Stays pending until then, e.g. while the server can't be reached. Rejects only if that will never happen. Set from the start |
| `awareness` (optional) | Yjs awareness, if supported |
| `rawProvider` (optional) | The transaction origin of the changes it applies |

`synced` and `connect()` are different things: `connect()` may resolve earlier, or give up after a time. Without `synced`, a successful `connect()` counts as synced. `UpmadeObjectMap` combines both for all providers: `isFullySynced` is true once nothing stored can be missing any more, and `whenFullySynced()` waits for it (`false` if a provider failed for good). Use them, not `whenNetworkSynced()`, before you write something that is derived from the whole document, such as the converted data of a widget or the removal of leftovers.

### Existing Implementations

| Provider | Backend |
|----------|---------|
| `HocuspocusSyncProvider` | HocusPocus WebSocket server (Yjs) |
| `WebSocketSyncProvider` | Raw WebSocket |
| `BroadcastSyncProvider` | BroadcastChannel (same-origin tabs) |
| `IndexedDBSyncProvider` | Local IndexedDB persistence |
| `InMemorySyncProvider` | RAM only (testing/ephemeral) |

### Local vs Network Providers & the Loading Overlay

`ISyncProvider.type` is `'local'` or `'network'`. During `UpmadeObjectMap.initialize()`:

- **Local** providers (IndexedDB, BroadcastChannel, InMemory) are **awaited** — their data is available synchronously once `initialize()` resolves.
- **Network** providers (Hocuspocus, WebSocket) connect in the **background** — `initialize()` does not block on them, and remote data arrives later via Yjs observers. Their `connect()` promises are bounded (they resolve on sync / reject on a ~10s timeout).

The workspace loading overlay is driven by `UpmadeEngine._isWorkspaceLoading`. Because `core.initializeWorkspace()` resolves as soon as the local Y.Doc is ready, the overlay must **also** await `UpmadeObjectMap.whenNetworkSynced()` — otherwise, for remote-hydrated workspaces, the overlay hides (or flashes past) before remote objects load.

Rules when touching this path:

- Keep network provider connection non-blocking in `UpmadeObjectMap.initialize()`; expose completion via `whenNetworkSynced()` instead of awaiting inside `initialize()`.
- `whenNetworkSynced()` must resolve immediately when there are no network providers, and settle (not hang) even if a network provider fails/times out.
- When switching workspaces, only the **most recent** initialization may clear `_isWorkspaceLoading`, so a slow network sync from a previously-selected workspace can't hide the overlay for the current one. Capture the `store.objects` reference after init so a concurrent switch doesn't await the wrong map.

### Creating a New Sync Provider

```typescript
import * as Y from 'yjs';
import { ISyncProvider } from '../../../interfaces/sync-provider.interface';

export class MySyncProvider implements ISyncProvider {
  readonly type = 'network';
  readonly synced: Promise<void>;

  constructor(docName: string, doc: Y.Doc, options?: MyProviderOptions) {
    // bind to the Yjs doc, resolve `synced` with the first complete sync
  }

  async connect(): Promise<void> {
    // establish connection
  }

  disconnect(): void {
    // graceful shutdown
  }

  async reconnect(): Promise<void> {
    // after network changes
  }

  destroy(): void {
    // cleanup all resources
  }
}
```

## Asset Providers

### Purpose

Resolve and store files referenced by objects on the canvas: the images of `UpmadeImage`, and any type of file in the data of widgets (`{ $asset: id }`, up to 32 MB each).

### Structure

- `asset-resolver.class.ts` — Main resolver that delegates to configured storage backend
- Storage backends configured via `UpmadeAssetStorageConfig`
- `resolve(id)` returns a URL for the page. `fetchBlob(id)` returns the bytes, for exports and for widgets, which can't load URLs of the page. Both keep a local copy of what a remote had
- `helpers/asset.helper.ts` finds the references in the data of a widget and maps MIME types to the `kind` of an asset

Don't assume that an asset is an image. A backend that only accepts some file types has to say so with an error that has a `status`, so that the resolver stops retrying (see `getAssetRequestRetryPolicy`).

## Conventions

- File name: `<backend>-sync-provider.class.ts` or `<name>.class.ts`
- Sync providers are created with the document's name, its `Y.Doc` and their options. They know nothing about `UpmadeCore`
- Must handle connection lifecycle (connect, disconnect, destroy)
- Must be resilient to network failures (reconnect logic)
- Never block the main thread — use async where needed
