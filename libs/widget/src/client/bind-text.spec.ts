/** @jest-environment jsdom */
import { createTestHost, type UpmadeWidgetTestHost } from '../testing';
import { type Checklist, checklistWidget } from '../test-utils/checklist';
import type { UpmadeWidgetClient } from '../types';
import { movePosition } from './bind-text';
import { connect } from './connect';

const PATH = ['items', 'a', 'text'];

let host: UpmadeWidgetTestHost<Checklist>;
let widget: UpmadeWidgetClient<Checklist>;

beforeEach(async () => {
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  host = createTestHost(checklistWidget);
  widget = await connect<Checklist>();
});
afterEach(() => {
  host.dispose();
  document.body.replaceChildren();
  jest.restoreAllMocks();
});

const create = (html: string): any => {
  document.body.innerHTML = html;
  return document.body.firstElementChild;
};
const fire = (element: Element, type: string, init: object = {}): boolean => {
  const Type = type.startsWith('key') ? KeyboardEvent : type.startsWith('composition') ? CompositionEvent : InputEvent;
  return element.dispatchEvent(new Type(type, { bubbles: true, cancelable: true, ...init }));
};
const text = () => host.data.items['a']!.text;

describe('movePosition', () => {
  it.each([
    ['text added before', 2, 'abcd', 'XXabcd', 4],
    ['text added after', 2, 'abcd', 'abcdXX', 2],
    ['text added right at the caret', 2, 'abcd', 'abXXcd', 2],
    ['text removed before', 3, 'abcd', 'cd', 1],
    ['the text around it replaced', 2, 'abcd', 'aXd', 2],
    ['everything removed', 3, 'abcd', '', 0],
    ['repeated letters', 1, 'aa', 'aaa', 1],
  ])('with %s', (_name, position, from, to, expected) => {
    expect(movePosition(position, from, to)).toBe(expected);
  });
});

describe.each([
  ['an input', '<input>'],
  ['a textarea', '<textarea></textarea>'],
])('bindText on %s', (_name, html) => {
  it('shows the value and its changes, and ends', () => {
    const element = create(html);
    const unbind = widget.bindText(element, PATH);
    expect(element.value).toBe('Milk');
    void widget.data.update({ items: { a: { text: 'Cheese' } } });
    expect(element.value).toBe('Cheese');
    unbind();
    void widget.data.update({ items: { a: { text: 'Eggs' } } });
    expect(element.value).toBe('Cheese');
    element.value = 'typed';
    fire(element, 'input');
    expect(widget.data.get().items['a']!.text).toBe('Eggs');
  });

  it('writes what the person types', async () => {
    const element = create(html);
    widget.bindText(element, PATH);
    element.focus();
    element.value = 'Milk!';
    fire(element, 'input');
    await host.settled();
    expect(text()).toBe('Milk!');
    expect(host.data.items['a']).toEqual({ text: 'Milk!', done: false, order: 1 });
  });

  it('keeps the caret at the same characters when a colleague changes the text', async () => {
    const element = create(html);
    widget.bindText(element, PATH);
    element.focus();
    element.setSelectionRange(1, 3, 'backward');
    host.update({ items: { a: { text: 'Oat Milk' } } });
    await host.settled();
    expect(element.value).toBe('Oat Milk');
    expect([element.selectionStart, element.selectionEnd, element.selectionDirection]).toEqual([5, 7, 'backward']);
  });

  it('shows an empty field for a value that is missing or an object', async () => {
    const element = create(html);
    widget.bindText(element, PATH);
    host.update({ items: { a: null } });
    await host.settled();
    expect(element.value).toBe('');
    const other = create(html);
    widget.bindText(other, ['items']);
    expect(other.value).toBe('');
  });
});

