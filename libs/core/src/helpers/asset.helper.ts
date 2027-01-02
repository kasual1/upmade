import type { UpmadeAssetKind } from '../interfaces/asset.interface';

/** The key of a reference to a stored file in the data of a widget: `{ $asset: 'id' }`. */
const REFERENCE_KEY = '$asset';

/** Pure static utilities for stored files. */
export class UpmadeAssetHelper {
  /**
   * The kind of a file by its MIME type.
   *
   * @example
   * UpmadeAssetHelper.getKind('image/png'); // 'image'
   * UpmadeAssetHelper.getKind('application/pdf'); // 'file'
   */
  static getKind(mimeType: string): UpmadeAssetKind {
    const [type] = mimeType.split('/');
    return type === 'image' || type === 'video' || type === 'audio' ? type : 'file';
  }

  /**
   * The ids of all files that the data of a widget refers to.
   *
   * @example
   * UpmadeAssetHelper.collectReferences({ photo: { $asset: 'a1b2' } }); // Set { 'a1b2' }
   */
  static collectReferences(data: unknown): Set<string> {
    const ids = new Set<string>();
    const visit = (value: unknown): void => {
      if (typeof value !== 'object' || value === null) {
        return;
      }
      if (Object.hasOwn(value, REFERENCE_KEY)) {
        const id = (value as Record<string, unknown>)[REFERENCE_KEY];
        if (typeof id === 'string' && id.length > 0) {
          ids.add(id);
        }
      }
      Object.values(value).forEach(visit);
    };
    visit(data);
    return ids;
  }
}
