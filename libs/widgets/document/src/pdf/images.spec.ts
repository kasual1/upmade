import { PDFContext } from '@cantoo/pdf-lib';
import { embedImage, readOrientation } from './images';

/** The start of a JPEG file, with an Exif block if it has an orientation. */
function jpeg(orientation?: number, littleEndian = false): Uint8Array<ArrayBuffer> {
  const exif = new DataView(new ArrayBuffer(36));
  exif.setUint16(0, 0xffe1);
  exif.setUint16(2, 34);
  exif.setUint32(4, 0x45786966);
  exif.setUint16(10, littleEndian ? 0x4949 : 0x4d4d);
  exif.setUint16(12, 42, littleEndian);
  exif.setUint32(14, 8, littleEndian);
  exif.setUint16(18, 1, littleEndian);
  exif.setUint16(20, 0x0112, littleEndian);
  exif.setUint16(22, 3, littleEndian);
  exif.setUint32(24, 1, littleEndian);
  exif.setUint16(28, orientation ?? 1, littleEndian);
  const jfif = [0xff, 0xe0, 0, 4, 0, 0];
  const frame = [0xff, 0xc0, 0, 17, 8, 0, 20, 0, 40, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1];
  return new Uint8Array([
    ...[0xff, 0xd8],
    ...jfif,
    ...(orientation ? new Uint8Array(exif.buffer) : []),
    ...frame,
    ...[0xff, 0xda, 0, 2],
  ]);
}

describe('readOrientation', () => {
  it('reads both byte orders', () => {
    expect(readOrientation(jpeg(6))).toBe(6);
    expect(readOrientation(jpeg(3, true))).toBe(3);
  });

  it('takes a file without Exif data as upright', () => {
    expect(readOrientation(jpeg())).toBe(1);
  });
});

it('embeds an upright JPEG file as it is', async () => {
  const context = PDFContext.create();
  const image = await embedImage(context, new Blob([jpeg(1)]), []);
  expect(image).toMatchObject({ width: 40, height: 20 });
});
