import { AssetRequestError, getAssetRequestRetryPolicy } from './asset-request-error.class';
import { HttpAssetProvider } from './http-asset-provider.class';

const png = () => new Blob(['png-bytes'], { type: 'image/png' });

// Plain objects rather than `new Response(...)`: the test environment's Response (Stencil's mock-doc)
// reports `ok: true` whatever the status.
function jsonResponse(body: unknown, status = 201): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: '',
    headers: new Headers({ 'content-type': 'application/json' }),
    json: async () => body,
  } as unknown as Response;
}

function errorResponse(status: number, statusText: string): Response {
  return { ok: false, status, statusText, headers: new Headers() } as unknown as Response;
}

describe('HttpAssetProvider', () => {
  let fetchMock: jest.SpiedFunction<typeof fetch>;

  beforeEach(() => {
    fetchMock = jest.spyOn(globalThis, 'fetch');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('uploads the file and metadata as multipart form data', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ id: 'a1', url: 'https://cdn.example/a1' }));
    const provider = new HttpAssetProvider({
      uploadUrl: () => 'https://api.example/assets',
      resolveUrl: id => `https://api.example/assets/${id}`,
      quiet: true,
    });

    const asset = await provider.put(png(), { id: 'a1', mimeType: 'image/png', kind: 'image' });

    expect(provider.canUpload).toBe(true);
    expect(asset).toEqual(expect.objectContaining({ id: 'a1', mimeType: 'image/png', kind: 'image' }));
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.example/assets');
    expect(init?.method).toBe('POST');
    const form = init?.body as FormData;
    expect(JSON.parse(form.get('metadata') as string)).toEqual(expect.objectContaining({ id: 'a1' }));
    expect(form.get('file')).toBeInstanceOf(Blob);
  });

  it('is read-only without an uploadUrl', async () => {
    const provider = new HttpAssetProvider({ resolveUrl: id => `https://api.example/assets/${id}`, quiet: true });

    expect(provider.canUpload).toBe(false);
    await expect(provider.put(png(), { id: 'a1', mimeType: 'image/png' })).rejects.toThrow('no uploadUrl');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('reports the HTTP status of a failed upload', async () => {
    fetchMock.mockResolvedValue(errorResponse(401, 'Unauthorized'));
    const provider = new HttpAssetProvider({
      uploadUrl: () => 'https://api.example/assets',
      resolveUrl: id => `https://api.example/assets/${id}`,
      quiet: true,
    });

    const error = await provider.put(png(), { id: 'a1', mimeType: 'image/png' }).catch(e => e);

    expect(error).toBeInstanceOf(AssetRequestError);
    expect(error.status).toBe(401);
  });

  it('reports the HTTP status of a failed fetch', async () => {
    fetchMock.mockResolvedValue(errorResponse(404, 'Not Found'));
    const provider = new HttpAssetProvider({ resolveUrl: id => `https://api.example/assets/${id}`, quiet: true });

    const error = await provider.fetch('a1').catch(e => e);

    expect(fetchMock).toHaveBeenCalledWith('https://api.example/assets/a1', { headers: {} });
    expect(error).toBeInstanceOf(AssetRequestError);
    expect(error.status).toBe(404);
  });
});

describe('getAssetRequestRetryPolicy', () => {
  it.each([
    [new TypeError('Failed to fetch'), 'retry'],
    [new AssetRequestError('x', 500), 'retry'],
    [new AssetRequestError('x', 503), 'retry'],
    [new AssetRequestError('x', 408), 'retry'],
    [new AssetRequestError('x', 429), 'retry'],
    // XHR and opaque responses report network failures as status 0.
    [new AssetRequestError('x', 0), 'retry'],
    [Object.assign(new Error('xhr failed'), { status: 0 }), 'retry'],
    [new AssetRequestError('x', 422), 'never'],
    [new AssetRequestError('x', 401), 'later'],
    [new AssetRequestError('x', 403), 'later'],
    [new AssetRequestError('x', 404), 'later'],
    [new AssetRequestError('x', 409), 'later'],
    [new AssetRequestError('x', 400), 'never'],
    [new AssetRequestError('x', 413), 'never'],
    [new AssetRequestError('x', 415), 'never'],
    [Object.assign(new Error('custom transport'), { status: 413 }), 'never'],
    [undefined, 'retry'],
  ])('classifies %p as %s', (error, policy) => {
    expect(getAssetRequestRetryPolicy(error)).toBe(policy);
  });
});
