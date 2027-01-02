import type { UpmadeWidgetClient } from '@upmade/widget/client';
import { checkLayout } from './actions';
import type { FontLibrary } from './font-library';
import type { Pdf } from './pdf';
import type { DocumentData, DocumentTypes, LayoutProblem } from './types';

export interface ExportedPdf extends Pick<Pdf, 'file'> {
  /** What isn't on the paper as it should be. */
  problems: LayoutProblem[];
}

/** Creates the PDF with the line breaks of this browser. Works outside the visible area too. */
export async function exportPdf(
  widget: UpmadeWidgetClient<DocumentTypes>,
  fonts: FontLibrary,
  data: DocumentData,
  signal?: AbortSignal,
): Promise<ExportedPdf> {
  const [{ createPdf }, measured] = await Promise.all([
    widget.resources.import('pdf') as Promise<typeof import('./pdf')>,
    fonts.measureAll(data),
  ]);
  signal?.throwIfAborted();
  const { file, missingImages } = await createPdf({
    title: widget.context.name,
    language: widget.context.locale,
    data,
    lines: new Map([...measured].map(([text, { runs }]) => [text, runs])),
    loadFont: font => fonts.load(font),
    loadImage: $asset => widget.assets.get({ $asset }).catch(() => null),
    signal,
  });
  return { file, problems: checkLayout(data, measured, new Set(missingImages)) };
}
