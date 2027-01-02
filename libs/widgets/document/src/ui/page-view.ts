import { sortByOrder } from '@upmade/widget/client';
import { labelBox } from '../labels';
import { findMargins, PX_PER_MM, type Rect } from '../layout';
import { fillIn } from '../locales';
import type { DocumentPage } from '../types';
import { iconButton } from './controls';
import { arrange, h, setAttribute } from './dom';
import type { Editor } from './editor';
import { ElementView } from './element-view';
import { drawSelection } from './overlay';
import { openMenu } from './popover';

const NAMESPACE = 'http://www.w3.org/2000/svg';

/** A page with its header. Lies in the scrolling list of all pages. */
export class PageView {
  readonly root: HTMLElement;
  /** The sheet on the screen. Everything that is measured in mm counts from its corner. */
  readonly frame: HTMLElement;
  /** What gestures draw on top, such as guides. */
  readonly feedback = h('div', { className: 'layer' });
  private readonly paper = h('div', { className: 'paper', role: 'presentation' });
  private readonly guides = document.createElementNS(NAMESPACE, 'svg');
  private readonly selection = h('div', { className: 'layer' });
  /** What to do on a page without elements. It isn't printed. */
  private readonly hint: HTMLElement;
  private readonly number = h('span', { className: 'page-number' });
  private readonly name: HTMLInputElement;
  private readonly menuButton: HTMLButtonElement;
  private readonly elements = new Map<string, ElementView>();
  private readonly unbindName: () => void;
  private page: DocumentPage | undefined;

  constructor(
    private readonly editor: Editor,
    readonly id: string,
  ) {
    const { texts, widget } = editor;
    this.name = h('input', {
      className: 'page-name',
      maxLength: 200,
      placeholder: texts.pageName,
      'aria-label': texts.pageName,
    });
    this.unbindName = widget.bindText(this.name, ['pages', id, 'name']);
    this.menuButton = iconButton('more', texts.pageOptions, () => this.openOptions());
    this.guides.setAttribute('class', 'guides');
    this.guides.setAttribute('aria-hidden', 'true');
    this.hint = h('p', { className: 'empty-hint', 'aria-hidden': 'true' }, texts.emptyPage);
    this.frame = h(
      'div',
      { className: 'page-frame', role: 'listbox', tabIndex: 0, 'aria-multiselectable': 'true' },
      this.guides,
      this.hint,
      this.paper,
      this.selection,
      this.feedback,
    );
    this.root = h(
      'section',
      { className: 'page' },
      h('header', { className: 'page-header' }, this.number, this.name, this.menuButton),
      this.frame,
    );
  }

  update(page: DocumentPage, number: number): void {
    const { editor, id } = this;
    const { texts, selection, isEditable } = editor;
    const label = fillIn(texts.pageNumber, { number });
    this.number.textContent = label;
    this.name.readOnly = !isEditable;
    this.name.hidden = !isEditable && !page.name;
    this.menuButton.hidden = !isEditable;
    const options = fillIn(texts.pageOptions, { number });
    this.menuButton.title = options;
    setAttribute(this.menuButton, 'aria-label', options);
    setAttribute(this.frame, 'aria-label', page.name ? `${label}: ${page.name}` : label);
    setAttribute(this.frame, 'aria-description', isEditable ? texts.canvasHelp : undefined);

    if (page !== this.page) {
      this.drawSheet(page);
    }
    this.page = page;
    this.hint.hidden = !isEditable || !editor.isBlank(id);
    const selected = new Set(selection?.page === id ? selection.elements : []);
    const problems = new Set(
      editor.problems
        .filter(({ page: other, problem }) => other === id && problem !== 'outside-page')
        .map(({ element }) => element),
    );
    const sorted = sortByOrder(page.elements);
    for (const [element, view] of this.elements) {
      if (!Object.hasOwn(page.elements, element)) {
        view.remove();
        this.elements.delete(element);
      }
    }
    const views = sorted.map(([element]) => {
      const view = this.elements.get(element) ?? new ElementView(editor, id, element);
      this.elements.set(element, view);
      return view;
    });
    arrange(
      this.paper,
      views.map(({ root }) => root),
    );
    const elements = sorted.filter(([element]) => selected.has(element)).map(([, element]) => element);
    // First the handles: they must not lie over a text that is opened at a point.
    this.selection.replaceChildren(...drawSelection(elements, editor.editing !== null));
    sorted.forEach(([element, item], index) =>
      views[index].update(item, {
        isSelected: selected.has(element),
        hasProblem: problems.has(element),
        isEditing: selected.has(element) && editor.editing === element,
      }),
    );
  }

