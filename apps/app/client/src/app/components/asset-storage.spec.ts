import { AssetProviderFactory, IAssetStorageProvider, IndexedDBAssetProvider } from '@upmade/angular-editor';
import { createAssetStorageConfig } from './asset-storage';

const origin = 'https://app.example';

function remoteProvider(isGuest: boolean): IAssetStorageProvider {
  const remote = createAssetStorageConfig(isGuest, origin).providers[1] as AssetProviderFactory;
  return remote.create();
}

describe('createAssetStorageConfig', () => {
  it('keeps images in this browser first', () => {
    expect(createAssetStorageConfig(false, origin).providers[0]).toBe(IndexedDBAssetProvider);
  });

  it('loads every asset through the API, whoever uploaded it', async () => {
    await expect(remoteProvider(false).resolve('asset-1')).resolves.toBe(
      'https://app.example/api/assets/asset-1?ngsw-bypass=true',
    );
  });

  it('uploads the images of signed-in users', () => {
    expect(remoteProvider(false).canUpload).toBe(true);
  });

  it('never uploads for guests, who still load the images of shared workspaces', async () => {
    const provider = remoteProvider(true);

    expect(provider.canUpload).toBe(false);
    await expect(provider.resolve('asset-1')).resolves.toBe(
      'https://app.example/api/assets/asset-1?ngsw-bypass=true',
    );
  });
});
