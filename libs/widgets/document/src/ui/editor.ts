import { newId, sortByOrder, type UpmadeWidgetClient, type UpmadeWidgetPatch } from '@upmade/widget/client';
import {
  addImage,
  addPage,
  alignElements,
  checkLayout,
  deletePage,
  duplicatePage,
  fillLabels,
  insertElements,
  movePage,
  moveToPage,
  patchElements,
  pickElements,
  reorderElements,
  type ActionResult,
  type Alignment,
  type StackingMove,
} from '../actions';
import type { FontLibrary } from '../font-library';
import { fontOf } from '../fonts';
import type { ImageLibrary } from '../image-library';
import {
  elementBounds,
  findMargins,
  intersects,
  keepReachable,
  PX_PER_MM,
  PX_PER_PT,
  round,
  type Rect,
} from '../layout';
import type { Texts } from '../locales';
import {
  TEXT_DEFAULTS,
  type DocumentData,
  type DocumentElement,
  type DocumentPage,
  type DocumentPatch,
  type DocumentText,
  type DocumentTypes,
  type FillLabelsInput,
  type LayoutProblem,
} from '../types';

export interface Selection {
  readonly page: string;
  readonly elements: readonly string[];
}

/** Where the caret goes when a text is opened: everything selected, at the end, or at a point on the screen. */
export type Caret = 'all' | 'end' | { clientX: number; clientY: number };

/** What the commands need to know about the visible pages. */
export interface Viewport {
  /** The middle of what is visible of a page, in mm. */
  getCenter(page: string): { x: number; y: number };
  /** Scrolls to a page, or to one of its elements. */
  reveal(page: string, element?: string): void;
  /** Scrolls to an element if it isn't visible. */
  revealIfHidden(page: string, element: string): void;
  /** Puts the keyboard focus on the selection, or on the page if there is none. */
  focus(): void;
}

const NEW_TEXT_STYLE = { kind: 'text', fontSize: 12 } as const;
const NEW_TEXT_WIDTH = 80;
/** Of one line of a new text, in mm. */
const LINE_HEIGHT = round((NEW_TEXT_STYLE.fontSize * TEXT_DEFAULTS.lineHeight * PX_PER_PT) / PX_PER_MM) + 0.5;
const NEW_SHAPES = {
  rect: { kind: 'rect', width: 50, height: 30, fill: '#dfe3e8' },
  line: { kind: 'line', width: 60, height: 0, strokeWidth: 0.5 },
} as const;
/** How long a sentence in the status bar stays, in milliseconds. */
const NOTICE_TIME = 8000;
/** Keys pressed shortly after each other are one undo step. */
const NUDGE_PAUSE = 1000;

/** Turned boxes don't grow: their top edge would move. */
const isUpright = (element: DocumentElement): element is DocumentText => element.kind === 'text' && !element.rotation;

/** The height of a box for lines that are `height` mm high together. */
export function heightFor(text: DocumentText, height: number): number {
  return Math.ceil((height + 2 * (text.padding ?? TEXT_DEFAULTS.padding)) * 10 - 0.5) / 10;
}

/** What the person is doing in this document, and everything they can do with it. */
export class Editor {
  selection: Selection | null = null;
  /** The text that is open, one of the selection. */
  editing: string | null = null;
  /** The page the person looks at. New elements go there. */
  currentPage = '';
  problems: readonly LayoutProblem[] = [];
  notice = '';
  viewport!: Viewport;
  private readonly listeners = new Set<() => void>();
  private nextCaret: Caret = 'end';
  private noticeTimer: ReturnType<typeof setTimeout> | undefined;
  private nudge = { group: '', time: 0, selection: null as Selection | null };

  constructor(
    readonly widget: UpmadeWidgetClient<DocumentTypes>,
    readonly fonts: FontLibrary,
    readonly images: ImageLibrary,
    readonly texts: Texts,
  ) {
    this.followData();
  }

  get data(): DocumentData {
    return this.widget.data.get();
  }

  get pages(): [id: string, page: DocumentPage][] {
    return sortByOrder(this.data.pages);
  }

  get isEditable(): boolean {
    return !this.widget.context.readOnly;
  }

  /** The selected elements from bottom to top. */
  get selected(): [id: string, element: DocumentElement][] {
    const page = this.selection && this.data.pages[this.selection.page];
    return page ? pickElements(page, this.selection!.elements) : [];
  }