  remove(): void {
    this.unbindName();
    this.elements.forEach(view => view.remove());
    this.root.remove();
  }

  /** The element on the page that stands for one in the data. */
  find(element: string): HTMLElement | undefined {
    return this.elements.get(element)?.root;
  }

  /** From a point on the screen to mm on the page. */
  toPage({ clientX, clientY }: { clientX: number; clientY: number }): { x: number; y: number } {
    const { left, top, width } = this.frame.getBoundingClientRect();
    const scale = this.page!.width / width;
    return { x: (clientX - left) * scale, y: (clientY - top) * scale };
  }

  private drawSheet(page: DocumentPage): void {
    const { style } = this.frame;
    style.setProperty('--w', String(page.width));
    style.setProperty('--h', String(page.height));
    style.backgroundColor = page.background ?? '#ffffff';
    this.paper.style.width = `${page.width * PX_PER_MM}px`;
    this.paper.style.height = `${page.height * PX_PER_MM}px`;
    const { top, right, left } = findMargins(page);
    this.hint.style.setProperty('--y', String(top));
    this.hint.style.setProperty('--x', String(left));
    this.hint.style.setProperty('--w', String(page.width - left - right));
    if (page.labels !== this.page?.labels || page.margins !== this.page?.margins || !this.page) {
      this.guides.replaceChildren(...this.drawGuides(page));
    }
    this.guides.setAttribute('viewBox', `0 0 ${page.width} ${page.height}`);
  }

  /** The outlines of the labels, or else the margins. Neither of them is printed. */
  private drawGuides({ width, height, labels, margins }: DocumentPage): SVGElement[] {
    if (labels) {
      return Array.from({ length: labels.columns * labels.rows }, (_, index) => createRect(labelBox(labels, index), 1));
    }
    if (margins) {
      const { left, top, right, bottom } = margins;
      return [createRect({ x: left, y: top, width: width - left - right, height: height - top - bottom }, 0)];
    }
    return [];
  }

  private openOptions(): void {
    const { editor, id, menuButton } = this;
    const { texts } = editor;
    const position = editor.pages.findIndex(([other]) => other === id);
    openMenu(menuButton, [
      { icon: 'plus', text: texts.addPageAfter, run: () => editor.addPage(id) },
      { icon: 'duplicate', text: texts.duplicate, run: () => editor.duplicatePage(id) },
      { icon: 'up', text: texts.moveUp, disabled: position === 0, run: () => editor.movePage(id, position - 1) },
      {
        icon: 'down',
        text: texts.moveDown,
        disabled: position === editor.pages.length - 1,
        run: () => editor.movePage(id, position + 1),
      },
      { icon: 'trash', text: texts.delete, isDangerous: true, run: () => editor.deletePage(id) },
    ]);
  }
}

function createRect({ x, y, width, height }: Rect, radius: number): SVGElement {
  const rect = document.createElementNS(NAMESPACE, 'rect');
  const attributes = { x, y, width: Math.max(0, width), height: Math.max(0, height), rx: radius };
  for (const [name, value] of Object.entries(attributes)) {
    rect.setAttribute(name, String(value));
  }
  return rect;
}
