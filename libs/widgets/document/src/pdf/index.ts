import {
  PDFCatalog,
  PDFContext,
  PDFHexString,
  PDFOperatorNames as Ops,
  PDFPageLeaf,
  PDFPageTree,
  PDFStreamWriter,
  PDFString,
  PrintScaling,
  type PDFRef,
} from '@cantoo/pdf-lib';
import { sortByOrder } from '@upmade/widget/client';
import { fontOf } from '../fonts';
import { fitInto, PT_PER_MM, type Rect } from '../layout';
import type { TextRun } from '../measure';
import {
  DEFAULT_LINE_COLOR,
  DEFAULT_STROKE_WIDTH,
  TEXT_DEFAULTS,
  type DocumentData,
  type DocumentElement,
  type DocumentFont,
  type DocumentImage,
  type DocumentPage,
  type DocumentRect,
  type DocumentText,
} from '../types';
import { embedImage, type EmbeddedImage } from './images';
import { Surface } from './surface';
import { drawRuns, PdfFonts } from './text';

export interface PdfSource {
  title: string;
  /** Language of the text, such as `de`, for screen readers. */
  language?: string;
  data: DocumentData;
  /** Where the browser put each line, from `measureTexts`. Texts that aren't in here are left out. */
  lines: ReadonlyMap<DocumentText, readonly TextRun[]>;
  /** Loads a font as a TTF file. */
  loadFont(font: DocumentFont): Promise<Uint8Array>;
  /** Loads an image by its asset id. */
  loadImage(asset: string): Promise<Blob | null>;
  signal?: AbortSignal;
}

export interface Pdf {
  file: Blob;
  /** Asset ids of images that could not be loaded or read, and are therefore left out. */
  missingImages: string[];
}

/** Creates the PDF. Needs a browser only for images that are neither PNG nor upright JPEG files. */
export async function createPdf(source: PdfSource): Promise<Pdf> {
  const context = PDFContext.create();
  const pageTree = PDFPageTree.withContext(context);
  const pageTreeRef = context.register(pageTree);
  const catalog = PDFCatalog.withContextAndPages(context, pageTreeRef);
  context.trailerInfo.Root = context.register(catalog);
  context.trailerInfo.Info = context.register(
    context.obj({
      Title: PDFHexString.fromText(source.title),
      Creator: PDFString.of('Upmade'),
      CreationDate: PDFString.fromDate(new Date()),
    }),
  );
  if (source.language) {
    catalog.set(context.obj('Lang'), PDFString.of(source.language));
  }
  const preferences = catalog.getOrCreateViewerPreferences();
  preferences.setDisplayDocTitle(true);
  // Without this, print dialogs shrink the page to fit, and labels no longer meet their sheet.
  preferences.setPrintScaling(PrintScaling.None);

  const pages = sortByOrder(source.data.pages).map(([, page]) => page);
  const fonts = new PdfFonts(context, font => source.loadFont(font));
  const images = await embedImages(context, pages, source);
  for (const page of pages) {
    source.signal?.throwIfAborted();
    pageTree.pushLeafNode(await drawPage(context, pageTreeRef, page, fonts, images, source));
  }
  await fonts.finish();
  const bytes = await PDFStreamWriter.forContext(context, Infinity).serializeToBuffer();
  return {
    file: new Blob([bytes], { type: 'application/pdf' }),
    missingImages: [...images].filter(([, image]) => !image).map(([asset]) => asset),
  };
}

type EmbeddedImages = ReadonlyMap<string, EmbeddedImage | null>;

async function embedImages(
  context: PDFContext,
  pages: readonly DocumentPage[],
  { loadImage, signal }: PdfSource,
): Promise<EmbeddedImages> {
  const uses = new Map<string, DocumentImage[]>();
  for (const element of pages.flatMap(page => Object.values(page.elements))) {
    if (element.kind === 'image') {
      const asset = element.image.$asset;
      uses.set(asset, [...(uses.get(asset) ?? []), element]);
    }
  }
  const images = new Map<string, EmbeddedImage | null>();
  for (const [asset, elements] of uses) {
    signal?.throwIfAborted();
    const image = await loadImage(asset);
    images.set(asset, image && (await embedImage(context, image, elements)));
  }
  return images;
}

