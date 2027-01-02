import { FakeLocalProvider, FakeRemoteProvider } from '../../../__fixtures__/asset-providers';
import { AssetRequestError } from './asset-request-error.class';
import { AssetNotFoundError, UpmadeAssetResolver } from './asset-resolver.class';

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

  it('keeps uploading after being destroyed and initialized again', async () => {
    const resolver = await resolverFor();
    resolver.destroy();
    await resolver.init({ providers: [{ create: () => local }, { create: () => remote }] });

    await resolver.put(png(), { id: 'a1', mimeType: 'image/png' });
    await jest.advanceTimersByTimeAsync(0);

    expect(remote.put).toHaveBeenCalledTimes(1);
    expect(local.meta.get('a1')?.pendingRemotes).toBeUndefined();
  });

  it('creates its providers once when it is initialized several times at once', async () => {
    const create = jest.fn(() => local);
    const resolver = new UpmadeAssetResolver();
    resolvers.push(resolver);
    await Promise.all([resolver.init({ providers: [{ create }] }), resolver.init({ providers: [{ create }] })]);

    expect(create).toHaveBeenCalledTimes(1);
    expect(resolver.isInitialized).toBe(true);
  });

  describe('fetchBlob', () => {
    it('keeps a copy of what it loads from a remote', async () => {
      const resolver = await resolverFor();

      expect((await resolver.fetchBlob('a1')).size).toBe(12);
      expect((await resolver.fetchBlob('a1')).size).toBe(12);
      expect(remote.fetch).toHaveBeenCalledTimes(1);
      expect(local.meta.get('a1')).toMatchObject({ kind: 'image', mimeType: 'image/png' });
    });

    it('tells an asset that is missing from one that could not be loaded', async () => {
      const resolver = await resolverFor();

      remote.fetch.mockRejectedValueOnce(new AssetRequestError('404 Not Found', 404));
      await expect(resolver.fetchBlob('a1')).rejects.toBeInstanceOf(AssetNotFoundError);
      remote.fetch.mockRejectedValueOnce(new TypeError('Failed to fetch'));
      await expect(resolver.fetchBlob('a1')).rejects.not.toBeInstanceOf(AssetNotFoundError);
    });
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
