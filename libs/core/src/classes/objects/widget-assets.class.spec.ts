import { FakeLocalProvider, FakeRemoteProvider } from '../../__fixtures__/asset-providers';
import { WidgetPeer, createDefinition, sync, useSameRealmClone } from '../../__fixtures__/widget-board';
import { WidgetPage, settle } from '../../__fixtures__/widget-page';
import type { UpmadeWidgetDefinition } from '../../interfaces/widget.interface';
import { AssetRequestError } from '../providers/assets/asset-request-error.class';

const definition = createDefinition({
  data: { version: 1, schema: { type: 'object' }, initial: {} },
  actions: { add: { description: 'Adds a photo.', inputSchema: { type: 'object' } } },
} as Partial<UpmadeWidgetDefinition>);

const png = (content: string): Blob => new Blob([content], { type: 'image/png' });

describe('UpmadeWidgetAssets', () => {
  let restoreClone: () => void;
  const peers: WidgetPeer[] = [];

  const createPeer = async (local: FakeLocalProvider, remote?: FakeRemoteProvider, name?: string): Promise<WidgetPeer> => {
    const peer = await WidgetPeer.create(name, { widgets: [definition] });
    peer.core.setAssetStorageConfig({ providers: [local, ...(remote ? [remote] : [])].map(provider => ({ create: () => provider })) });
    peers.push(peer);
    return peer;
  };

  const put = (page: WidgetPage, blob: Blob): Promise<{ id: string }> => page.request('upmade/assets/put', { blob: { $blob: 0 } }, blob);

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['queueMicrotask', 'nextTick'] });
    restoreClone = useSameRealmClone();
  });

  afterEach(() => {
    peers.splice(0).forEach(peer => {
      peer.core.widgetManager.disconnect();
      peer.core.assetResolver.destroy();
      peer.close();
    });
    restoreClone();
    jest.useRealTimers();
  });

  it('stores files with those of the board', async () => {
    const local = new FakeLocalProvider();
    const peer = await createPeer(local);
    const page = await WidgetPage.openReady(peer.add());

    const { id } = await put(page, png('photo'));
    expect(local.meta.get(id)).toMatchObject({ kind: 'image', mimeType: 'image/png', size: 5 });
    const { id: other } = await put(page, new Blob(['?']));
    expect(local.meta.get(other)).toMatchObject({ kind: 'file', mimeType: 'application/octet-stream' });
    expect((await page.request('upmade/assets/get', { id })).blob.size).toBe(5);
  });

  it('gives out only files of the widget: stored by it, in its data or in the input of an action', async () => {
    const local = new FakeLocalProvider();
    const peer = await createPeer(local);
    for (const id of ['in-data', 'in-input', 'of-someone-else']) {
      await local.put(png(id), { id, mimeType: 'image/png' });
    }
    const object = peer.add({ data: { photo: { $asset: 'in-data' } } });
    const page = await WidgetPage.openReady(object);
    const get = (id: unknown): Promise<unknown> => page.request('upmade/assets/get', { id });

    await expect(get('in-data')).resolves.toEqual({ blob: expect.any(Blob) });
    await expect(get('of-someone-else')).rejects.toMatchObject({ code: 'not-found' });
    await expect(get(undefined)).rejects.toMatchObject({ code: 'not-found' });

    await expect(get('in-input')).rejects.toMatchObject({ code: 'not-found' });
    await object.session.callAction('add', { photo: { $asset: 'in-input' } });
    await expect(get('in-input')).resolves.toEqual({ blob: expect.any(Blob) });

    await page.request('upmade/data/update', { patches: [{ photo: null }] });
    await expect(get('in-data')).rejects.toMatchObject({ code: 'not-found' });
  });

  it.each(['../me', 'a/b', 'a?b', 'a#b', '..', '%2e%2e', 'a b', '', 'x'.repeat(129)])('does not ask the storage for the id "%s"', async id => {
    const local = new FakeLocalProvider();
    const peer = await createPeer(local, new FakeRemoteProvider());
    const page = await WidgetPage.openReady(peer.add({ data: { photo: { $asset: id } } }));
    const fetchBlob = jest.spyOn(peer.core.assetResolver, 'fetchBlob');

    await expect(page.request('upmade/assets/get', { id })).rejects.toMatchObject({ code: 'not-found' });
    expect(fetchBlob).not.toHaveBeenCalled();
  });

  it('stores as many files as a person adds at once, but not any number', async () => {
    const peer = await createPeer(new FakeLocalProvider());
    const page = await WidgetPage.openReady(peer.add());
    const add = (count: number): Promise<unknown> => Promise.all(Array.from({ length: count }, () => put(page, png('photo'))));

    await add(300);
    await expect(add(1)).rejects.toMatchObject({ code: 'too-large' });
    jest.advanceTimersByTime(60_000);
    await expect(add(1)).resolves.toBeDefined();

    const large = Object.defineProperty(png('photo'), 'size', { value: 30_000_000 });
    await Promise.all(Array.from({ length: 66 }, () => put(page, large)));
    await expect(put(page, large)).rejects.toMatchObject({ code: 'too-large' });
  });

  it('says so when a file is missing', async () => {
    const peer = await createPeer(new FakeLocalProvider());
    const page = await WidgetPage.openReady(peer.add({ data: { photo: { $asset: 'lost' } } }));

    await expect(page.request('upmade/assets/get', { id: 'lost' })).rejects.toMatchObject({ code: 'not-found', message: 'There is no file "lost".' });
  });

  it('waits for a file that a colleague is still uploading', async () => {
    const remote = new FakeRemoteProvider();
    const stored = new Map<string, Blob>();
    remote.put.mockImplementation(async (blob, metadata) => {
      stored.set(metadata.id!, blob);
      return { id: metadata.id!, kind: 'image', mimeType: 'image/png', size: blob.size, createdAt: 0 };
    });
    remote.fetch.mockImplementation(async id => stored.get(id) ?? Promise.reject(new AssetRequestError('404 Not Found', 404)));
    const [anna, ben] = [await createPeer(new FakeLocalProvider(), remote, 'anna'), await createPeer(new FakeLocalProvider(), remote, 'ben')];
    const object = anna.add();
    const mine = await WidgetPage.openReady(object);
    sync(anna, ben);
    const theirs = await WidgetPage.openReady(ben.widget(object.id)!);

    const { id } = await put(mine, png('photo'));
    await mine.request('upmade/data/update', { patches: [{ photo: { $asset: id } }] });
    sync(anna, ben);
    const loaded = theirs.request('upmade/assets/get', { id });
    await settle();
    expect(remote.fetch).toHaveBeenCalledTimes(1);

    await jest.advanceTimersByTimeAsync(1_000);
    expect((await loaded).blob.size).toBe(5);
  });

  it.each([
    ['the server does not have it', new AssetRequestError('404 Not Found', 404), 'not-found'],
    ['the server can not be reached', new TypeError('Failed to fetch'), 'failed'],
  ])('gives up after half a minute if %s', async (_why, error, code) => {
    const remote = new FakeRemoteProvider();
    remote.fetch.mockRejectedValue(error);
    const peer = await createPeer(new FakeLocalProvider(), remote);
    const page = await WidgetPage.openReady(peer.add({ data: { photo: { $asset: 'lost' } } }));

    const loaded = expect(page.request('upmade/assets/get', { id: 'lost' })).rejects.toMatchObject({ code });
    await jest.advanceTimersByTimeAsync(30_000);
    await loaded;
  });

  it('stops looking for a file when the widget is removed', async () => {
    const remote = new FakeRemoteProvider();
    remote.fetch.mockRejectedValue(new TypeError('Failed to fetch'));
    const peer = await createPeer(new FakeLocalProvider(), remote);
    const object = peer.add({ data: { photo: { $asset: 'lost' } } });
    const page = await WidgetPage.openReady(object);
    void page.request('upmade/assets/get', { id: 'lost' });
    await settle();

    peer.core.removeObject(object);
    peer.core.widgetManager.update();
    await jest.advanceTimersByTimeAsync(30_000);
    expect(remote.fetch.mock.calls.length).toBeLessThanOrEqual(2);
  });
});