describe('bindText', () => {
  it('makes each focus session one undo step', async () => {
    const element = create('<input>');
    widget.bindText(element, PATH);
    for (const value of ['Milk a', 'Milk ab']) {
      element.focus();
      for (let end = 5; end <= value.length; end++) {
        element.value = value.slice(0, end);
        fire(element, 'input');
      }
      element.blur();
      await host.settled();
    }
    expect(text()).toBe('Milk ab');
    host.undo();
    expect(text()).toBe('Milk a');
    host.undo();
    expect(text()).toBe('Milk');
    expect(host.context.canUndo).toBe(false);
  });

  it('shares an undo step with the updates of its group', async () => {
    void widget.data.update({ items: { b: { text: '', done: false, order: 2 } } }, { group: 'new' });
    const element = create('<input>');
    widget.bindText(element, ['items', 'b', 'text'], { group: 'new' });
    element.focus();
    element.value = 'Bread';
    fire(element, 'input');
    await host.settled();
    expect(host.data.items['b']!.text).toBe('Bread');
    host.undo();
    expect(host.data.items['b']).toBeUndefined();
    expect(host.context.canUndo).toBe(false);
  });

  it.each([
    ['Ctrl+Z', { key: 'z', ctrlKey: true }, 'undo'],
    ['Cmd+Z', { key: 'z', metaKey: true }, 'undo'],
    ['Ctrl+Shift+Z', { key: 'Z', ctrlKey: true, shiftKey: true }, 'redo'],
    ['Ctrl+Y', { key: 'y', ctrlKey: true }, 'redo'],
    ['Ctrl+Z on a Cyrillic keyboard', { key: 'я', code: 'KeyZ', ctrlKey: true }, 'undo'],
  ])('sends %s to the board', async (_name, init, action) => {
    const element = create('<input>');
    widget.bindText(element, PATH);
    element.focus();
    element.value = 'Milk 2';
    fire(element, 'input');
    await host.settled();
    if (action === 'redo') {
      host.undo();
      await host.settled();
      expect(element.value).toBe('Milk');
    }
    expect(fire(element, 'keydown', init)).toBe(false);
    await host.settled();
    expect(element.value).toBe(action === 'undo' ? 'Milk' : 'Milk 2');
  });

  it.each([
    ['typing', { key: 'z' }],
    ['AltGr', { key: 'z', ctrlKey: true, altKey: true }],
    ['other shortcuts', { key: 'b', ctrlKey: true }],
    ['keys with other names', { key: 'MediaPlay', code: 'MediaPlay', ctrlKey: true }],
  ])('leaves %s alone', (_name, init) => {
    const element = create('<input>');
    widget.bindText(element, PATH);
    expect(fire(element, 'keydown', init)).toBe(true);
  });

  it('undoes on the board when the browser’s menu asks for it', async () => {
    const element = create('<input>');
    widget.bindText(element, PATH);
    element.value = 'Milk 2';
    fire(element, 'input');
    expect(fire(element, 'beforeinput', { inputType: 'historyUndo' })).toBe(false);
    await host.settled();
    expect(element.value).toBe('Milk');
  });

  it('starts a new undo step after an undo', async () => {
    const element = create('<input>');
    widget.bindText(element, PATH);
    element.focus();
    element.value = 'A';
    fire(element, 'input');
    fire(element, 'keydown', { key: 'z', ctrlKey: true });
    await host.settled();
    element.value = 'B';
    fire(element, 'input');
    await host.settled();
    host.undo();
    expect(text()).toBe('Milk');
    expect(host.context.canUndo).toBe(false);
  });

  it('doesn’t touch the field while an input method is open', async () => {
    const element = create('<input>');
    widget.bindText(element, PATH);
    element.focus();
    fire(element, 'compositionstart');
    element.value = 'Milkに';
    fire(element, 'input', { isComposing: true });
    host.update({ items: { a: { text: 'Oat Milk' } } });
    await host.settled();
    expect(element.value).toBe('Milkに');
    expect(text()).toBe('Oat Milk');
    expect(fire(element, 'keydown', { key: 'z', ctrlKey: true })).toBe(true);
    element.value = 'Milk日';
    fire(element, 'compositionend');
    await host.settled();
    expect(text()).toBe('Milk日');
  });

  it('shows what changed meanwhile when an input method is closed without a result', async () => {
    const element = create('<input>');
    widget.bindText(element, PATH);
    element.focus();
    fire(element, 'compositionstart');
    host.update({ items: { a: { text: 'Oat Milk' } } });
    await host.settled();
    fire(element, 'compositionend');
    expect(element.value).toBe('Oat Milk');
  });

  it('goes back to the old text if the board refuses the new one', async () => {
    host.dispose();
    host = createTestHost(checklistWidget, {
      validate: ({ items }) => (items['a']!.text.length > 5 ? { path: '/items/a/text', message: 'Too long' } : null),
    });
    widget = await connect<Checklist>();
    const element = create('<input>');
    widget.bindText(element, PATH);
    element.focus();
    element.value = 'Milk 2';
    fire(element, 'input');
    await host.settled();
    expect(element.value).toBe('Milk');
  });

  it('refuses input while the widget is read-only', async () => {
    const element = create('<input>');
    widget.bindText(element, PATH);
    expect(fire(element, 'beforeinput', { inputType: 'insertText', data: 'x' })).toBe(true);
    host.setContext({ readOnly: true });
    await host.settled();
    expect(fire(element, 'beforeinput', { inputType: 'insertText', data: 'x' })).toBe(false);
  });

  it('connects two fields to the same value', () => {
    document.body.innerHTML = '<input><textarea></textarea>';
    const [input, textarea] = document.body.children as any;
    widget.bindText(input, PATH);
    widget.bindText(textarea, PATH);
    textarea.value = 'Butter';
    fire(textarea, 'input');
    expect(input.value).toBe('Butter');
  });

  it('works with types that have no selection, and without focus', async () => {
    const element = create('<input type="email">');
    widget.bindText(element, PATH);
    element.focus();
    host.update({ items: { a: { text: 'Cheese' } } });
    await host.settled();
    expect(element.value).toBe('Cheese');
  });
});