async function drawPage(
  context: PDFContext,
  parent: PDFRef,
  page: DocumentPage,
  fonts: PdfFonts,
  images: EmbeddedImages,
  source: PdfSource,
): Promise<PDFRef> {
  const width = page.width * PT_PER_MM;
  const height = page.height * PT_PER_MM;
  const surface = new Surface(context);
  if (page.background) {
    surface.setColor(Ops.NonStrokingColorRgb, page.background);
    surface.push(Ops.AppendRectangle, 0, 0, width, height);
    surface.push(Ops.FillNonZero);
  }
  for (const [, element] of sortByOrder(page.elements)) {
    const opacity = element.opacity ?? 1;
    if (opacity <= 0) {
      continue;
    }
    surface.push(Ops.PushGraphicsState);
    surface.moveInto(
      {
        x: element.x * PT_PER_MM,
        y: (page.height - element.y - element.height) * PT_PER_MM,
        width: element.width * PT_PER_MM,
        height: element.height * PT_PER_MM,
      },
      element.kind === 'line' ? 0 : (element.rotation ?? 0),
    );
    if (opacity < 1) {
      const layer = new Surface(context);
      await drawElement(layer, element, fonts, images, source);
      surface.drawLayer(layer, opacity);
    } else {
      await drawElement(surface, element, fonts, images, source);
    }
    surface.push(Ops.PopGraphicsState);
  }
  const leaf = PDFPageLeaf.withContextAndParent(context, parent);
  leaf.set(context.obj('MediaBox'), context.obj([0, 0, width, height]));
  leaf.set(context.obj('Resources'), surface.resources);
  leaf.set(context.obj('Contents'), context.register(context.contentStream(surface.operators)));
  return context.register(leaf);
}

/** Draws an element with the origin at the lower left corner of its box. */
async function drawElement(
  surface: Surface,
  element: DocumentElement,
  fonts: PdfFonts,
  images: EmbeddedImages,
  { lines }: PdfSource,
): Promise<void> {
  const box = { x: 0, y: 0, width: element.width * PT_PER_MM, height: element.height * PT_PER_MM };
  switch (element.kind) {
    case 'rect':
      drawBox(surface, element, box);
      break;
    case 'line':
      surface.setColor(Ops.StrokingColorRgb, element.stroke ?? DEFAULT_LINE_COLOR);
      surface.push(Ops.SetLineWidth, (element.strokeWidth ?? DEFAULT_STROKE_WIDTH) * PT_PER_MM);
      surface.push(Ops.MoveTo, 0, box.height);
      surface.push(Ops.LineTo, box.width, 0);
      surface.push(Ops.StrokePath);
      break;
    case 'image': {
      const image = images.get(element.image.$asset);
      if (!image) {
        break;
      }
      const { width, height } = fitInto(image, box, element.fit);
      surface.addBox(box, (element.radius ?? 0) * PT_PER_MM);
      surface.push(Ops.ClipNonZero);
      surface.push(Ops.EndPath);
      const x = (box.width - width) / 2;
      const y = (box.height - height) / 2;
      surface.push(Ops.ConcatTransformationMatrix, width, 0, 0, height, x, y);
      surface.push(Ops.DrawObject, surface.use('XObject', image.ref));
      break;
    }
    case 'text': {
      drawBox(surface, element, box);
      const runs = lines.get(element);
      if (runs?.length) {
        const { fontSize, color } = { ...TEXT_DEFAULTS, ...element };
        drawRuns(surface, await fonts.get(fontOf(element)), runs, fontSize, color, box.height);
      }
      break;
    }
  }
}

/** Draws the fill and the outline, which lies inside the box. */
function drawBox(surface: Surface, element: DocumentRect | DocumentText, box: Rect): void {
  const radius = (element.radius ?? 0) * PT_PER_MM;
  if (element.fill) {
    surface.setColor(Ops.NonStrokingColorRgb, element.fill);
    surface.addBox(box, radius);
    surface.push(Ops.FillNonZero);
  }
  if (element.stroke) {
    const wanted = (element.strokeWidth ?? DEFAULT_STROKE_WIDTH) * PT_PER_MM;
    const strokeWidth = Math.min(wanted, box.width / 2, box.height / 2);
    const inset = strokeWidth / 2;
    surface.setColor(Ops.StrokingColorRgb, element.stroke);
    surface.push(Ops.SetLineWidth, strokeWidth);
    surface.addBox(
      { x: inset, y: inset, width: box.width - strokeWidth, height: box.height - strokeWidth },
      radius - inset,
    );
    surface.push(Ops.StrokePath);
  }
}
