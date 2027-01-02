import type { UpmadeWidgetPatch } from '@upmade/widget';
import { sortByOrder } from '@upmade/widget/client';
import { elementBounds, fitInto, PAGE_SIZES, PX_PER_MM, PX_PER_PT, round, unionRect, type Size } from './layout';
import { isLabelPreset, LABEL_SHEETS, labelBox, resolveLabelSheet } from './labels';
import type { MeasuredText } from './measure';
import { orderAt } from './order';
import {
  TEXT_DEFAULTS,
  type AddImageInput,
  type AddPageInput,
  type DocumentData,
  type DocumentElement,
  type DocumentPage,
  type DocumentPatch,
  type DocumentText,
  type FillLabelsInput,
  type FillLabelsResult,
  type LabelSheet,
  type LayoutProblem,
  type TextStyle,
} from './types';

/** What an action wants to change, and what it reports back. */
export interface ActionResult<R> {
  patches: DocumentPatch[];
  result: R;
}

type NewId = () => string;
/** The parts of `MeasuredText` that reports need. */
type TextCheck = Pick<MeasuredText, 'overflows' | 'missing'>;
type Measure = (texts: readonly DocumentText[]) => readonly TextCheck[];

/** In points. Smaller addresses are hard to read. */
const MIN_LABEL_FONT_SIZE = 6;
/** Ignores rounding differences, in mm. */
const TOLERANCE = 0.1;

/** Adds an empty page. Without a size it gets the size and the margins of the page before it. */
export function addPage(data: DocumentData, input: AddPageInput, newId: NewId): ActionResult<{ page: string }> {
  const pages = sortByOrder(data.pages);
  const before = input.after === undefined ? pages.length - 1 : pages.findIndex(([id]) => id === input.after);
  if (input.after !== undefined && before < 0) {
    throw new Error(`There is no page "${input.after}".`);
  }
  const { order, renumbered } = orderAt(pages, before + 1);
  const id = newId();
  const neighbour = pages[before]?.[1];
  const page: DocumentPage = { order, ...pageSize(input, neighbour), elements: {} };
  if (input.name) {
    page.name = input.name;
  }
  if (neighbour?.margins && input.size === undefined && input.width === undefined) {
    page.margins = neighbour.margins;
  }
  return { patches: [{ pages: { ...renumbered, [id]: page } }], result: { page: id } };
}

function pageSize(input: AddPageInput, neighbour: Size | undefined): Size {
  if ((input.width === undefined) !== (input.height === undefined)) {
    throw new Error('Give both "width" and "height", or "size".');
  }
  const { width, height } =
    input.width !== undefined && input.height !== undefined
      ? { width: input.width, height: input.height }
      : input.size
        ? PAGE_SIZES[input.size]
        : (neighbour ?? PAGE_SIZES.a4);
  const turned =
    (input.orientation === 'landscape' && width < height) || (input.orientation === 'portrait' && width > height);
  return turned ? { width: height, height: width } : { width, height };
}

/**
 * Puts one text on each label and adds as many pages as needed. An empty last page is used first, so that a new
 * document doesn't start with a blank sheet. `measure` finds the texts that don't fit.
 */
