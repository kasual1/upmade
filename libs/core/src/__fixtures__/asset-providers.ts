import type { UpmadeAsset } from '../interfaces/asset.interface';
import type { IAssetStorageProvider, UpmadeAssetPutMetadata } from '../interfaces/asset-provider.interface';

// Asset storage in memory, for specs without IndexedDB and a server.

/** In-memory stand-in for IndexedDBAssetProvider (the resolver finds it by type and name). */
export class FakeLocalProvider implements IAssetStorageProvider {
  readonly type = 'local';
  readonly name = 'IndexedDBAssetProvider';
  readonly blobs = new Map<string, Blob>();
  readonly meta = new Map<string, UpmadeAsset>();

  async init(): Promise<void> {}
  destroy(): void {}

  canResolve(id: string): boolean {
    return this.blobs.has(id);
  }

  async put(blob: Blob, metadata: UpmadeAssetPutMetadata): Promise<UpmadeAsset> {
    const id = metadata.id!;
    const asset: UpmadeAsset = {
      id,
      kind: metadata.kind ?? 'file',
      mimeType: metadata.mimeType,
      size: blob.size,
      createdAt: 0,
      pendingRemotes: this.meta.get(id)?.pendingRemotes,
    };
    this.blobs.set(id, blob);
    this.meta.set(id, asset);
    return asset;
  }

  async resolve(id: string): Promise<string> {
    return `blob:${id}`;
  }

  async fetch(id: string): Promise<Blob> {
    const blob = this.blobs.get(id);
    if (!blob) throw new Error(`missing ${id}`);
    return blob;
  }

  async getMetadata(id: string): Promise<UpmadeAsset | undefined> {
    return this.meta.get(id);
  }

  async listAssetsWithPendingRemotes(): Promise<UpmadeAsset[]> {
    return [...this.meta.values()].filter(a => (a.pendingRemotes?.length ?? 0) > 0);
  }

  async setPendingRemotes(id: string, providerNames: string[]): Promise<void> {
    const asset = this.meta.get(id);
    if (!asset) return;
    if (providerNames.length > 0) {
      asset.pendingRemotes = providerNames;
    } else {
      delete asset.pendingRemotes;
    }
  }
}

export class FakeRemoteProvider implements IAssetStorageProvider {
  readonly type = 'remote';
  readonly name = 'HttpAssetProvider';
  readonly canUpload: boolean;

  put = jest.fn(async (blob: Blob, metadata: UpmadeAssetPutMetadata): Promise<UpmadeAsset> => ({
    id: metadata.id!,
    kind: metadata.kind ?? 'file',
    mimeType: metadata.mimeType,
    size: blob.size,
    createdAt: 0,
  }));
  fetch = jest.fn(async (_id: string): Promise<Blob> => new Blob(['remote-bytes'], { type: 'image/png' }));

  constructor(options?: { canUpload?: boolean }) {
    this.canUpload = options?.canUpload ?? true;
  }

  async init(): Promise<void> {}
  destroy(): void {}
  canResolve(): boolean {
    return true;
  }
  async resolve(id: string): Promise<string> {
    return `https://remote.example/${id}`;
  }
}