describe('bindText on a contenteditable element', () => {
  const caret = () => {
    const { anchorNode, anchorOffset } = document.getSelection()!;
    return [anchorNode, anchorOffset];
  };

  it('holds the value as one text and makes an empty last line visible', () => {
    const element = create('<div contenteditable="true"></div>');
    void widget.data.update({ items: { a: { text: 'a <b>\n\nb\n' } } });
    widget.bindText(element, PATH);
    expect(element.innerHTML).toBe('a &lt;b&gt;\n\nb\n<br>');
    expect(element.style.whiteSpace).toBe('pre-wrap');
    void widget.data.update({ items: { a: { text: '' } } });
    expect(element.childNodes).toHaveLength(0);
  });

  it.each([
    ['plain text', 'abc', 'abc'],
    ['blocks', '<div>a</div><div>b</div>', 'a\nb'],
    ['text before a block', 'a<div>b</div>', 'a\nb'],
    ['an empty block', '<div>a</div><div><br></div><div>b</div>', 'a\n\nb'],
    ['a line break', 'a<br>b', 'a\nb'],
    ['a line break that only keeps the last line open', 'abc<br>', 'abc'],
    ['two line breaks at the end', 'abc<br><br>', 'abc\n'],
    ['nothing but a line break', '<br>', ''],
    ['formatting', 'a <b>bold <i>word</i></b>', 'a bold word'],
  ])('reads %s and tidies up', async (_name, html, expected) => {
    const element = create('<div contenteditable="true"></div>');
    widget.bindText(element, PATH);
    element.innerHTML = html;
    fire(element, 'input');
    await host.settled();
    expect(text()).toBe(expected);
    expect(element.textContent).toBe(expected);
    expect(element.querySelector('div, b')).toBeNull();
  });

  it('keeps the caret when it tidies up', () => {
    const element = create('<div contenteditable="true"></div>');
    widget.bindText(element, PATH);
    element.innerHTML = '<div>ab</div><div>c<b>d</b>e</div>';
    document.getSelection()!.collapse(element.querySelector('b').firstChild, 1);
    fire(element, 'input');
    expect(element.textContent).toBe('ab\ncde');
    expect(caret()).toEqual([element.firstChild, 5]);
  });

  it('adds exactly one line break for Enter and puts the caret behind it', async () => {
    const element = create('<div contenteditable="true"></div>');
    widget.bindText(element, PATH);
    document.getSelection()!.setBaseAndExtent(element.firstChild, 3, element.firstChild, 1);
    expect(fire(element, 'beforeinput', { inputType: 'insertParagraph' })).toBe(false);
    await host.settled();
    expect(text()).toBe('M\nk');
    expect(caret()).toEqual([element.firstChild, 2]);
    document.getSelection()!.collapse(element.firstChild, 3);
    fire(element, 'beforeinput', { inputType: 'insertLineBreak' });
    await host.settled();
    expect(text()).toBe('M\nk\n');
    expect(caret()).toEqual([element, 1]);
  });

  it('keeps the selection when a colleague changes the text', async () => {
    const element = create('<div contenteditable="true"></div>');
    widget.bindText(element, PATH);
    document.getSelection()!.setBaseAndExtent(element.firstChild, 3, element.firstChild, 1);
    host.update({ items: { a: { text: 'Oat Milk' } } });
    await host.settled();
    const { anchorOffset, focusOffset } = document.getSelection()!;
    expect([anchorOffset, focusOffset]).toEqual([7, 5]);
  });

  it('leaves the selection alone if it is elsewhere', async () => {
    document.body.innerHTML = '<div contenteditable="true"></div><p>other</p>';
    const [element, other] = document.body.children as any;
    widget.bindText(element, PATH);
    document.getSelection()!.collapse(other.firstChild, 2);
    host.update({ items: { a: { text: 'Oat Milk' } } });
    await host.settled();
    expect(element.textContent).toBe('Oat Milk');
    expect(caret()).toEqual([other.firstChild, 2]);
  });
});
