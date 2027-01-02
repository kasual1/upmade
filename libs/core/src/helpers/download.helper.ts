/** Characters that file systems don't allow in names, and those that change the direction of text, which can hide an extension. */
const FORBIDDEN = /[\\/:*?"<>|\p{Cc}\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]+/gu;

/** File systems allow 255 bytes, and most characters take up to three. */
const MAX_LENGTH = 80;

/** How long a browser may take to read a file after the download has started. */
const READ_TIME = 60_000;

/** Files that the person downloads. */
export class UpmadeDownloadHelper {
  /**
   * A name that every file system accepts. One that is too long is cut, but keeps its extension.
   *
   * @example
   * UpmadeDownloadHelper.toFileName('Trip: 1/2.pdf'); // 'Trip- 1-2.pdf'
   */
  static toFileName(name: string): string {
    // Windows drops dots and spaces at the end. A dot at the start hides a file.
    const allowed = name.replace(FORBIDDEN, '-').replace(/[.\s]+$/, '');
    const extension = /\.[^.\s]{1,10}$/.exec(allowed)?.[0] ?? '';
    const stem = Array.from(allowed.slice(0, allowed.length - extension.length).replace(/^[.\s]+/, ''))
      .slice(0, MAX_LENGTH)
      .join('')
      .replace(/[.\s]+$/, '');
    return `${stem || 'file'}${extension}`;
  }

  /** Downloads a file under its name, or a similar one that is allowed. */
  static save(blob: Blob, name: string): void {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.download = UpmadeDownloadHelper.toFileName(name);
    link.href = url;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), READ_TIME);
  }
}