  /** Calls `listener` after every change of the data, the selection or anything else that is shown. */
  subscribe(listener: () => void): void {
    this.listeners.add(listener);
  }

  /** Shows the current state. Call it after the data or the context has changed. */
  refresh(): void {
    this.followData();
    for (const listener of this.listeners) {
      listener();
    }
  }

  /** Lets go of everything that isn't there any more, because somebody else deleted it. */
  private followData(): void {
    const { pages } = this.data;
    if (!Object.hasOwn(pages, this.currentPage)) {
      this.currentPage = this.pages[0]?.[0] ?? '';
    }
    if (this.selection) {
      const elements = pages[this.selection.page]?.elements ?? {};
      const left = this.selection.elements.filter(id => Object.hasOwn(elements, id));
      if (!left.length || !this.isEditable) {
        this.selection = null;
      } else if (left.length < this.selection.elements.length) {
        this.selection = { page: this.selection.page, elements: left };
      }
    }
    if (this.editing && !this.selection?.elements.includes(this.editing)) {
      this.editing = null;
    }
  }

  // Selection

  select(page: string, elements: readonly string[]): void {
    this.stopEditing();
    this.selection = elements.length && this.isEditable ? { page, elements } : null;
    this.currentPage = page;
    this.refresh();
  }

  selectAll(page: string): void {
    this.select(
      page,
      sortByOrder(this.data.pages[page].elements).map(([id]) => id),
    );
    this.viewport.focus();
  }

  clearSelection(): void {
    this.stopEditing();
    this.selection = null;
    this.refresh();
  }

  /** Opens the selected text, if it is the only selected element. */
  edit(caret: Caret): void {
    const [selected, ...others] = this.selected;
    if (selected?.[1].kind === 'text' && !others.length && this.isEditable) {
      this.nextCaret = caret;
      this.editing = selected[0];
      this.refresh();
    }
  }

  get caret(): Caret {
    return this.nextCaret;
  }

  /** Closes the open text. An empty one is deleted. */
  stopEditing(): void {
    const id = this.editing;
    if (!id) {
      return;
    }
    this.editing = null;
    const page = this.selection!.page;
    const element = this.data.pages[page].elements[id];
    if (element.kind === 'text' && !element.text.trim()) {
      this.update(patchElements(page, [id], null));
    } else {
      this.refresh();
    }
  }

  // Changes

  update(patch: DocumentPatch, options?: { group?: string; history?: boolean }): void {
    void this.widget.data.update(patch, options);
  }

  private commit<R>({ patches, result }: ActionResult<R>, group = newId()): R {
    for (const patch of patches) {
      this.update(patch, { group });
    }
    return result;
  }

  /** Changes all selected elements of the given kinds. */
  change(patch: UpmadeWidgetPatch<DocumentElement>, group?: string): void {
    if (this.selection) {
      this.update(patchElements(this.selection.page, this.selection.elements, patch), { group });
    }
  }

  /** Changes the style of the selected texts. Their boxes grow if the text needs it. */
  changeText(patch: UpmadeWidgetPatch<DocumentText>, group = newId()): void {
    this.change(patch, group);
    void this.fitTexts(group);
  }

  /** Makes the boxes of the selected texts high enough. A label keeps its size, because the paper has it too. */
  async fitTexts(group: string): Promise<void> {
    const { selection, selected } = this;
    if (!selection || this.data.pages[selection.page].labels) {
      return;
    }
    const texts = selected.filter((item): item is [string, DocumentText] => isUpright(item[1]));
    await this.fonts.loadFor(texts.map(([, text]) => text));
    const measured = this.fonts.measure(texts.map(([, text]) => text));
    const elements = this.data.pages[selection.page]?.elements ?? {};
    const heights = texts.flatMap(([id, text], index) => {
      const height = heightFor(text, measured[index].height);
      return elements[id] === text && height > text.height ? [[id, { height }]] : [];
    });
    if (heights.length) {
      this.update({ pages: { [selection.page]: { elements: Object.fromEntries(heights) } } }, { group });
    }
  }

  changePage(patch: UpmadeWidgetPatch<DocumentPage>, group?: string): void {
    this.update({ pages: { [this.currentPage]: patch } }, { group });
  }

  insertText(box?: Rect, style: Partial<DocumentElement> = {}, text = this.texts.newText): void {
    const page = this.getTargetPage();
    const place = box ?? this.findPlace(Math.min(NEW_TEXT_WIDTH, round(page.width * 0.6)), LINE_HEIGHT);
    this.insert([{ ...NEW_TEXT_STYLE, order: 0, ...place, ...style, text } as DocumentElement]);
    this.edit('all');
  }

