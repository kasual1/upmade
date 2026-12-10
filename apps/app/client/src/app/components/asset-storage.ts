import { HttpAssetProvider, IndexedDBAssetProvider, UpmadeAssetStorageConfig } from '@upmade/angular-editor';

/**
 * Where the editor keeps image bytes: in this browser first, and on the API for other devices and
 * collaborators.
 *
 * Images load via GET /api/assets/:id, which redirects to the file in R2 whoever uploaded it. The
 * file's own path names its uploader, whom a collaborator doesn't know.
 *
 * Guests have no session to upload with, so their images stay in this browser, but they still
 * load the images of workspaces shared with them.
 *
 * `ngsw-bypass` keeps the service worker out of these requests: it would only pass them on, and
 * it reports any network or CORS failure as a made-up 504.
 */
export function createAssetStorageConfig(isGuest: boolean, apiOrigin: string): UpmadeAssetStorageConfig {
  const assetUrl = (id: string) => `${apiOrigin}/api/assets/${encodeURIComponent(id)}?ngsw-bypass=true`;
  return {
    providers: [
      IndexedDBAssetProvider,
      HttpAssetProvider.with({
        ...(isGuest ? {} : { uploadUrl: () => `${apiOrigin}/api/assets?ngsw-bypass=true` }),
        resolveUrl: assetUrl,
        deleteUrl: assetUrl,
      }),
    ],
  };
}