export function fillLabels(
  data: DocumentData,
  input: FillLabelsInput,
  newId: NewId,
  measure: Measure,
): ActionResult<FillLabelsResult> {
  const sheet = findSheet(input);
  const { pageWidth, pageHeight, ...labels } = sheet;
  const perPage = sheet.columns * sheet.rows;
  const skip = input.skip ?? 0;
  if (skip >= perPage) {
    throw new Error(`"skip" must be less than ${perPage}, the number of labels on a sheet.`);
  }
  const texts = input.texts.map(text => text.replace(/\r\n?/g, '\n').trimEnd());
  const padding = labelPadding(sheet);
  const style = {
    verticalAlign: 'middle',
    padding,
    ...(input.fontFamily && { fontFamily: input.fontFamily }),
    ...(input.bold && { bold: true }),
    ...(input.align && { align: input.align }),
  } as const;
  const fontSize = input.fontSize ?? labelFontSize(sheet, texts.filter(Boolean), style, measure);

  const sorted = sortByOrder(data.pages);
  const last = sorted.at(-1);
  const blank = last && !Object.keys(last[1].elements).length ? last : null;
  const firstOrder = blank ? blank[1].order : (last?.[1].order ?? 0) + 1;
  const pages: { [id: string]: DocumentPage } = {};
  const filled: { index: number; element: DocumentText }[] = [];

  for (let start = 0; start < skip + texts.length; start += perPage) {
    const number = start / perPage;
    const elements: { [id: string]: DocumentElement } = {};
    for (let label = Math.max(0, skip - start); label < perPage; label++) {
      const index = start + label - skip;
      if (index >= texts.length) {
        break;
      }
      if (!texts[index]) {
        continue;
      }
      const element: DocumentText = {
        kind: 'text',
        order: label + 1,
        ...labelBox(sheet, label),
        text: texts[index],
        fontSize,
        ...style,
      };
      elements[newId()] = element;
      filled.push({ index, element });
    }
    const id = number === 0 && blank ? blank[0] : newId();
    pages[id] = { order: firstOrder + number, width: pageWidth, height: pageHeight, labels, elements };
  }

  const checks = measure(filled.map(({ element }) => element));
  return {
    patches: [{ pages }],
    result: {
      labels: filled.length,
      pages: Object.keys(pages),
      fontSize,
      overflowing: filled.filter((_, position) => checks[position].overflows).map(({ index }) => index),
      missingCharacters: uniqueCharacters(checks),
    },
  };
}

function findSheet({ preset, grid }: FillLabelsInput): LabelSheet {
  if (!preset === !grid) {
    throw new Error('Give either "preset" or "grid".');
  }
  if (grid) {
    return resolveLabelSheet(grid);
  }
  if (!isLabelPreset(preset!)) {
    throw new Error(`Unknown label sheet "${preset}". Use "grid" for other sheets.`);
  }
  return LABEL_SHEETS[preset];
}

function labelPadding(sheet: LabelSheet): number {
  return Math.min(3, round(sheet.width / 10), round(sheet.height / 10));
}

/**
 * The largest size up to the default at which every text fits on its label. If one is too long even for the smallest
 * size, the others don't shrink for it: only the number of lines counts then.
 */
function labelFontSize(
  sheet: LabelSheet,
  texts: readonly string[],
  style: TextStyle & { padding: number },
  measure: Measure,
): number {
  const lines = texts.reduce((most, text) => Math.max(most, text.split('\n').length), 1);
  const lineHeight = ((sheet.height - 2 * style.padding) * PX_PER_MM) / PX_PER_PT / lines;
  const fitting = Math.floor((lineHeight / TEXT_DEFAULTS.lineHeight) * 2) / 2;
  const largest = Math.max(MIN_LABEL_FONT_SIZE, Math.min(TEXT_DEFAULTS.fontSize, fitting));

  let elements = texts.map((text): DocumentText => ({
    kind: 'text',
    order: 1,
    ...labelBox(sheet, 0),
    ...style,
    text,
    fontSize: largest,
  }));
  for (let fontSize = largest; fontSize >= MIN_LABEL_FONT_SIZE; fontSize -= 0.5) {
    const sized = elements.map(element => ({ ...element, fontSize }));
    const checks = measure(sized);
    elements = sized.filter((_, index) => checks[index].overflows);
    if (!elements.length) {
      return fontSize;
    }
  }
  return largest;
}

const uniqueCharacters = (checks: readonly TextCheck[]) =>
  [...new Set(checks.flatMap(check => check.missing))].join('');

/**
 * Places an image that is already stored. Without a position it lies in the middle of the page; without a size it
 * keeps its own, at most 80 % of the page.
 */
export function addImage(
  data: DocumentData,
  input: Omit<AddImageInput, 'svg' | 'image'> & Required<Pick<AddImageInput, 'image'>>,
  naturalPixels: Size,
  newId: NewId,
): ActionResult<{ page: string; element: string }> {
  const pageId = input.page ?? sortByOrder(data.pages).at(-1)?.[0];
  if (pageId === undefined) {
    throw new Error('The document has no pages. Add one first.');
  }
  const page = getPage(data, pageId);
  const natural = { width: naturalPixels.width / PX_PER_MM, height: naturalPixels.height / PX_PER_MM };
  const room = {
    width: input.width ?? (input.height === undefined ? Math.min(natural.width, page.width * 0.8) : Infinity),
    height: input.height ?? (input.width === undefined ? Math.min(natural.height, page.height * 0.8) : Infinity),
  };
  const size = input.width !== undefined && input.height !== undefined ? room : fitInto(natural, room);
  const width = round(size.width);
  const height = round(size.height);
  const id = newId();
  const element: DocumentElement = {
    kind: 'image',
    order: topOrder(page) + 1,
    x: input.x ?? round((page.width - width) / 2),
    y: input.y ?? round((page.height - height) / 2),
    width,
    height,
    image: input.image,
  };
  return { patches: [{ pages: { [pageId]: { elements: { [id]: element } } } }], result: { page: pageId, element: id } };
}

