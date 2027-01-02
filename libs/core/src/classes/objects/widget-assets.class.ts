import { UpmadeAssetHelper } from '../../helpers/asset.helper';
import type { UpmadeCore } from '../core/core.class';
import { AssetNotFoundError } from '../providers/assets/asset-resolver.class';
import { UpmadeWidgetError } from './widget-error.class';

/** How long to wait for a file that a colleague may still be uploading. */
const MAX_WAIT = 30_000;
const FIRST_DELAY = 250;
const MAX_DELAY = 8_000;

/** What the ids of stored files look like. Others could lead to another address of the server. */
const ID = /^[\w-][\w.-]{0,127}$/;

/** A widget can't fill the storage by itself: more files or bytes than this within the time, in milliseconds, are refused. */
const MAX_STORED_FILES = 300;
const MAX_STORED_BYTES = 2_000_000_000;
const STORE_TIME = 60_000;

/** The stored files of one widget. They are kept where the board keeps its images. */
export class UpmadeWidgetAssets {
  /** Files the widget may read before its data refers to them. */
  private readonly _granted = new Set<string>();
  /** The references in the data that was searched last. Data is replaced by every change, so it is only searched once. */
  private _references: { data: object; ids: Set<string> } | null = null;
  /** The files it has stored in the last minute. */
  private _stored: { time: number; size: number }[] = [];

  constructor(
    private readonly _core: UpmadeCore,
    /** The data as the widget knows it. */
    private readonly _getData: () => object | null,
  ) {}

  /** Stores a file and returns its id. */
  async put(blob: Blob): Promise<string> {
    this.countStored(blob.size);
    await this._core.initializeAssetStorage();
    const mimeType = blob.type || 'application/octet-stream';
    const { id } = await this._core.assetResolver.put(blob, { mimeType, kind: UpmadeAssetHelper.getKind(mimeType) });
    this._granted.add(id);
    return id;
  }

  /** Lets the widget read the files that this value refers to, such as the input of an action. */
  grant(value: unknown): void {
    UpmadeAssetHelper.collectReferences(value).forEach(id => this._granted.add(id));
  }

  /**
   * Loads a file the widget has stored or refers to. A file of a colleague may reach the server after the data that
   * refers to it, so one that isn't there is tried again for a while.
   */
  async get(id: string, signal: AbortSignal): Promise<Blob> {
    const notFound = new UpmadeWidgetError({ code: 'not-found', message: `There is no file "${id}".` });
    if (!this.mayRead(id)) {
      throw notFound;
    }
    await this._core.initializeAssetStorage();
    const { assetResolver } = this._core;
    const start = performance.now();
    for (let delay = FIRST_DELAY; ; delay = Math.min(2 * delay, MAX_DELAY)) {
      try {
        return await assetResolver.fetchBlob(id);
      } catch (error) {
        signal.throwIfAborted();
        if (!assetResolver.hasRemoteProvider || performance.now() - start + delay > MAX_WAIT) {
          throw error instanceof AssetNotFoundError ? notFound : new UpmadeWidgetError({ code: 'failed', message: `The file "${id}" could not be loaded.` });
        }
      }
      await new Promise(resolve => setTimeout(resolve, delay));
      signal.throwIfAborted();
    }
  }

  private countStored(size: number): void {
    const now = performance.now();
    this._stored = this._stored.filter(({ time }) => now - time < STORE_TIME);
    const bytes = this._stored.reduce((sum, file) => sum + file.size, size);
    if (this._stored.length >= MAX_STORED_FILES || bytes > MAX_STORED_BYTES) {
      throw new UpmadeWidgetError({
        code: 'too-large',
        message: `A widget can store at most ${MAX_STORED_FILES} files and ${MAX_STORED_BYTES} bytes in ${STORE_TIME / 1000} seconds.`,
      });
    }
    this._stored.push({ time: now, size });
  }

  private mayRead(id: string): boolean {
    if (!ID.test(id)) {
      return false;
    }
    if (this._granted.has(id)) {
      return true;
    }
    const data = this._getData();
    if (data && this._references?.data !== data) {
      this._references = { data, ids: UpmadeAssetHelper.collectReferences(data) };
    }
    return data !== null && this._references!.ids.has(id);
  }
}
