import { sortByOrder } from '@upmade/widget/client';
import type { DocumentElement } from '../types';
import { isComposing, isTextField } from './dom';
import type { Editor } from './editor';
import type { PagesView } from './pages-view';

const CLIPBOARD_TYPE = 'application/x-upmade-document';
/** In mm. */
const STEP = 1;
const LARGE_STEP = 10;

const ARROWS: { readonly [key: string]: readonly [dx: number, dy: number] } = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/** The keys of the pages. What isn't handled here belongs to the board: undo, and Escape once nothing is open. */
export function connectKeyboard(
  editor: Editor,
  pages: PagesView,
  gestures: { readonly isActive: boolean },
  signal: AbortSignal,
): void {
  const onKeyDown = (event: KeyboardEvent) => {
    const target = event.target as Element;
    const isOnPages = target === document.body || pages.root.contains(target);
    if (event.defaultPrevented || isComposing(event) || !isOnPages || target.closest('.page-header, .add-page')) {
      return;
    }
    if (gestures.isActive) {
      event.preventDefault();
    } else if (handleKey(event)) {
      event.preventDefault();
    }
  };
  document.addEventListener('keydown', onKeyDown, { signal });

  /** Returns whether the key did something. */
  function handleKey(event: KeyboardEvent): boolean {
    const { selection, editing } = editor;
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    const hasCommand = event.ctrlKey || event.metaKey;
    if (key === 'Escape') {
      if (editing) {
        editor.stopEditing();
        pages.focus();
      } else if (selection) {
        editor.clearSelection();
        pages.focus();
      }
      return !!(editing ?? selection);
    }
    if (!editor.isEditable) {
      return false;
    }
    if (hasCommand && (key === 'b' || key === 'i') && selection) {
      toggle(key === 'b' ? 'bold' : 'italic');
      return true;
    }
    if (editing) {
      return false;
    }
    const page = selection?.page ?? editor.currentPage;
    if (hasCommand && key === 'a' && page) {
      editor.select(page, listElements(page));
      pages.focus();
      return true;
    }
    if (!selection) {
      const isOnPage = document.activeElement?.classList.contains('page-frame');
      if (isOnPage && (key === 'Enter' || key === ' ')) {
        const id = pages.pageOf(document.activeElement!)!;
        selectOne(id, listElements(id)[0]);
        return true;
      }
      return false;
    }
    if (hasCommand && key === 'd') {
      editor.duplicate();
      return true;
    }
    if (ARROWS[key]) {
      const [dx, dy] = ARROWS[key];
      const step = event.shiftKey ? LARGE_STEP : event.altKey || hasCommand ? STEP / 10 : STEP;
      editor.moveBy(dx * step, dy * step);
      return true;
    }
    if (hasCommand || event.altKey) {
      return false;
    }
    switch (key) {
      case 'Delete':
      case 'Backspace':
        editor.delete();
        return true;
      case 'Enter':
      case 'F2':
        editor.edit('end');
        return true;
      case 'Tab': {
        const elements = listElements(selection.page);
        const current = elements.indexOf(selection.elements.at(event.shiftKey ? 0 : -1)!);
        selectOne(selection.page, elements.at((current + (event.shiftKey ? -1 : 1)) % elements.length));
        return true;
      }
      default:
        return false;
    }
  }

  const listElements = (page: string) => sortByOrder(editor.data.pages[page].elements).map(([id]) => id);

  function selectOne(page: string, element: string | undefined): void {
    if (element) {
      editor.select(page, [element]);
      pages.focus();
      pages.revealIfHidden(page, element);
    }
  }

  function toggle(property: 'bold' | 'italic'): void {
    const texts = editor.selected.filter(([, element]) => element.kind === 'text');
    const isOn = texts.every(([, element]) => element.kind === 'text' && element[property]);
    if (texts.length && texts.length === editor.selected.length) {
      editor.change({ [property]: !isOn });
    }
  }

  // Clipboard

  const copy = (event: ClipboardEvent): boolean => {
    const elements = editor.selected.map(([, element]) => element);
    if (!elements.length || isTextField(event.target) || !event.clipboardData) {
      return false;
    }
    const texts = elements.flatMap(element => (element.kind === 'text' ? [element.text] : []));
    event.clipboardData.setData('text/plain', texts.join('\n\n'));
    event.clipboardData.setData(CLIPBOARD_TYPE, JSON.stringify(elements));
    event.preventDefault();
    return true;
  };
  const cut = (event: ClipboardEvent) => {
    if (editor.isEditable && copy(event)) {
      editor.delete();
    }
  };
  const paste = (event: ClipboardEvent) => {
    const { clipboardData } = event;
    if (isTextField(event.target) || !editor.isEditable || !clipboardData) {
      return;
    }
    const images = [...clipboardData.files].filter(file => file.type.startsWith('image/'));
    const copied = clipboardData.getData(CLIPBOARD_TYPE);
    const text = clipboardData.getData('text/plain').trim();
    event.preventDefault();
    if (copied) {
      editor.paste(JSON.parse(copied) as DocumentElement[]);
    } else if (images.length) {
      void editor.insertImages(images);
    } else if (text) {
      editor.insertText(undefined, {}, text);
    }
  };
  document.addEventListener('copy', copy, { signal });
  document.addEventListener('cut', cut, { signal });
  document.addEventListener('paste', paste, { signal });
}

/** Files that are dropped on a page become images there. */
export function connectDrop(editor: Editor, pages: PagesView): void {
  const { root } = pages;
  const accepts = (event: DragEvent) => editor.isEditable && !!event.dataTransfer?.types.includes('Files');
  const mark = (isOver: boolean) => root.classList.toggle('is-dropping', isOver);
  root.addEventListener('dragover', event => {
    if (accepts(event)) {
      event.preventDefault();
      event.dataTransfer!.dropEffect = 'copy';
      mark(true);
    }
  });
  root.addEventListener('dragleave', event => {
    if (!root.contains(event.relatedTarget as Node | null)) {
      mark(false);
    }
  });
  root.addEventListener('drop', event => {
    mark(false);
    if (!accepts(event)) {
      return;
    }
    event.preventDefault();
    const view = pages.pageAt(event) ?? pages.pageNear(event);
    if (view) {
      editor.currentPage = view.id;
    }
    void editor.insertImages([...event.dataTransfer!.files], view?.toPage(event));
  });
}