/**
 * Lists what a reader of the data can't see. Texts that aren't in `texts` are not checked for their content.
 * `missingImages` has the ids of images that can't be shown.
 */
export function checkLayout(
  data: DocumentData,
  texts: ReadonlyMap<DocumentText, TextCheck>,
  missingImages: ReadonlySet<string>,
): LayoutProblem[] {
  const problems: LayoutProblem[] = [];
  for (const [page, { width, height, elements }] of sortByOrder(data.pages)) {
    for (const [element, item] of sortByOrder(elements)) {
      const check = item.kind === 'text' ? texts.get(item) : undefined;
      if (check?.overflows) {
        problems.push({ page, element, problem: 'text-overflow' });
      }
      const bounds = elementBounds(item);
      const right = bounds.x + bounds.width;
      const bottom = bounds.y + bounds.height;
      // Pictures and shapes often run over the edge on purpose.
      const isOutside =
        item.kind === 'text'
          ? bounds.x < -TOLERANCE || bounds.y < -TOLERANCE || right > width + TOLERANCE || bottom > height + TOLERANCE
          : bounds.x >= width || bounds.y >= height || right <= 0 || bottom <= 0;
      if (isOutside) {
        problems.push({ page, element, problem: 'outside-page' });
      }
      if (check?.missing.length) {
        problems.push({ page, element, problem: 'missing-characters', characters: check.missing.join('') });
      }
      if (item.kind === 'image' && missingImages.has(item.image.$asset)) {
        problems.push({ page, element, problem: 'missing-image' });
      }
    }
  }
  return problems;
}

/** Moves a page to another position, counted from 0. */
export function movePage(data: DocumentData, pageId: string, position: number): DocumentPatch {
  getPage(data, pageId);
  const others = sortByOrder(data.pages).filter(([id]) => id !== pageId);
  const { order, renumbered } = orderAt(others, Math.max(0, Math.min(position, others.length)));
  return { pages: { ...renumbered, [pageId]: { order } } };
}

/** Copies a page with everything on it and puts the copy after it. */
export function duplicatePage(data: DocumentData, pageId: string, newId: NewId): ActionResult<{ page: string }> {
  const page = getPage(data, pageId);
  const pages = sortByOrder(data.pages);
  const { order, renumbered } = orderAt(pages, pages.findIndex(([id]) => id === pageId) + 1);
  const copy = { ...page, order, elements: withNewIds(Object.values(page.elements), newId) };
  const id = newId();
  return { patches: [{ pages: { ...renumbered, [id]: copy } }], result: { page: id } };
}

export function deletePage(pageId: string): DocumentPatch {
  return { pages: { [pageId]: null } };
}

/** Adds elements on top of a page, shifted by `offset` mm to the right and down. They keep their order. */
export function insertElements(
  data: DocumentData,
  pageId: string,
  elements: readonly DocumentElement[],
  newId: NewId,
  offset = 0,
): ActionResult<{ elements: string[] }> {
  const top = topOrder(getPage(data, pageId));
  const added = withNewIds(
    elements.map((element, index) => ({
      ...element,
      order: top + index + 1,
      x: round(element.x + offset),
      y: round(element.y + offset),
    })),
    newId,
  );
  return { patches: [{ pages: { [pageId]: { elements: added } } }], result: { elements: Object.keys(added) } };
}

/** Moves elements to another page, shifted by what lies between the corners of both pages. They get new ids. */
export function moveToPage(
  data: DocumentData,
  from: string,
  elementIds: readonly string[],
  to: string,
  shift: { dx: number; dy: number },
  newId: NewId,
): ActionResult<{ elements: string[] }> {
  const moved = pickElements(getPage(data, from), elementIds).map(([, element]) => ({
    ...element,
    x: element.x + shift.dx,
    y: element.y + shift.dy,
  }));
  const { patches, result } = insertElements(data, to, moved, newId);
  return { patches: [patchElements(from, elementIds, null), ...patches], result };
}

