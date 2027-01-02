import type { UpmadeWidgetPatch } from '@upmade/widget';

/** Everything on a page is in millimetres from the page's top left corner. Font sizes are in points. */
export interface DocumentData {
  pages: { [id: string]: DocumentPage };
}

export type DocumentPatch = UpmadeWidgetPatch<DocumentData>;

export interface DocumentPage {
  /** Pages are shown by `order`, then by id. */
  order: number;
  width: number;
  height: number;
  name?: string;
  /** Default: white paper, which the PDF leaves empty. */
  background?: string;
  /** Guides for the edges of the content in mm. Drawn on screen, never exported. */
  margins?: PageMargins;
  /** The label sheet this page was made for. Drawn as outlines on screen, never exported. */
  labels?: LabelGrid;
  elements: { [id: string]: DocumentElement };
}

export interface PageMargins {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export type DocumentElement = DocumentText | DocumentImage | DocumentLine | DocumentRect;

interface ElementBase {
  /** A higher `order` lies on top; the id decides between equal ones. */
  order: number;
  x: number;
  y: number;
  width: number;
  height: number;
  /** 0 to 1. Default: 1. */
  opacity?: number;
}

interface BoxBase extends ElementBase {
  /** Degrees clockwise around the centre. Default: 0. */
  rotation?: number;
  /** Rounded corners in mm. Default: 0. */
  radius?: number;
}

interface Painted {
  /** `#rrggbb`. Default: no fill. */
  fill?: string;
  /** `#rrggbb`. Default: no outline. The outline is drawn inside the box. */
  stroke?: string;
  /** In mm. Default: `DEFAULT_STROKE_WIDTH`. */
  strokeWidth?: number;
}

export type FontFamily = 'sans' | 'serif' | 'mono';
export type HorizontalAlign = 'left' | 'center' | 'right';
export type VerticalAlign = 'top' | 'middle' | 'bottom';

/** How a text looks. Everything that is left out has the value of `TEXT_DEFAULTS`. */
export interface TextStyle {
  fontFamily?: FontFamily;
  /** In points. */
  fontSize?: number;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  /** `#rrggbb`. */
  color?: string;
  align?: HorizontalAlign;
  verticalAlign?: VerticalAlign;
  /** Multiple of the font size. */
  lineHeight?: number;
  /** Space between the box and its text, in mm. */
  padding?: number;
}

export interface DocumentText extends BoxBase, Painted, TextStyle {
  kind: 'text';
  /** `\n` starts a new line. */
  text: string;
}

export interface DocumentImage extends BoxBase {
  kind: 'image';
  image: { $asset: string };
  /** `contain` (default) shows the whole image, `cover` fills the box and cuts off the rest. */
  fit?: 'contain' | 'cover';
}

/** Runs from (x, y) to (x + width, y + height). Width and height may be negative. */
export interface DocumentLine extends ElementBase, Pick<Painted, 'strokeWidth'> {
  kind: 'line';
  /** `#rrggbb`. Default: black. */
  stroke?: string;
}

export interface DocumentRect extends BoxBase, Painted {
  kind: 'rect';
}

export const TEXT_DEFAULTS: Required<TextStyle> = {
  fontFamily: 'sans',
  fontSize: 11,
  bold: false,
  italic: false,
  underline: false,
  color: '#000000',
  align: 'left',
  verticalAlign: 'top',
  lineHeight: 1.3,
  padding: 0,
};
export const DEFAULT_STROKE_WIDTH = 0.25;
export const DEFAULT_LINE_COLOR = '#000000';

/** The labels of a sheet in mm: `left` and `top` are the margins of the first one, the gaps lie between two labels. */
export interface LabelGrid {
  columns: number;
  rows: number;
  width: number;
  height: number;
  left: number;
  top: number;
  gapX: number;
  gapY: number;
}

export interface LabelSheet extends LabelGrid {
  pageWidth: number;
  pageHeight: number;
}

/** A label sheet as an agent or a form describes it. What is left out is worked out, see `resolveLabelSheet`. */
export type LabelSheetInput = Pick<LabelSheet, 'columns' | 'rows'> & Partial<LabelSheet>;

export type PageSizeName = 'a3' | 'a4' | 'a5' | 'letter' | 'legal';

export interface AddPageInput {
  size?: PageSizeName;
  orientation?: 'portrait' | 'landscape';
  /** Instead of `size`. */
  width?: number;
  height?: number;
  name?: string;
  /** Id of the page before the new one. Default: the last page. */
  after?: string;
}

export interface FillLabelsInput extends Pick<TextStyle, 'fontFamily' | 'fontSize' | 'bold' | 'align'> {
  /** One text per label. An empty text leaves its label free. */
  texts: string[];
  /** A known label sheet, see `LABEL_SHEETS`. */
  preset?: string;
  /** Any other label sheet, instead of `preset`. */
  grid?: LabelSheetInput;
  /** Number of labels at the start that are already used. */
  skip?: number;
}

export interface FillLabelsResult {
  /** Number of labels with a text. */
  labels: number;
  /** Ids of the filled pages. */
  pages: string[];
  fontSize: number;
  /** Positions in `texts`, from 0, of those that don't fit on their label. */
  overflowing: number[];
  /** The characters that the font lacks. The PDF leaves them out. */
  missingCharacters: string;
}

export interface AddImageInput {
  /** SVG markup, stored as a new image. */
  svg?: string;
  /** An image that is already in the document, instead of `svg`. */
  image?: { $asset: string };
  /** Id of the page. Default: the last page. */
  page?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
}

export interface LayoutProblem {
  page: string;
  element: string;
  /**
   * - `text-overflow`: the text is taller than its box.
   * - `outside-page`: a part of a text, or all of another element, lies off the page.
   * - `missing-characters`: the font lacks `characters`. The PDF leaves them out.
   * - `missing-image`: the image isn't there or can't be shown. The PDF leaves it out.
   */
  problem: 'text-overflow' | 'outside-page' | 'missing-characters' | 'missing-image';
  characters?: string;
}

export type DocumentFont = `${FontFamily}-${'regular' | 'bold' | 'italic' | 'bold-italic'}`;

/** The widget's types for `defineWidget` and `connect`. */
export interface DocumentTypes {
  data: DocumentData;
  actions: {
    add_page: { input: AddPageInput; output: { page: string } };
    fill_labels: { input: FillLabelsInput; output: FillLabelsResult };
    add_image: { input: AddImageInput; output: { page: string; element: string } };
    check_layout: { input: object; output: { problems: LayoutProblem[] } };
  };
  exports: 'pdf';
  resources: 'pdf' | DocumentFont;
}
