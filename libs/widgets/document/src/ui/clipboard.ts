import { fillIn } from '../locales';
import type { DocumentElement } from '../types';
import { h, IS_MAC, isTextField } from './dom';
import type { Editor } from './editor';

const CLIPBOARD_TYPE = 'application/x-upmade-document';

/** What a menu can do with the clipboard. */
export interface Clipboard {
  copy(): void;
  cut(): void;
  paste(): void;
}

/** Copies elements and pastes them, and pastes texts and images from other programs. */
export function connectClipboard(editor: Editor, signal: AbortSignal): Clipboard {
  let copied: readonly DocumentElement[] | undefined;

  const copy = (event: ClipboardEvent): boolean => {
    const elements = editor.selected.map(([, element]) => element);
    if (!elements.length || isTextField(event.target) || !event.clipboardData) {
      return false;
    }
    const texts = elements.flatMap(element => (element.kind === 'text' ? [element.text] : []));
    event.clipboardData.setData('text/plain', texts.join('\n\n'));
    event.clipboardData.setData(CLIPBOARD_TYPE, JSON.stringify(elements));
    event.preventDefault();
    copied = elements;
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
    const elements = clipboardData.getData(CLIPBOARD_TYPE);
    const text = clipboardData.getData('text/plain').trim();
    event.preventDefault();
    if (elements) {
      editor.paste(JSON.parse(elements) as DocumentElement[]);
    } else if (images.length) {
      void editor.insertImages(images);
    } else if (text) {
      editor.startText(text);
    }
  };
  document.addEventListener('copy', copy, { signal });
  document.addEventListener('cut', cut, { signal });
  document.addEventListener('paste', paste, { signal });

  /** Browsers allow these commands during a click, if something is selected. */
  const run = (command: 'copy' | 'cut') => {
    const marker = h('span', {}, ' ');
    marker.style.whiteSpace = 'pre';
    document.body.append(marker);
    getSelection()?.selectAllChildren(marker);
    document.execCommand(command);
    marker.remove();
  };
  return {
    copy: () => run('copy'),
    cut: () => run('cut'),
    /** Only the keyboard gives access to what other programs have copied. */
    paste() {
      if (copied) {
        editor.paste(copied);
      } else {
        editor.notify(fillIn(editor.texts.pasteHint, { keys: getShortcut('V') }));
      }
    },
  };
}

/** A shortcut as the person's keyboard names it. */
export const getShortcut = (key: string): string => (IS_MAC ? `⌘${key}` : `Ctrl+${key}`);