/** The same change for several elements. `null` deletes them. */
export function patchElements(
  pageId: string,
  elementIds: readonly string[],
  patch: UpmadeWidgetPatch<DocumentElement> | null,
): DocumentPatch {
  return { pages: { [pageId]: { elements: Object.fromEntries(elementIds.map(id => [id, patch])) } } };
}

export type StackingMove = 'front' | 'forward' | 'backward' | 'back';

/** Changes which elements lie on top. `forward` and `backward` move past one other element. */
export function reorderElements(
  data: DocumentData,
  pageId: string,
  elementIds: readonly string[],
  move: StackingMove,
): DocumentPatch {
  const page = getPage(data, pageId);
  const sorted = sortByOrder(page.elements);
  const moved = pickElements(page, elementIds);
  const orders = new Map<string, number>();
  if (move === 'front') {
    moved.forEach(([id], index) => orders.set(id, topOrder(page) + index + 1));
  } else if (move === 'back') {
    const bottom = sorted[0]?.[1].order ?? 0;
    moved.forEach(([id], index) => orders.set(id, bottom - moved.length + index));
  } else {
    const ids = moveByOne(
      sorted.map(([id]) => id),
      new Set(elementIds),
      move === 'forward' ? 1 : -1,
    );
    const values = sorted.map(([, element]) => element.order);
    const areDistinct = values.every((value, index) => index === 0 || value > values[index - 1]);
    ids.forEach((id, index) => orders.set(id, areDistinct ? values[index] : index + 1));
  }
  const changes = [...orders].filter(([id, order]) => page.elements[id].order !== order);
  return { pages: { [pageId]: { elements: Object.fromEntries(changes.map(([id, order]) => [id, { order }])) } } };
}

/** Moves the selected ids past their next unselected neighbour. Selected ones at the end of the list stay there. */
function moveByOne(ids: string[], selected: ReadonlySet<string>, direction: 1 | -1): string[] {
  const list = direction === 1 ? ids : [...ids].reverse();
  for (let index = list.length - 2; index >= 0; index--) {
    if (selected.has(list[index]) && !selected.has(list[index + 1])) {
      [list[index], list[index + 1]] = [list[index + 1], list[index]];
    }
  }
  return direction === 1 ? list : list.reverse();
}

export type Alignment = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';

/** Lines elements up with each other, or a single one with its page. */
export function alignElements(
  data: DocumentData,
  pageId: string,
  elementIds: readonly string[],
  alignment: Alignment,
): DocumentPatch {
  const page = getPage(data, pageId);
  const picked = pickElements(page, elementIds).map(([id, element]) => ({
    id,
    element,
    bounds: elementBounds(element),
  }));
  const frame =
    picked.length === 1
      ? { x: 0, y: 0, width: page.width, height: page.height }
      : unionRect(picked.map(({ bounds }) => bounds));
  const isHorizontal = alignment === 'left' || alignment === 'center' || alignment === 'right';
  const axis = isHorizontal ? 'x' : 'y';
  const extent = isHorizontal ? 'width' : 'height';
  const share = { left: 0, top: 0, center: 0.5, middle: 0.5, right: 1, bottom: 1 }[alignment];
  const elements = picked.flatMap(({ id, element, bounds }) => {
    const position = round(element[axis] + frame![axis] + (frame![extent] - bounds[extent]) * share - bounds[axis]);
    return position === element[axis] ? [] : [[id, { [axis]: position }]];
  });
  return { pages: { [pageId]: { elements: Object.fromEntries(elements) } } };
}

function getPage(data: DocumentData, pageId: string): DocumentPage {
  if (!Object.hasOwn(data.pages, pageId)) {
    throw new Error(`There is no page "${pageId}".`);
  }
  return data.pages[pageId];
}

/** Those of the elements that still exist, from bottom to top. */
export function pickElements(
  page: DocumentPage,
  elementIds: readonly string[],
): [id: string, element: DocumentElement][] {
  const ids = new Set(elementIds);
  return sortByOrder(page.elements).filter(([id]) => ids.has(id));
}

const topOrder = (page: DocumentPage) => sortByOrder(page.elements).at(-1)?.[1].order ?? 0;

const withNewIds = (elements: readonly DocumentElement[], newId: NewId) =>
  Object.fromEntries(elements.map(element => [newId(), element]));
