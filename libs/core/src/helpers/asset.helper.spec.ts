import { UpmadeAssetHelper } from './asset.helper';

describe('UpmadeAssetHelper', () => {
  it.each([
    ['image/svg+xml', 'image'],
    ['video/mp4', 'video'],
    ['audio/ogg', 'audio'],
    ['application/pdf', 'file'],
    ['', 'file'],
  ])('knows the kind of "%s"', (mimeType, kind) => {
    expect(UpmadeAssetHelper.getKind(mimeType)).toBe(kind);
  });

  it('finds the references in data at any depth, each once', () => {
    const data = {
      cover: { $asset: 'a' },
      pages: { p1: { elements: [{ image: { $asset: 'b' } }, { image: { $asset: 'a' } }] } },
      text: '{"$asset":"c"}',
      wrong: [{ $asset: 1 }, { $asset: '' }, null],
    };

    expect([...UpmadeAssetHelper.collectReferences(data)]).toEqual(['a', 'b']);
    expect(UpmadeAssetHelper.collectReferences(undefined).size).toBe(0);
  });
});
