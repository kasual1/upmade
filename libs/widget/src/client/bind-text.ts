import { isObject } from '../shared/json';
import type { UpmadeWidgetJsonPatch } from '../protocol';
import { newId } from './helpers';
import type { UpdateOptions } from './shared-data';

export interface TextBinding {
  get(): object;
  update(patch: UpmadeWidgetJsonPatch, options: UpdateOptions): void;
  subscribe(listener: () => void): () => void;
  undo(): void;
  redo(): void;
  isReadOnly(): boolean;
}

/** Where a selection starts and ends, in characters. */
type Selection = readonly [number, number];

interface TextField {
  read(): string;
  write(text: string, selection: Selection | null): void;
  /** `null` while the person isn't in the field. */
  selection(): Selection | null;
}

/** Where a caret at `position` belongs after `from` has become `to`: it stays next to the same characters. */
export function movePosition(position: number, from: string, to: string): number {
  const shorter = Math.min(from.length, to.length);
  let start = 0;
  while (start < shorter && from[start] === to[start]) {
    start++;
  }
  let end = 0;
  while (end < shorter - start && from[from.length - 1 - end] === to[to.length - 1 - end]) {
    end++;
  }
  if (position <= start) {
    return position;
  }
  return position >= from.length - end ? position + to.length - from.length : Math.min(position, to.length - end);
}

const activeElement = (element: HTMLElement): Element | null =>
  (element.getRootNode() as Document | ShadowRoot).activeElement;

function inputField(element: HTMLInputElement | HTMLTextAreaElement): TextField {
  return {
    read: () => element.value,
    write(text, selection) {
      const { scrollTop, scrollLeft, selectionDirection } = element;
      element.value = text;
      if (selection) {
        element.setSelectionRange(...selection, selectionDirection ?? undefined);
      }
      element.scrollTop = scrollTop;
      element.scrollLeft = scrollLeft;
    },
    selection() {
      const { selectionStart, selectionEnd } = element;
      // Types such as `email` have no selection.
      return activeElement(element) === element && selectionStart !== null ? [selectionStart, selectionEnd!] : null;
    },
  };
}

const BLOCK = /^(?:address|article|blockquote|div|h[1-6]|li|ol|p|pre|section|table|tr|ul)$/;

/** The text of nodes as the person sees it, with their line breaks, and whether a `<br>` ends it. */
function textOf(root: Node): { text: string; endsWithBreak: boolean } {
  let text = '';
  let endsWithBreak = false;
  const visit = (parent: Node) => {
    for (const node of parent.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) {
        const { data } = node as Text;
        text += data;
        endsWithBreak &&= !data;
      } else if (node.nodeName.toLowerCase() === 'br') {
        text += '\n';
        endsWithBreak = true;
      } else {
        if (BLOCK.test(node.nodeName.toLowerCase()) && text && !text.endsWith('\n')) {
          text += '\n';
        }
        visit(node);
      }
    }
  };
  visit(root);
  return { text, endsWithBreak };
}

/** A `contenteditable` element, kept to one text node. A `<br>` after it makes an empty last line visible. */
function editableField(element: HTMLElement): TextField {
  const getSelection = () => {
    // Inside a shadow root, only Chromium's own method sees the selection.
    const root = element.getRootNode() as Partial<Document>;
    return root.getSelection ? root.getSelection() : document.getSelection();
  };

  const read = (): string => {
    const { text, endsWithBreak } = textOf(element);
    return endsWithBreak ? text.slice(0, -1) : text;
  };

  const offsetOf = (node: Node, offset: number): number => {
    const range = document.createRange();
    range.setStart(element, 0);
    range.setEnd(node, offset);
    return Math.min(textOf(range.cloneContents()).text.length, read().length);
  };

  return {
    read,
    write(text, selection) {
      element.replaceChildren(...(text ? [text] : []), ...(text.endsWith('\n') ? [document.createElement('br')] : []));
      if (selection) {
        const pointAt = (position: number): [Node, number] =>
          position === text.length && element.lastChild !== element.firstChild
            ? [element, 1]
            : [element.firstChild ?? element, position];
        getSelection()?.setBaseAndExtent(...pointAt(selection[0]), ...pointAt(selection[1]));
      }
    },
    selection() {
      const selection = getSelection();
      return selection?.anchorNode && element.contains(selection.anchorNode) && element.contains(selection.focusNode)
        ? [
            offsetOf(selection.anchorNode, selection.anchorOffset),
            offsetOf(selection.focusNode!, selection.focusOffset),
          ]
        : null;
    },
  };
}

