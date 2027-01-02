import { elementBounds, PX_PER_MM } from '../layout';
import { arrange, h } from './dom';
import type { Editor, Viewport } from './editor';
import { icon } from './icons';
import { PageView } from './page-view';

export type Zoom = number | 'width' | 'page';

const MIN_ZOOM = 0.1;
const MAX_ZOOM = 4;
/** A small label isn't blown up to the width of the widget. */
const MAX_FIT = 1.5;

/** All pages below each other, and which part of them is visible. */
export class PagesView implements Viewport {
  readonly root: HTMLElement;
  private readonly list = h('div', { className: 'pages' });
  private readonly addButton: HTMLButtonElement;
  private readonly views = new Map<string, PageView>();
  private zoomMode: Zoom = 'width';
  private scale = 1;

  constructor(private readonly editor: Editor) {
    this.addButton = h(
      'button',
      { type: 'button', className: 'add-page', onclick: () => editor.addPage(editor.pages.at(-1)?.[0]) },
      icon('plus'),
      editor.texts.addPage,
    );
    this.root = h(
      'main',
      { className: 'workspace', onscroll: () => this.followScroll() },
      h('div', { className: 'scroll-content' }, this.list, this.addButton),
    );
    new ResizeObserver(() => this.fit()).observe(this.root);
  }

  /** The factor between 96 pixels per inch and the screen. */
  get zoom(): number {
    return this.scale;
  }

  get mode(): Zoom {
    return this.zoomMode;
  }

  update(): void {
    const { pages, isEditable } = this.editor;
    for (const [id, view] of this.views) {
      if (!Object.hasOwn(this.editor.data.pages, id)) {
        view.remove();
        this.views.delete(id);
      }
    }
    const views = pages.map(([id]) => {
      const view = this.views.get(id) ?? new PageView(this.editor, id);
      this.views.set(id, view);
      return view;
    });
    arrange(
      this.list,
      views.map(({ root }) => root),
    );
    pages.forEach(([, page], index) => views[index].update(page, index + 1));
    this.addButton.hidden = !isEditable;
    this.fit();
  }

  // Zoom

