import type { UpmadeWidgetClient } from '@upmade/widget/client';
import type { Size } from './layout';
import { loadImage } from './load-image';
import { createSvgFile } from './svg';
import type { DocumentData, DocumentTypes } from './types';

type Asset = { $asset: string };

/** Stores images with the board and loads each of them once. */
export class ImageLibrary {
  private readonly urls = new Map<string, Promise<string>>();

  constructor(private readonly assets: UpmadeWidgetClient<DocumentTypes>['assets']) {}

  /** An address for `<img>`. Rejects if the browser can't show the image; the next call tries again. */
  load({ $asset }: Asset): Promise<string> {
    let url = this.urls.get($asset);
    if (!url) {
      url = this.read($asset);
      this.urls.set($asset, url);
      url.catch(() => this.urls.delete($asset));
    }
    return url;
  }

  /** The ids of the images in a document that can't be shown. */
  async findMissing(data: DocumentData): Promise<Set<string>> {
    const ids = new Set(
      Object.values(data.pages)
        .flatMap(page => Object.values(page.elements))
        .flatMap(element => (element.kind === 'image' ? [element.image.$asset] : [])),
    );
    const results = await Promise.allSettled([...ids].map($asset => this.load({ $asset })));
    return new Set([...ids].filter((_, index) => results[index].status === 'rejected'));
  }

  /** Stores a file. Rejects if the browser can't show it as an image. */
  async add(file: Blob): Promise<{ image: Asset; size: Size }> {
    return file.type === 'image/svg+xml' ? this.addSvg(await file.text()) : this.store(file);
  }

  addSvg(markup: string): Promise<{ image: Asset; size: Size }> {
    return this.store(createSvgFile(markup).file);
  }

  async getSize(image: Asset): Promise<Size> {
    return readImageSize(await this.load(image));
  }

  private async read($asset: string): Promise<string> {
    const url = URL.createObjectURL(await this.assets.get({ $asset }));
    try {
      await loadImage(url);
    } catch (error) {
      URL.revokeObjectURL(url);
      throw error;
    }
    return url;
  }

  private async store(image: Blob): Promise<{ image: Asset; size: Size }> {
    const url = URL.createObjectURL(image);
    const size = await readImageSize(url);
    const asset = await this.assets.put(image);
    this.urls.set(asset.$asset, Promise.resolve(url));
    return { image: asset, size };
  }
}

/** In pixels. */
async function readImageSize(url: string): Promise<Size> {
  const { naturalWidth, naturalHeight } = await loadImage(url);
  return { width: naturalWidth, height: naturalHeight };
}
