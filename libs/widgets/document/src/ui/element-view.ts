import {
  DEFAULT_LINE_COLOR,
  DEFAULT_STROKE_WIDTH,
  type DocumentElement,
  type DocumentRect,
  type DocumentText,
} from '../types';
import { fontOf } from '../fonts';
import { PX_PER_MM } from '../layout';
import { TEXT_CONTENT_CSS, textBoxCss } from '../text-style';
import { h, setAttribute } from './dom';
import { heightFor, type Caret, type Editor } from './editor';
import { icon } from './icons';

const NAMESPACE = 'http://www.w3.org/2000/svg';

/** One element on a page, drawn at 96 pixels per inch. The page around it is zoomed as a whole. */
export class ElementView {
  readonly root: HTMLElement;
  private element: DocumentElement | undefined;
  private content: HTMLElement | undefined;
  private closeEditor: (() => void) | undefined;

  constructor(
    private readonly editor: Editor,
    private readonly page: string,
    private readonly id: string,
  ) {
    this.root = h('div', { className: 'element', role: 'option', tabIndex: -1 });
    this.root.dataset['id'] = id;
  }

  update(element: DocumentElement, state: { isSelected: boolean; hasProblem: boolean; isEditing: boolean }): void {
    setAttribute(this.root, 'aria-selected', String(state.isSelected));
    this.root.classList.toggle('has-problem', state.hasProblem);
    if (element !== this.element) {
      if (element.kind !== this.element?.kind) {
        this.closeEditor?.();
        this.content = undefined;
        this.root.replaceChildren();
        this.root.dataset['kind'] = element.kind;
      }
      this.draw(element, this.element);
      this.element = element;
    }
    if (state.isEditing && !this.closeEditor) {
      this.openEditor(this.editor.caret);
    } else if (!state.isEditing) {
      this.closeEditor?.();
    }
  }

  remove(): void {
    this.closeEditor?.();
    this.root.remove();
  }

  private draw(element: DocumentElement, previous: DocumentElement | undefined): void {
    const { style } = this.root;
    const isLine = element.kind === 'line';
    style.left = `${element.x * PX_PER_MM}px`;
    style.top = `${element.y * PX_PER_MM}px`;
    style.width = isLine ? '0' : `${element.width * PX_PER_MM}px`;
    style.height = isLine ? '0' : `${element.height * PX_PER_MM}px`;
    style.opacity = String(element.opacity ?? 1);
    style.rotate = !isLine && element.rotation ? `${element.rotation}deg` : '';
    if (element.kind === 'text') {
      this.drawText(element);
      return;
    }
    setAttribute(this.root, 'aria-label', this.editor.texts[element.kind]);
    if (element.kind === 'line') {
      this.drawLine(element.width, element.height, element.stroke, element.strokeWidth);
    } else if (element.kind === 'rect') {
      Object.assign(style, paint(element));
    } else {
      style.borderRadius = `${(element.radius ?? 0) * PX_PER_MM}px`;
      const isSame = previous?.kind === 'image' && previous.image.$asset === element.image.$asset;
      if (!isSame || !this.content) {
        void this.loadImage(element.image);
      }
      this.content?.style.setProperty('object-fit', element.fit ?? 'contain');
    }
  }

  private drawText(element: DocumentText): void {
    if (!this.content) {
      this.content = h('div', { className: 'text' });
      this.content.style.cssText = TEXT_CONTENT_CSS;
      this.root.append(h('div', { className: 'text-box' }, this.content));
    }
    // The lines break in the right places only with the real font.
    this.editor.fonts.load(fontOf(element)).catch(console.warn);
    const box = this.content.parentElement!;
    box.style.cssText = textBoxCss(element);
    Object.assign(box.style, paint(element));
    this.root.classList.toggle('is-empty', !element.text.trim());
    if (!this.closeEditor && this.content.textContent !== element.text) {
      this.content.textContent = element.text;
    }
  }

  private drawLine(width: number, height: number, stroke = DEFAULT_LINE_COLOR, strokeWidth = DEFAULT_STROKE_WIDTH) {
    const svg = document.createElementNS(NAMESPACE, 'svg');
    svg.setAttribute('class', 'line');
    svg.setAttribute('aria-hidden', 'true');
    for (const [className, color, thickness] of [
      ['line-area', 'transparent', Math.max(strokeWidth, 4)],
      ['line-stroke', stroke, strokeWidth],
    ] as const) {
      const line = document.createElementNS(NAMESPACE, 'line');
      line.setAttribute('class', className);
      line.setAttribute('x2', String(width * PX_PER_MM));
      line.setAttribute('y2', String(height * PX_PER_MM));
      line.setAttribute('stroke', color);
      line.setAttribute('stroke-width', String(thickness * PX_PER_MM));
      svg.append(line);
    }
    this.root.replaceChildren(svg);
  }

