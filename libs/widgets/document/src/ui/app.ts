import type { UpmadeWidgetClient } from '@upmade/widget/client';
import { exportPdf } from '../export-pdf';
import type { FontLibrary } from '../font-library';
import type { ImageLibrary } from '../image-library';
import { fillIn, type Texts } from '../locales';
import type { DocumentData, DocumentTypes } from '../types';
import { h } from './dom';
import { Editor } from './editor';
import { connectGestures } from './gestures';
import { createInsertBar } from './insert-bar';
import { connectDrop, connectKeyboard } from './keyboard';
import { PagesView } from './pages-view';
import { closePopover } from './popover';
import { createPropertiesBar } from './properties-bar';
import { createStatusBar } from './status-bar';

/** How long nobody changes anything before the texts are checked, in milliseconds. */
const CHECK_PAUSE = 400;

/** Puts the interface into the page. */
export function createApp(
  widget: UpmadeWidgetClient<DocumentTypes>,
  fonts: FontLibrary,
  images: ImageLibrary,
  texts: Texts,
): { refresh(): void; remove(): void } {
  const listeners = new AbortController();
  const editor = new Editor(widget, fonts, images, texts);
  const pages = new PagesView(editor);
  editor.viewport = pages;
  const insertBar = createInsertBar(editor, () => void savePdf());
  const propertiesBar = createPropertiesBar(editor);
  const statusBar = createStatusBar(editor, pages);
  const gestures = connectGestures(editor, pages);
  connectKeyboard(editor, pages, gestures, listeners.signal);
  connectDrop(editor, pages);

  const root = h('div', { className: 'app' }, insertBar.root, propertiesBar.root, pages.root, statusBar.root);
  document.body.append(root);

  let isSaving = false;
  const savePdf = async () => {
    if (isSaving) {
      return;
    }
    isSaving = true;
    editor.stopEditing();
    editor.notify(texts.creatingPdf, 120_000);
    try {
      const { file, missingCharacters, missingImages } = await exportPdf(widget, fonts, editor.data);
      await widget.files.save(file, `${toFileName(widget.context.name)}.pdf`);
      editor.notify(
        missingCharacters
          ? fillIn(texts.pdfWithoutCharacters, { characters: missingCharacters })
          : missingImages.length
            ? texts.pdfWithoutImages
            : texts.pdfSaved,
      );
    } catch (error) {
      console.error(error);
      editor.notify(texts.pdfFailed);
    } finally {
      isSaving = false;
    }
  };

  let checked: DocumentData | undefined;
  let checkTimer: ReturnType<typeof setTimeout> | undefined;
  editor.subscribe(() => {
    const { context } = widget;
    root.classList.toggle('is-inactive', !context.active);
    if (!context.active) {
      closePopover();
    }
    propertiesBar.root.hidden = !editor.isEditable;
    pages.update();
    insertBar.update();
    propertiesBar.update();
    statusBar.update();
    if (checked !== editor.data) {
      checked = editor.data;
      clearTimeout(checkTimer);
      checkTimer = setTimeout(() => void editor.findProblems().catch(console.warn), CHECK_PAUSE);
    }
  });
  editor.refresh();

  return {
    refresh() {
      if (!widget.context.active) {
        editor.stopEditing();
      }
      editor.refresh();
    },
    remove() {
      listeners.abort();
      clearTimeout(checkTimer);
      closePopover();
      root.remove();
    },
  };
}

/** Leaves out what file systems don't allow in names. */
const toFileName = (name: string) => name.replace(/[\\/:*?"<>|\p{Cc}]/gu, ' ').trim() || 'document';