  /** Whether nothing is on a page yet, and somebody can just start to write there. */
  isBlank(page: string): boolean {
    const { elements, labels } = this.data.pages[page] ?? {};
    return !!elements && !labels && !Object.keys(elements).length;
  }

  /** Opens a text with the full width between the margins, at the top or at the first gap between what is there. */
  startText(text = ''): void {
    const page = this.getTargetPage();
    if (page.labels) {
      this.insertText(undefined, {}, text);
      return;
    }
    const { left, top, right, bottom } = findMargins(page);
    const width = round(Math.max(10, page.width - left - right));
    let y = top;
    const taken = Object.values(page.elements).filter(element => element.kind !== 'rect');
    for (const bounds of taken.map(elementBounds).sort((a, b) => a.y - b.y)) {
      if (intersects({ x: left, y, width, height: LINE_HEIGHT }, bounds)) {
        y = bounds.y + bounds.height;
      }
    }
    const hasRoom = y + LINE_HEIGHT <= page.height - bottom;
    const box = { x: left, y: round(hasRoom ? y : top), width, height: LINE_HEIGHT };
    const group = newId();
    this.insert([{ ...NEW_TEXT_STYLE, order: 0, ...box, text }], 0, group);
    this.viewport.revealIfHidden(this.currentPage, this.selection!.elements[0]);
    void this.fitTexts(group);
    this.edit('end');
  }

  insertShape(kind: keyof typeof NEW_SHAPES): void {
    const shape = NEW_SHAPES[kind];
    const size = { width: Math.min(shape.width, this.getTargetPage().width / 2), height: shape.height };
    this.insert([{ ...shape, order: 0, ...this.findPlace(size.width, size.height), ...size }]);
  }

  /** Stores files as images and puts them on the page, in the middle or around a point. */
  async insertImages(files: readonly Blob[], point?: { x: number; y: number }): Promise<void> {
    for (const file of files) {
      const stored = await this.storeImage(file);
      if (!stored) {
        continue;
      }
      this.getTargetPage();
      const { image, size } = stored;
      const { page, element } = this.commitImage({ page: this.currentPage, image }, size, point);
      this.select(page, [element]);
    }
    this.viewport.focus();
  }

  private commitImage(
    input: { page: string; image: { $asset: string } },
    size: { width: number; height: number },
    point: { x: number; y: number } | undefined,
  ): { page: string; element: string } {
    const { patches, result } = addImage(this.data, input, size, newId);
    const added = patches[0].pages![result.page]!.elements![result.element] as DocumentElement;
    const { x, y } = point
      ? { x: point.x - added.width / 2, y: point.y - added.height / 2 }
      : this.findPlace(added.width, added.height);
    this.update(
      patchElements(result.page, [result.element], { ...added, x: round(x), y: round(y) } as DocumentElement),
    );
    return result;
  }

  async replaceImage(file: Blob): Promise<void> {
    const target = this.selection;
    const stored = await this.storeImage(file);
    if (stored && target) {
      this.update(patchElements(target.page, target.elements, { image: stored.image }));
    }
  }

  private async storeImage(file: Blob) {
    try {
      return await this.images.add(file);
    } catch (error) {
      console.warn(error);
      this.notify(this.texts.imageFailed);
      return null;
    }
  }

  /** Puts copied elements on the current page, a little shifted if they would hide the originals. */
  paste(elements: readonly DocumentElement[]): void {
    const page = this.getTargetPage();
    const isTaken = (offset: number) =>
      Object.values(page.elements).some(
        ({ x, y }) => x === round(elements[0].x + offset) && y === round(elements[0].y + offset),
      );
    let offset = 0;
    while (isTaken(offset)) {
      offset += 5;
    }
    this.insert(elements, offset);
  }

  duplicate(): void {
    this.paste(this.selected.map(([, element]) => element));
  }

  private insert(elements: readonly DocumentElement[], offset = 0, group?: string): void {
    const page = this.currentPage;
    const added = this.commit(insertElements(this.data, page, elements, newId, offset), group).elements;
    this.select(page, added);
    this.viewport.focus();
  }

  delete(): void {
    const { selection } = this;
    if (selection) {
      this.editing = null;
      this.update(patchElements(selection.page, selection.elements, null));
      this.viewport.focus();
    }
  }

