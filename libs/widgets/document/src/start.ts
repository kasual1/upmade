import {
  connect,
  newId,
  UpmadeWidgetError,
  type UpmadeWidgetClient,
  type UpmadeWidgetData,
} from '@upmade/widget/client';
import { addImage, addPage, checkLayout, fillLabels, type ActionResult } from './actions';
import { exportPdf } from './export-pdf';
import { FontLibrary } from './font-library';
import { fontOf } from './fonts';
import { ImageLibrary } from './image-library';
import { findTexts } from './locales';
import { describeDocument } from './summary';
import type { DocumentData, DocumentTypes } from './types';
import { createApp } from './ui/app';

/** How long the person pauses before the summary for agents follows, in milliseconds. */
const SUMMARY_PAUSE = 500;

/** Connects to the board and shows the document. */
export async function start(): Promise<void> {
  let summaryTimer: ReturnType<typeof setTimeout> | undefined;
  const describe = (data = widget.data.get()) => widget.setSummary(describeDocument(data));
  const describeLater = () => {
    clearTimeout(summaryTimer);
    summaryTimer = setTimeout(describe, SUMMARY_PAUSE);
  };

  const write = <R>(data: UpmadeWidgetData<DocumentData>, { patches, result }: ActionResult<R>): R => {
    patches.forEach(patch => void data.update(patch));
    // Before the result, because an agent may read it right after that. The board can still refuse the changes.
    describe(data.get());
    describeLater();
    return result;
  };

  const widget: UpmadeWidgetClient<DocumentTypes> = await connect<DocumentTypes>({
    actions: {
      add_page: (input, { data }) => write(data, addPage(data.get(), input, newId)),
      async fill_labels(input, { data }) {
        await fonts.load(fontOf(input));
        return write(
          data,
          fillLabels(data.get(), input, newId, texts => fonts.measure(texts)),
        );
      },
      async add_image({ svg, image, ...place }, { data }) {
        if ((svg === undefined) === (image === undefined)) {
          throw new Error('Give either "svg" or "image".');
        }
        const stored = image ? { image, size: await findImageSize(image) } : await images.addSvg(svg!);
        return write(data, addImage(data.get(), { ...place, image: stored.image }, stored.size, newId));
      },
      async check_layout(_input, { data }) {
        const content = data.get();
        describe(content);
        const [measured, missingImages] = await Promise.all([fonts.measureAll(content), images.findMissing(content)]);
        return { problems: checkLayout(content, measured, missingImages) };
      },
    },
    exports: {
      pdf: async ({ data, signal }) => (await exportPdf(widget, fonts, data, signal)).file,
    },
  });
  const fonts = new FontLibrary(font => widget.resources.load(font));
  const images = new ImageLibrary(widget.assets);

  const findImageSize = (image: { $asset: string }) =>
    images.getSize(image).catch((error: unknown) => {
      throw error instanceof UpmadeWidgetError && error.code === 'not-found'
        ? new Error(
            `The document has no image "${image.$asset}". Images on the board can't be used: ask the person to add them with "Image" in the document.`,
          )
        : error;
    });

  let { locale } = widget.context;
  let app = createApp(widget, fonts, images, findTexts(locale));
  widget.data.subscribe(({ origin }) => {
    app.refresh();
    if (origin === 'self') {
      describeLater();
    } else {
      describe();
    }
  });
  widget.onContextChange(context => {
    if (context.locale !== locale) {
      ({ locale } = context);
      app = createApp(widget, fonts, images, findTexts(locale), app.remove());
    }
    app.refresh();
  });
  describe();
  widget.ready();
}
