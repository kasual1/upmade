import { PX_PER_MM, PX_PER_PT, type Size } from './layout';

const NAMESPACE = 'http://www.w3.org/2000/svg';
const UNITS: { [unit: string]: number } = {
  '': 1,
  px: 1,
  pt: PX_PER_PT,
  mm: PX_PER_MM,
  cm: PX_PER_MM * 10,
  in: 96,
};
/** What browsers use if the markup doesn't say. */
const DEFAULT_SIZE: Size = { width: 300, height: 150 };

/**
 * Turns SVG markup into a file with a fixed size in pixels. Adds the namespace if it is missing, and the size from
 * the `viewBox`, because not all browsers can draw an SVG file without one on a canvas.
 */
export function createSvgFile(markup: string): { file: Blob; size: Size } {
  let root = parse(markup);
  if (root.localName === 'svg' && root.namespaceURI !== NAMESPACE) {
    root = parse(markup.replace(/<svg\b/, `<svg xmlns="${NAMESPACE}"`));
  }
  if (root.localName !== 'svg' || root.namespaceURI !== NAMESPACE) {
    throw new Error('The markup is not a valid SVG image.');
  }
  refuseExternalFiles(root);
  const size = readSize(root);
  root.setAttribute('width', String(size.width));
  root.setAttribute('height', String(size.height));
  const file = new Blob([new XMLSerializer().serializeToString(root)], { type: 'image/svg+xml' });
  return { file, size };
}

function parse(markup: string): Element {
  const parsed = new DOMParser().parseFromString(markup.trim(), 'image/svg+xml');
  const error = parsed.querySelector('parsererror');
  if (error) {
    throw new Error(`The markup is not a valid SVG image: ${error.textContent}`);
  }
  return parsed.documentElement;
}

/** Browsers don't load other files for an image. A link on a part of it does no harm. */
function refuseExternalFiles(root: Element): void {
  for (const element of root.querySelectorAll('*')) {
    for (const { localName, value } of element.attributes) {
      if (localName === 'href' && element.localName !== 'a' && !/^\s*(?:#|data:)/i.test(value)) {
        throw new Error(
          `The SVG image refers to another file, "${value.slice(0, 100)}", which can't be loaded. Draw it in the SVG itself or embed it as a data: URL.`,
        );
      }
    }
  }
}

function readSize(root: Element): Size {
  const [, , boxWidth, boxHeight] = (root.getAttribute('viewBox') ?? '')
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  const box = boxWidth > 0 && boxHeight > 0 ? { width: boxWidth, height: boxHeight } : DEFAULT_SIZE;
  const width = readLength(root.getAttribute('width'));
  const height = readLength(root.getAttribute('height'));
  return {
    width: width ?? (height ? (height * box.width) / box.height : box.width),
    height: height ?? (width ? (width * box.height) / box.width : box.height),
  };
}

function readLength(value: string | null): number | null {
  const [, number, unit] = /^\s*([\d.]+)\s*([a-z]*)\s*$/i.exec(value ?? '') ?? [];
  const pixels = Number(number) * UNITS[unit?.toLowerCase()];
  return pixels > 0 ? pixels : null;
}
