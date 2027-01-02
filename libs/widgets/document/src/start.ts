import { connect, newId, type UpmadeWidgetClient, type UpmadeWidgetData } from '@upmade/widget/client';
import { addImage, addPage, checkLayout, fillLabels, type ActionResult } from './actions';
import { exportPdf } from './export-pdf';
import { FontLibrary } from './font-library';
import { fontOf } from './fonts';
import { ImageLibrary } from './image-library';
import { findTexts } from './locales';
import { describeDocument } from './summary';
import type { DocumentData, DocumentTypes } from './types';
import { createApp } from './ui/app';

/** How long nobody changes anything before the summary for agents is updated, in milliseconds. */
const SUMMARY_PAUSE = 500;

const write = <R>(data: UpmadeWidgetData<DocumentData>, { patches, result }: ActionResult<R>): R => {
  patches.forEach(patch => void data.update(patch));
  return result;
};

/** Connects to the board and shows the document. */
export async function start(): Promise<void> {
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
        const stored = image ? { image, size: await images.getSize(image) } : await images.addSvg(svg!);
        return write(data, addImage(data.get(), { ...place, image: stored.image }, stored.size, newId));
      },
      async check_layout(_input, { data }) {
        const content = data.get();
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

  let summaryTimer: ReturnType<typeof setTimeout> | undefined;
  const describe = () => widget.setSummary(describeDocument(widget.data.get()));

  let { locale } = widget.context;
  let app = createApp(widget, fonts, images, findTexts(locale));
  widget.data.subscribe(() => {
    app.refresh();
    clearTimeout(summaryTimer);
    summaryTimer = setTimeout(describe, SUMMARY_PAUSE);
  });
  widget.onContextChange(context => {
    if (context.locale !== locale) {
      ({ locale } = context);
      app.remove();
      app = createApp(widget, fonts, images, findTexts(locale));
    }
    app.refresh();
  });
  describe();
  widget.ready();
}
