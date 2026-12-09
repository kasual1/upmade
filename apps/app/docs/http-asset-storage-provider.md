# Configure `assetStorage` for an External HTTP Asset Service

Use Upmade's asset storage provider configuration to store images and other binary assets outside the Yjs document. For an external HTTP service, configure `assetStorage.providers` with `HttpAssetProvider.with(...)`.

```ts
import { HttpAssetProvider, IndexedDBAssetProvider } from '@upmade/angular-editor';

const assetStorage = {
  providers: [
    IndexedDBAssetProvider,
    HttpAssetProvider.with({
      uploadUrl: () => 'https://api.example.com/assets',
      resolveUrl: (id) => `https://cdn.example.com/assets/${id}`,
      headers: async () => ({
        Authorization: `Bearer ${await getAccessToken()}`,
      }),
      deleteUrl: (id) => `https://api.example.com/assets/${id}`,
    }),
  ],
};
```

Expected HTTP service behavior:

- `uploadUrl` should point to an endpoint that accepts a `POST` request with `multipart/form-data`.
- The request body contains a `file` field with the uploaded blob and a `metadata` field containing JSON metadata such as the asset id, mime type, width, height, and original filename.
- The endpoint may return JSON with an optional `id` and `url`. If no `id` is returned, Upmade uses the generated metadata id.
- The same id can be uploaded more than once: after a lost response, or when someone imports an exported workspace (its assets keep their ids). Answer with success and keep the stored asset; don't let a second upload replace it.
- New assets get the SHA-256 of their bytes as id (64 lowercase hex characters). Check that the uploaded bytes match such an id and reject a mismatch with `422`: every collaborator sees an asset's id before its upload completes, so without the check one of them could store other bytes under it first. Ids of assets created before Upmade used hashes, and ids created outside secure contexts (no Web Crypto), are random UUIDs.
- `resolveUrl` must return a stable URL that Upmade can `fetch` for any viewer of the asset, not only its uploader. A cross-origin URL needs CORS for the app's origin.
- `headers` is optional and should be used to attach fresh auth headers for each request.
- `deleteUrl` is optional. If provided, Upmade sends `DELETE` requests when an asset should be removed.

Omit `uploadUrl` for a read-only provider, e.g. for guests without a session: assets are still loaded from `resolveUrl`, but new ones stay in the browser.

Failed uploads are retried by HTTP status:

| Status | What Upmade does |
|--------|------------------|
| Network error (no status, or status 0), 408, 425, 429, 5xx | Retries with exponential backoff (2 seconds up to 5 minutes), and right away when the browser comes back online |
| 401, 403, 404, 409 and other 4xx | Stops until the next page load, then tries once more |
| 400, 410, 413, 415, 422 | Gives up: the asset stays local-only |

A custom `upload` transport should reject with `AssetRequestError` (exported by the editor packages) so its failures are classified the same way.

Keep `IndexedDBAssetProvider` first so the browser can cache assets locally, while the HTTP provider replicates them across devices.