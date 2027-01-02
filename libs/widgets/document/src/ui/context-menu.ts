import type { StackingMove } from '../actions';
import { getShortcut, type Clipboard } from './clipboard';
import type { Editor } from './editor';
import { openMenu, type PopoverAnchor } from './popover';

const MOVES: readonly StackingMove[] = ['front', 'forward', 'backward', 'back'];

/** What can be done with the selected elements. */
export function openElementMenu(editor: Editor, clipboard: Clipboard, anchor: PopoverAnchor): void {
  const { texts } = editor;
  openMenu(
    anchor,
    [
      { icon: 'cut', text: texts.cut, hint: getShortcut('X'), run: () => clipboard.cut() },
      { icon: 'copy', text: texts.copy, hint: getShortcut('C'), run: () => clipboard.copy() },
      { icon: 'duplicate', text: texts.duplicate, hint: getShortcut('D'), run: () => editor.duplicate() },
    ],
    MOVES.map(move => ({ icon: move, text: texts[move], run: () => editor.reorder(move) })),
    [{ icon: 'trash', text: texts.delete, isDangerous: true, run: () => editor.delete() }],
  );
}

/** What can be done on a page where no element is. */
export function openPageMenu(editor: Editor, clipboard: Clipboard, anchor: PopoverAnchor, addText: () => void): void {
  const { texts, currentPage } = editor;
  const isEmpty = !Object.keys(editor.data.pages[currentPage].elements).length;
  openMenu(
    anchor,
    [
      { icon: 'paste', text: texts.paste, hint: getShortcut('V'), run: () => clipboard.paste() },
      { icon: 'text', text: texts.addText, run: addText },
    ],
    [
      {
        icon: 'selectAll',
        text: texts.selectAll,
        hint: getShortcut('A'),
        disabled: isEmpty,
        run: () => editor.selectAll(currentPage),
      },
    ],
  );
}
