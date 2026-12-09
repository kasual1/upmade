import { createHash } from 'crypto';
import { UpmadeAsset } from '../../../interfaces/asset.interface';
import { IAssetStorageProvider, UpmadeAssetPutMetadata } from '../../../interfaces/asset-provider.interface';
import { AssetRequestError } from './asset-request-error.class';
import { UpmadeAssetResolver } from './asset-resolver.class';

/** In-memory stand-in for IndexedDBAssetProvider (the resolver finds it by type and name). */
class FakeLocalProvider implements IAssetStorageProvider {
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

class FakeRemoteProvider implements IAssetStorageProvider {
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

function createResolver(local: FakeLocalProvider, remote: FakeRemoteProvider): Promise<UpmadeAssetResolver> {
  const resolver = new UpmadeAssetResolver();
  return resolver
    .init({ providers: [{ create: () => local }, { create: () => remote }] })
    .then(() => resolver);
}

const png = () => new Blob(['png-bytes'], { type: 'image/png' });

describe('UpmadeAssetResolver', () => {
  let local: FakeLocalProvider;
  let remote: FakeRemoteProvider;
  const resolvers: UpmadeAssetResolver[] = [];

  async function resolverFor(remoteProvider = remote): Promise<UpmadeAssetResolver> {
    const resolver = await createResolver(local, remoteProvider);
    resolvers.push(resolver);
    return resolver;
  }

  beforeEach(() => {
    jest.useFakeTimers();
    local = new FakeLocalProvider();
    remote = new FakeRemoteProvider();
  });

  afterEach(() => {
    resolvers.splice(0).forEach(r => r.destroy());
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('uploads a new asset to the remote and clears its pending flag', async () => {
    const resolver = await resolverFor();

    await resolver.put(png(), { id: 'a1', mimeType: 'image/png' });
    await jest.advanceTimersByTimeAsync(0);

    expect(remote.put).toHaveBeenCalledTimes(1);
    expect(remote.put).toHaveBeenCalledWith(expect.any(Blob), expect.objectContaining({ id: 'a1' }));
    expect(local.meta.get('a1')?.pendingRemotes).toBeUndefined();
  });

  it('retries server errors with exponential backoff', async () => {
    remote.put
      .mockRejectedValueOnce(new AssetRequestError('Upload failed: 500', 500))
      .mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const resolver = await resolverFor();

    await resolver.put(png(), { id: 'a1', mimeType: 'image/png' });
    await jest.advanceTimersByTimeAsync(0);
    expect(remote.put).toHaveBeenCalledTimes(1);

    await jest.advanceTimersByTimeAsync(1_999);
    expect(remote.put).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(1);
    expect(remote.put).toHaveBeenCalledTimes(2);

    await jest.advanceTimersByTimeAsync(3_999);
    expect(remote.put).toHaveBeenCalledTimes(2);
    await jest.advanceTimersByTimeAsync(1);
    expect(remote.put).toHaveBeenCalledTimes(3);
    expect(local.meta.get('a1')?.pendingRemotes).toBeUndefined();
  });

  it('stops retrying a 401 for this page load but tries again on the next one', async () => {
    remote.put.mockRejectedValueOnce(new AssetRequestError('Upload failed: 401', 401));
    const resolver = await resolverFor();

    await resolver.put(png(), { id: 'a1', mimeType: 'image/png' });
    await jest.advanceTimersByTimeAsync(10 * 60_000);

    expect(remote.put).toHaveBeenCalledTimes(1);
    expect(local.meta.get('a1')?.pendingRemotes).toEqual(['HttpAssetProvider']);

    // A page load: a fresh resolver on the same local store recovers the upload.
    resolver.destroy();
    await resolverFor();
    await jest.advanceTimersByTimeAsync(0);

    expect(remote.put).toHaveBeenCalledTimes(2);
    expect(local.meta.get('a1')?.pendingRemotes).toBeUndefined();
  });

  it('gives up for good on uploads the remote can never accept', async () => {
    remote.put.mockRejectedValue(new AssetRequestError('Upload failed: 415', 415));
    const resolver = await resolverFor();

    await resolver.put(png(), { id: 'a1', mimeType: 'image/heic' });
    await jest.advanceTimersByTimeAsync(10 * 60_000);

    expect(remote.put).toHaveBeenCalledTimes(1);
    expect(local.meta.get('a1')?.pendingRemotes).toBeUndefined();
    // The asset stays available locally.
    await expect(resolver.resolve('a1')).resolves.toBe('blob:a1');
  });

  it('does not upload the same asset twice when another upload is queued mid-flight', async () => {
    let finishFirst!: () => void;
    remote.put.mockImplementationOnce(
      (blob, metadata) =>
        new Promise(resolve => {
          finishFirst = () =>
            resolve({ id: metadata.id!, kind: 'file', mimeType: metadata.mimeType, size: blob.size, createdAt: 0 });
        }),
    );
    const resolver = await resolverFor();

    await resolver.put(png(), { id: 'a1', mimeType: 'image/png' });
    await jest.advanceTimersByTimeAsync(0);
    expect(remote.put).toHaveBeenCalledTimes(1);

    // Queued while the upload of a1 is still in flight.
    await resolver.put(png(), { id: 'a2', mimeType: 'image/png' });
    await jest.advanceTimersByTimeAsync(0);
    expect(remote.put).toHaveBeenCalledTimes(1);

    finishFirst();
    await jest.advanceTimersByTimeAsync(0);

    const uploadedIds = remote.put.mock.calls.map(([, metadata]) => metadata.id);
    expect(uploadedIds).toEqual(['a1', 'a2']);
  });

  it('names a new asset after the SHA-256 of its bytes', async () => {
    const resolver = await resolverFor();

    const asset = await resolver.put(png(), { mimeType: 'image/png' });

    expect(asset.id).toBe(createHash('sha256').update('png-bytes').digest('hex'));
  });

  it('keeps sending the queue when clearing a pending flag fails', async () => {
    const resolver = await resolverFor();
    const setPendingRemotes = local.setPendingRemotes.bind(local);
    jest.spyOn(local, 'setPendingRemotes').mockImplementation(async (id, names) => {
      if (id === 'a1' && names.length === 0) throw new Error('IndexedDB failed');
      return setPendingRemotes(id, names);
    });

    await resolver.put(png(), { id: 'a1', mimeType: 'image/png' });
    await resolver.put(png(), { id: 'a2', mimeType: 'image/png' });
    await jest.advanceTimersByTimeAsync(0);

    expect(remote.put.mock.calls.map(([, metadata]) => metadata.id)).toEqual(['a1', 'a2']);
    expect(local.meta.get('a2')?.pendingRemotes).toBeUndefined();
    // The next page load sends a1 again, which the server accepts as a no-op.
    expect(local.meta.get('a1')?.pendingRemotes).toEqual(['HttpAssetProvider']);
  });

  it('sends waiting uploads as soon as the browser is back online', async () => {
    remote.put
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const resolver = await resolverFor();

    await resolver.put(png(), { id: 'a1', mimeType: 'image/png' });
    await jest.advanceTimersByTimeAsync(2_000);
    expect(remote.put).toHaveBeenCalledTimes(2);

    // The next retry would be in 4 seconds.
    window.dispatchEvent(new Event('online'));
    await jest.advanceTimersByTimeAsync(0);

    expect(remote.put).toHaveBeenCalledTimes(3);
    expect(local.meta.get('a1')?.pendingRemotes).toBeUndefined();
  });

  it('keeps uploading after being destroyed and initialized again', async () => {
    const resolver = await resolverFor();
    resolver.destroy();
    await resolver.init({ providers: [{ create: () => local }, { create: () => remote }] });

    await resolver.put(png(), { id: 'a1', mimeType: 'image/png' });
    await jest.advanceTimersByTimeAsync(0);

    expect(remote.put).toHaveBeenCalledTimes(1);
    expect(local.meta.get('a1')?.pendingRemotes).toBeUndefined();
  });

  describe('with a read-only remote', () => {
    beforeEach(() => {
      remote = new FakeRemoteProvider({ canUpload: false });
    });

    it('never uploads to it, but resolves assets from it', async () => {
      const resolver = await resolverFor();
      expect(resolver.hasRemoteProvider).toBe(true);
      expect(resolver.hasRemoteUploadProvider).toBe(false);

      await resolver.put(png(), { id: 'a1', mimeType: 'image/png' });
      await jest.advanceTimersByTimeAsync(60_000);
      expect(remote.put).not.toHaveBeenCalled();
      expect(local.meta.get('a1')?.pendingRemotes).toBeUndefined();

      await expect(resolver.resolve('shared-1')).resolves.toBe('blob:shared-1');
      expect(remote.fetch).toHaveBeenCalledWith('shared-1');
    });

    it('keeps uploads another session left pending for it', async () => {
      // E.g. a signed-in user's unsent upload, seen from a guest session in the same browser.
      await local.put(png(), { id: 'a1', mimeType: 'image/png' });
      await local.setPendingRemotes('a1', ['HttpAssetProvider']);

      await resolverFor();
      await jest.advanceTimersByTimeAsync(60_000);

      expect(remote.put).not.toHaveBeenCalled();
      expect(local.meta.get('a1')?.pendingRemotes).toEqual(['HttpAssetProvider']);
    });
  });
});
