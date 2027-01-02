import { JpegEmbedder, PngEmbedder, type PDFContext, type PDFRef } from '@cantoo/pdf-lib';
import { fitInto, type Size } from '../layout';
import { loadImage } from '../load-image';
import type { DocumentImage } from '../types';

export interface EmbeddedImage extends Size {
  ref: PDFRef;
}

/** Sharp enough for print. */
const PIXELS_PER_MM = 300 / 25.4;
/** The largest canvas that all browsers support. */
const MAX_PIXELS = 4096 * 4096;

/**
 * Adds an image to the PDF, or returns null if the browser can't read it. PNG and JPEG files go in as they are;
 * everything else is drawn on a canvas first, sharp enough for the largest of its `uses`.
 */
export async function embedImage(
  context: PDFContext,
  image: Blob,
  uses: readonly DocumentImage[],
): Promise<EmbeddedImage | null> {
  let embedder = await embedAsIs(image);
  if (!embedder) {
    const redrawn = await redraw(image, uses);
    embedder = redrawn && (await embedAsIs(redrawn));
  }
  return embedder && { ref: await embedder.embedIntoContext(context), width: embedder.width, height: embedder.height };
}

async function embedAsIs(image: Blob): Promise<JpegEmbedder | PngEmbedder | null> {
  const bytes = new Uint8Array(await image.arrayBuffer());
  try {
    if (bytes[0] === 0x89 && bytes[1] === 0x50) {
      return await PngEmbedder.for(bytes);
    }
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && readOrientation(bytes) === 1) {
      const jpeg = await JpegEmbedder.for(bytes);
      // Viewers and browsers disagree about the colours of CMYK files.
      return String(jpeg.colorSpace) === 'DeviceCMYK' ? null : jpeg;
    }
  } catch {
    // A damaged file or a variant that the library can't read, but the browser may.
  }
  return null;
}

/** How a camera was held, from the Exif data of a JPEG file. 1 is upright; PDF viewers ignore all other values. */
export function readOrientation(jpeg: Uint8Array): number {
  const view = new DataView(jpeg.buffer, jpeg.byteOffset, jpeg.byteLength);
  let position = 2;
  while (position + 4 <= view.byteLength) {
    const marker = view.getUint16(position);
    const length = view.getUint16(position + 2);
    const isExif = marker === 0xffe1 && length >= 16 && view.getUint32(position + 4) === 0x45786966;
    if (isExif) {
      return readExifOrientation(new DataView(jpeg.buffer, jpeg.byteOffset + position + 10, length - 8));
    }
    if (marker === 0xffda || marker < 0xff00) {
      break;
    }
    position += 2 + length;
  }
  return 1;
}

function readExifOrientation(tiff: DataView): number {
  const littleEndian = tiff.getUint16(0) === 0x4949;
  const directory = tiff.getUint32(4, littleEndian);
  const entries = tiff.getUint16(directory, littleEndian);
  for (let entry = directory + 2; entry < directory + 2 + entries * 12; entry += 12) {
    if (tiff.getUint16(entry, littleEndian) === 0x0112) {
      return tiff.getUint16(entry + 8, littleEndian);
    }
  }
  return 1;
}

async function redraw(image: Blob, uses: readonly DocumentImage[]): Promise<Blob | null> {
  const url = URL.createObjectURL(image);
  try {
    const source = await loadImage(url).catch(() => null);
    if (!source) {
      return null;
    }
    const isVector = image.type === 'image/svg+xml';
    const natural = { width: source.naturalWidth || 300, height: source.naturalHeight || 150 };
    const drawnWidth = Math.max(...uses.map(use => fitInto(natural, use, use.fit).width));
    const wanted = (drawnWidth * PIXELS_PER_MM) / natural.width;
    const largest = Math.sqrt(MAX_PIXELS / (natural.width * natural.height));
    const scale = Math.min(wanted, largest, isVector ? Infinity : 1);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(natural.width * scale));
    canvas.height = Math.max(1, Math.round(natural.height * scale));
    const canvasContext = canvas.getContext('2d')!;
    canvasContext.imageSmoothingQuality = 'high';
    canvasContext.drawImage(source, 0, 0, canvas.width, canvas.height);
    const type = isVector || hasTransparency(canvasContext) ? 'image/png' : 'image/jpeg';
    return await new Promise(resolve => canvas.toBlob(resolve, type, 0.92));
  } finally {
    URL.revokeObjectURL(url);
  }
}

function hasTransparency(canvasContext: CanvasRenderingContext2D): boolean {
  const { data } = canvasContext.getImageData(0, 0, canvasContext.canvas.width, canvasContext.canvas.height);
  for (let alpha = 3; alpha < data.length; alpha += 4) {
    if (data[alpha] !== 255) {
      return true;
    }
  }
  return false;
}
