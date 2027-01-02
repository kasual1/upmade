import type { UpmadeWidgetClient } from '@upmade/widget/client';
import type { Size } from './layout';
import { loadImage } from './load-image';
import { createSvgFile } from './svg';
import type { DocumentTypes } from './types';

type Asset = { $asset: string };

/** Stores images with the board and loads each of them once. */
export class ImageLibrary {
  private readonly urls = new Map<string, Promise<string>>();

  constructor(private readonly assets: UpmadeWidgetClient<DocumentTypes>['assets']) {}

  /** An address for `<img>`. Rejects if the image isn't there; the next call tries again. */
  load({ $asset }: Asset): Promise<string> {
    let url = this.urls.get($asset);
    if (!url) {
      url = this.assets.get({ $asset }).then(file => URL.createObjectURL(file));
      this.urls.set($asset, url);
      url.catch(() => this.urls.delete($asset));
    }
    return url;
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