  setZoom(mode: Zoom): void {
    this.zoomMode = typeof mode === 'number' ? Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, mode)) : mode;
    this.fit();
    if (mode === 'page') {
      this.reveal(this.editor.currentPage);
    }
    this.editor.refresh();
  }

  /** Works out the zoom and keeps the middle of the view in its place. */
  private fit(): void {
    const scale = this.findScale();
    if (!scale || Math.abs(scale - this.scale) < 0.0005) {
      this.list.style.setProperty('--zoom', String(this.scale));
      return;
    }
    const { root } = this;
    const isAtTop = !root.scrollTop;
    const share = (root.scrollTop + root.clientHeight / 2) / (root.scrollHeight || 1);
    this.scale = scale;
    this.list.style.setProperty('--zoom', String(scale));
    root.scrollTop = isAtTop ? 0 : share * root.scrollHeight - root.clientHeight / 2;
    root.scrollLeft = (root.scrollWidth - root.clientWidth) / 2;
  }

  private findScale(): number | null {
    if (typeof this.zoomMode === 'number') {
      return this.zoomMode;
    }
    const { clientWidth, clientHeight } = this.root;
    const pages = this.editor.pages.map(([, page]) => page);
    if (!clientWidth || !pages.length) {
      return null;
    }
    const gutter = clientWidth < 480 ? 12 : 32;
    const width = (clientWidth - 2 * gutter) / (Math.max(...pages.map(page => page.width)) * PX_PER_MM);
    const current = this.editor.data.pages[this.editor.currentPage];
    const height = (clientHeight - 64) / (current.height * PX_PER_MM);
    const scale =
      this.zoomMode === 'page' ? Math.min(height, (clientWidth - 2 * gutter) / (current.width * PX_PER_MM)) : width;
    return Math.max(MIN_ZOOM, Math.min(MAX_FIT, scale));
  }

  // Viewport

  getCenter(page: string): { x: number; y: number } {
    const view = this.views.get(page);
    if (!view?.frame.offsetWidth) {
      const { width, height } = this.editor.data.pages[page];
      return { x: width / 2, y: height / 2 };
    }
    const frame = view.frame.getBoundingClientRect();
    const visible = this.root.getBoundingClientRect();
    const middle = (start: number, end: number, from: number, to: number) =>
      (Math.max(start, Math.min(from, end)) + Math.min(end, Math.max(to, start))) / 2;
    return view.toPage({
      clientX: middle(frame.left, frame.right, visible.left, visible.right),
      clientY: middle(frame.top, frame.bottom, visible.top, visible.bottom),
    });
  }

  reveal(page: string, element?: string): void {
    const view = this.views.get(page);
    const item = element && this.editor.data.pages[page].elements[element];
    if (!view) {
      return;
    }
    if (!item) {
      view.root.scrollIntoView({ block: 'start' });
      return;
    }
    // The element may be cut off at the edge of its page, so the place is worked out.
    const { left, top } = view.frame.getBoundingClientRect();
    const visible = this.root.getBoundingClientRect();
    const bounds = elementBounds(item);
    const scale = this.scale * PX_PER_MM;
    this.root.scrollBy({
      left: left + (bounds.x + bounds.width / 2) * scale - (visible.left + visible.width / 2),
      top: top + (bounds.y + bounds.height / 2) * scale - (visible.top + visible.height / 2),
    });
  }

  focus(): void {
    const { selection, currentPage } = this.editor;
    const view = this.views.get(selection?.page ?? currentPage);
    const target = (selection && view?.find(selection.elements.at(-1)!)) ?? view?.frame;
    target?.focus({ preventScroll: true });
  }

  /** Scrolls only if the middle of the element isn't visible. */
  revealIfHidden(page: string, element: string): void {
    const view = this.views.get(page);
    const item = this.editor.data.pages[page].elements[element];
    if (!view) {
      return;
    }
    const { y, height } = elementBounds(item);
    const middle = view.frame.getBoundingClientRect().top + (y + height / 2) * this.scale * PX_PER_MM;
    const { top, bottom } = this.root.getBoundingClientRect();
    if (middle < top || middle > bottom) {
      this.reveal(page, element);
    }
  }

  // Finding pages

  /** The page that a sheet on the screen belongs to. */
  pageOf(frame: Element): string | undefined {
    return [...this.views.values()].find(view => view.frame === frame)?.id;
  }

  get(page: string): PageView | undefined {
    return this.views.get(page);
  }

  /** The page under a point on the screen. */
  pageAt({ clientX, clientY }: { clientX: number; clientY: number }): PageView | undefined {
    return this.editor.pages
      .map(([id]) => this.views.get(id)!)
      .find(({ frame }) => {
        const { left, right, top, bottom } = frame.getBoundingClientRect();
        return clientX >= left && clientX <= right && clientY >= top && clientY <= bottom;
      });
  }

  /** The page at the height of a point, or the nearest one. */
  pageNear({ clientY }: { clientY: number }): PageView | undefined {
    const distance = ({ frame }: PageView) => {
      const { top, bottom } = frame.getBoundingClientRect();
      return Math.max(top - clientY, clientY - bottom, 0);
    };
    return [...this.views.values()].sort((a, b) => distance(a) - distance(b))[0];
  }

  /** The page that fills most of the view is the current one. */
  private followScroll(): void {
    const visible = this.root.getBoundingClientRect();
    let most = 0;
    let current = this.editor.currentPage;
    for (const [id] of this.editor.pages) {
      const { top, bottom } = this.views.get(id)!.root.getBoundingClientRect();
      const height = Math.min(bottom, visible.bottom) - Math.max(top, visible.top);
      if (height > most + 1) {
        most = height;
        current = id;
      }
    }
    if (current !== this.editor.currentPage) {
      this.editor.currentPage = current;
      this.editor.refresh();
    }
  }
}