  private async loadImage(image: { $asset: string }): Promise<void> {
    const { images, texts } = this.editor;
    const isCurrent = () => this.element?.kind === 'image' && this.element.image.$asset === image.$asset;
    let content: HTMLElement;
    try {
      const url = await images.load(image);
      content = h('img', { src: url, alt: '', draggable: false });
    } catch {
      content = h('div', { className: 'image-missing', title: texts['missing-image'] }, icon('image'));
    }
    if (isCurrent()) {
      content.style.setProperty('object-fit', (this.element as { fit?: string }).fit ?? 'contain');
      this.content = content;
      this.root.replaceChildren(content);
    }
  }

  // Text editing

  private openEditor(caret: Caret): void {
    const { content, editor } = this;
    if (!content) {
      return;
    }
    const startHeight = this.element!.height;
    content.contentEditable = 'true';
    // Screen readers treat everything inside an option as plain text.
    setAttribute(this.root, 'role', 'group');
    setAttribute(content, 'role', 'textbox');
    setAttribute(content, 'aria-multiline', 'true');
    setAttribute(content, 'aria-label', editor.texts.text);
    const unbind = editor.widget.bindText(content, ['pages', this.page, 'elements', this.id, 'text']);
    const grow = () => this.growWithText(startHeight);
    content.addEventListener('input', grow);
    this.root.classList.add('is-editing');
    this.closeEditor = () => {
      this.closeEditor = undefined;
      unbind();
      content.removeEventListener('input', grow);
      for (const name of ['contenteditable', 'role', 'aria-multiline', 'aria-label']) {
        content.removeAttribute(name);
      }
      content.blur();
      getSelection()?.removeAllRanges();
      this.root.classList.remove('is-editing');
      setAttribute(this.root, 'role', 'option');
      if (this.element?.kind === 'text') {
        content.textContent = this.element.text;
      }
    };
    content.focus({ preventScroll: true });
    placeCaret(content, caret);
  }

  /** Makes the box as high as its text while somebody types. A label keeps its size, because the paper has it too. */
  private growWithText(startHeight: number): void {
    const element = this.element as DocumentText;
    if (this.editor.data.pages[this.page].labels || element.rotation) {
      return;
    }
    // Not `offsetHeight`, which is rounded to whole pixels.
    const textHeight = parseFloat(getComputedStyle(this.content!).height) / PX_PER_MM;
    const height = Math.max(startHeight, heightFor(element, textHeight));
    if (height !== element.height) {
      // Not an undo step: the text has its own, and the height only follows it.
      this.editor.update({ pages: { [this.page]: { elements: { [this.id]: { height } } } } }, { history: false });
    }
  }
}

/** Fill and outline. A shadow draws the outline inside the box, without taking room from the text. */
function paint({ fill, stroke, strokeWidth = DEFAULT_STROKE_WIDTH, radius = 0 }: DocumentRect | DocumentText) {
  return {
    backgroundColor: fill ?? '',
    boxShadow: stroke ? `inset 0 0 0 ${strokeWidth * PX_PER_MM}px ${stroke}` : '',
    borderRadius: `${radius * PX_PER_MM}px`,
  };
}

function placeCaret(content: HTMLElement, caret: Caret): void {
  const selection = getSelection();
  if (!selection) {
    return;
  }
  if (typeof caret === 'object') {
    const position = positionAt(caret.clientX, caret.clientY);
    if (position && content.contains(position.node)) {
      selection.collapse(position.node, position.offset);
      return;
    }
  }
  selection.selectAllChildren(content);
  if (caret !== 'all') {
    selection.collapseToEnd();
  }
}

function positionAt(x: number, y: number): { node: Node; offset: number } | null {
  if (document.caretPositionFromPoint) {
    const position = document.caretPositionFromPoint(x, y);
    return position && { node: position.offsetNode, offset: position.offset };
  }
  const range = document.caretRangeFromPoint?.(x, y);
  return range ? { node: range.startContainer, offset: range.startOffset } : null;
}