  reorder(move: StackingMove): void {
    const { page, elements } = this.selection!;
    this.update(reorderElements(this.data, page, elements, move));
  }

  align(alignment: Alignment): void {
    const { page, elements } = this.selection!;
    this.update(alignElements(this.data, page, elements, alignment));
  }

  /** Moves the selection a little, as with the arrow keys. */
  moveBy(dx: number, dy: number): void {
    const { selection, nudge } = this;
    const now = Date.now();
    if (nudge.selection !== selection || now - nudge.time > NUDGE_PAUSE) {
      nudge.group = newId();
    }
    nudge.selection = selection;
    nudge.time = now;
    const moved = this.selected.map(([id, { x, y }]) => [id, { x: round(x + dx), y: round(y + dy) }]);
    this.update({ pages: { [selection!.page]: { elements: Object.fromEntries(moved) } } }, { group: nudge.group });
    this.keepOnPage(nudge.group);
  }

  /** Moves the selection to another page. `shift` is the distance between the corners of both pages in mm. */
  moveSelectionTo(page: string, shift: { dx: number; dy: number }, group: string): void {
    const { page: from, elements } = this.selection!;
    const { patches, result } = moveToPage(this.data, from, elements, page, shift, newId);
    patches.forEach(patch => this.update(patch, { group }));
    this.select(page, result.elements);
    this.viewport.focus();
  }

  // Pages

  /** Puts one text on each label of a sheet and adds the pages for it. */
  async fillLabels(input: FillLabelsInput): Promise<void> {
    await this.fonts.load(fontOf(input));
    this.showPage(this.commit(fillLabels(this.data, input, newId, texts => this.fonts.measure(texts))).pages[0]);
  }

  addPage(after = this.currentPage): void {
    const input = Object.hasOwn(this.data.pages, after) ? { after } : {};
    this.showPage(this.commit(addPage(this.data, input, newId)).page);
  }

  duplicatePage(page: string): void {
    this.showPage(this.commit(duplicatePage(this.data, page, newId)).page);
  }

  movePage(page: string, position: number): void {
    this.update(movePage(this.data, page, position));
    this.showPage(page);
  }

  deletePage(page: string): void {
    this.update(deletePage(page));
  }

  showPage(page: string): void {
    this.clearSelection();
    this.currentPage = page;
    this.viewport.reveal(page);
    this.refresh();
  }

  /** The current page. A document without pages gets one. */
  private getTargetPage(): DocumentPage {
    if (!this.currentPage) {
      this.currentPage = this.commit(addPage(this.data, {}, newId)).page;
    }
    return this.data.pages[this.currentPage];
  }

  /** A place in the middle of what is visible, next to an element that is already there. */
  private findPlace(width: number, height: number): Rect {
    const page = this.getTargetPage();
    const center = this.viewport.getCenter(this.currentPage);
    const limit = (value: number, room: number) => round(Math.max(0, Math.min(value, room)));
    let x = limit(center.x - width / 2, page.width - width);
    let y = limit(center.y - height / 2, page.height - height);
    while (Object.values(page.elements).some(element => element.x === x && element.y === y)) {
      x = round(x + 5);
      y = round(y + 5);
    }
    return { x, y, width, height };
  }

  // Messages

  /** Shows a sentence in the status bar for a while. */
  notify(text: string, time = NOTICE_TIME): void {
    clearTimeout(this.noticeTimer);
    this.notice = text;
    this.refresh();
    if (text) {
      this.noticeTimer = setTimeout(() => this.notify(''), time);
    }
  }

  async findProblems(): Promise<void> {
    const { data } = this;
    const [measured, missingImages] = await Promise.all([this.fonts.measureAll(data), this.images.findMissing(data)]);
    if (data === this.data) {
      this.problems = checkLayout(data, measured, missingImages);
      this.refresh();
    }
  }

  /** Brings elements back onto the page that were dragged off it. */
  keepOnPage(group: string): void {
    const { selection, selected } = this;
    const page = selection && this.data.pages[selection.page];
    if (!page) {
      return;
    }
    const moved = selected.flatMap(([id, element]) => {
      const { dx, dy } = keepReachable(elementBounds(element), page);
      return dx || dy ? [[id, { x: round(element.x + dx), y: round(element.y + dy) }]] : [];
    });
    if (moved.length) {
      this.update({ pages: { [selection.page]: { elements: Object.fromEntries(moved) } } }, { group });
    }
  }
}