/** Whether an editable element holds exactly what `write` would put there. */
const isTidy = ({ firstChild, childNodes }: HTMLElement, text: string): boolean =>
  childNodes.length === (text ? 1 : 0) + (text.endsWith('\n') ? 1 : 0) &&
  (!text || (firstChild!.nodeType === Node.TEXT_NODE && (firstChild as Text).data === text));

/** `plaintext-only` leaves pasting and line breaks to the browser. Older browsers get the same by tidying up. */
function preferPlainText(element: HTMLElement): void {
  if (element.getAttribute('contenteditable') !== null && element.contentEditable !== 'false') {
    try {
      element.contentEditable = 'plaintext-only';
    } catch {
      // Not supported.
    }
  }
}

export function bindText(
  element: HTMLElement,
  path: readonly string[],
  binding: TextBinding,
  sharedGroup?: string,
): () => void {
  const isInput = element.matches('input, textarea');
  const field = isInput ? inputField(element as HTMLInputElement) : editableField(element);

  const load = (): string => {
    const value = path.reduce<unknown>(
      (current, key) => (isObject(current) && Object.hasOwn(current, key) ? current[key] : undefined),
      binding.get(),
    );
    return value === undefined || isObject(value) ? '' : String(value);
  };

  /** What the data has, and what the element shows for it. An `<input>` drops line breaks, so they may differ. */
  let value = load();
  let shown = '';
  /** An input method is open. Changing the element now would break it. */
  let isComposing = false;
  let group: string | undefined;

  const show = (selection: Selection | null) => {
    field.write(value, selection);
    shown = field.read();
  };

  const refresh = () => {
    const next = load();
    if (!isComposing && next !== value) {
      const selection = field.selection();
      const move = (position: number) => movePosition(position, shown, next);
      value = next;
      show(selection && [move(selection[0]), move(selection[1])]);
    }
  };

  const commit = () => {
    const text = field.read();
    if (!isInput && !isTidy(element, text)) {
      field.write(text, field.selection());
    }
    if (text === shown) {
      refresh();
      return;
    }
    value = shown = text;
    group ??= sharedGroup ?? `text-${newId()}`;
    binding.update(path.reduceRight<unknown>((inner, key) => ({ [key]: inner }), text) as UpmadeWidgetJsonPatch, {
      group,
    });
  };

  const travel = (event: Event, isRedo: boolean) => {
    event.preventDefault();
    group = undefined;
    if (isRedo) {
      binding.redo();
    } else {
      binding.undo();
    }
  };

  const listeners: { [type: string]: (event: any) => void } = {
    input: () => {
      if (!isComposing) {
        commit();
      }
    },
    compositionstart: () => {
      isComposing = true;
    },
    compositionend: () => {
      isComposing = false;
      commit();
    },
    blur: () => {
      group = undefined;
    },
    beforeinput: (event: InputEvent) => {
      const { inputType } = event;
      if (binding.isReadOnly()) {
        event.preventDefault();
      } else if (inputType === 'historyUndo' || inputType === 'historyRedo') {
        travel(event, inputType === 'historyRedo');
      } else if (!isInput && (inputType === 'insertParagraph' || inputType === 'insertLineBreak')) {
        // Browsers add one or two line breaks at the end of a text, each in its own way.
        event.preventDefault();
        const text = field.read();
        const [start = 0, end = 0] = [...(field.selection() ?? [])].sort((a, b) => a - b);
        field.write(`${text.slice(0, start)}\n${text.slice(end)}`, [start + 1, start + 1]);
        commit();
      }
    },
    keydown: (event: KeyboardEvent) => {
      if (event.defaultPrevented || isComposing || event.altKey || !(event.ctrlKey || event.metaKey)) {
        return;
      }
      // Keyboards without Latin letters report the letter in `code`.
      const key = (/^[a-z]$/i.test(event.key) ? event.key : event.code.replace('Key', '')).toLowerCase();
      if (key === 'z' || key === 'y') {
        travel(event, key === 'y' || event.shiftKey);
      }
    },
  };

  if (!isInput) {
    preferPlainText(element);
    if (!/^(?:pre|break-spaces)/.test(getComputedStyle(element).whiteSpace)) {
      element.style.whiteSpace = 'pre-wrap';
    }
  }
  show(null);
  for (const [type, listener] of Object.entries(listeners)) {
    element.addEventListener(type, listener);
  }
  const unsubscribe = binding.subscribe(refresh);

  return () => {
    unsubscribe();
    for (const [type, listener] of Object.entries(listeners)) {
      element.removeEventListener(type, listener);
    }
  };
}
