import { iconButton, labelledButton, markAsMenu } from './controls';
import { h } from './dom';
import type { Editor } from './editor';
import { openLabelDialog } from './label-dialog';
import { openMenu } from './popover';

const IMAGE_TYPES = 'image/*,.svg';

/** The upper bar: what can be added, undo and the PDF. */
export function createInsertBar(editor: Editor, savePdf: () => void): { root: HTMLElement; update(): void } {
  const { texts, widget } = editor;
  const picker = createImagePicker(files => void editor.insertImages(files), true);
  const shapes = markAsMenu(
    labelledButton('shape', texts.shape, () =>
      openMenu(shapes, [
        { icon: 'rect', text: texts.rect, run: () => editor.insertShape('rect') },
        { icon: 'line', text: texts.line, run: () => editor.insertShape('line') },
      ]),
    ),
  );
  const pageButton = labelledButton('page', texts.page, () => editor.addPage(editor.pages.at(-1)?.[0]));
  pageButton.title = texts.addPage;
  pageButton.setAttribute('aria-label', texts.addPage);
  const insert = h(
    'div',
    { className: 'group', role: 'group', 'aria-label': texts.insert },
    labelledButton('text', texts.text, () => editor.insertText()),
    labelledButton('image', texts.image, () => picker.click()),
    shapes,
    labelledButton('labels', texts.labels, () => openLabelDialog(editor)),
    pageButton,
    picker,
  );
  const undo = iconButton('undo', texts.undo, () => widget.undo());
  const redo = iconButton('redo', texts.redo, () => widget.redo());
  const history = h('div', { className: 'group' }, undo, redo);
  const readOnly = h('span', { className: 'read-only' }, texts.readOnly);
  const pdf = labelledButton('download', 'PDF', savePdf);
  pdf.classList.add('pdf-button');
  pdf.title = texts.savePdf;
  pdf.setAttribute('aria-label', texts.savePdf);

  return {
    root: h('div', { className: 'bar insert-bar' }, insert, readOnly, h('div', { className: 'spacer' }), history, pdf),
    update() {
      const { canUndo, canRedo } = widget.context;
      insert.hidden = history.hidden = !editor.isEditable;
      readOnly.hidden = editor.isEditable;
      undo.disabled = !canUndo;
      redo.disabled = !canRedo;
    },
  };
}

/** A file field that opens with `click()`. */
export function createImagePicker(onPick: (files: File[]) => void, multiple = false): HTMLInputElement {
  const input = h('input', {
    type: 'file',
    accept: IMAGE_TYPES,
    multiple,
    hidden: true,
    onchange: () => {
      onPick([...input.files!]);
      // The same file can be picked again.
      input.value = '';
    },
  });
  return input;
}
