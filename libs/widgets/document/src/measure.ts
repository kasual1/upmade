import { fontOf, toFontText, type FontCoverage } from './fonts';
import { PX_PER_MM } from './layout';
import { TEXT_CONTENT_CSS, textBoxCss } from './text-style';
import { TEXT_DEFAULTS, type DocumentFont, type DocumentText } from './types';

/** A piece of a line, in mm from the top left corner of its box before rotation. */
export interface TextRun {
  text: string;
  x: number;
  /** The baseline. */
  y: number;
}

export interface MeasuredText {
  /** What to draw: one run per line, or several around a tab or a character that the font lacks. */
  runs: TextRun[];
  /** The height of all lines in mm, without padding. */
  height: number;
  /** Whether the text is taller than its box. */
  overflows: boolean;
  /** The characters that the font lacks. */
  missing: string[];
}

/** Ignores rounding differences, in mm. */
const TOLERANCE = 0.1;

const GRAPHEMES = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/**
 * Lays texts out in hidden elements and reads back where each line ended up. Their fonts have to be registered
 * already. Measuring many texts at once is much faster than one by one. Works outside the visible area, and throws if
 * the browser doesn't lay out the page at all, as in an iframe with `display: none`.
 */
export function measureTexts(
  elements: readonly DocumentText[],
  coverage: (font: DocumentFont) => FontCoverage,
): MeasuredText[] {
  const root = document.createElement('div');
  root.style.cssText =
    'position:fixed;left:0;top:0;width:0;height:0;overflow:hidden;visibility:hidden;contain:strict;pointer-events:none';
  const boxes = elements.map(element => createTextBox(element));
  root.append(...boxes.map(({ box }) => box));
  document.body.append(root);
  try {
    const baselines = measureBaselines(elements, root);
    return elements.map((element, index) => {
      const { box, content } = boxes[index];
      const { runs, missing } = readRuns(content, box, baselines.get(baselineKey(element))!, coverage(fontOf(element)));
      const room = element.height - 2 * (element.padding ?? TEXT_DEFAULTS.padding);
      const height = content.getBoundingClientRect().height / PX_PER_MM;
      return { runs, missing, height, overflows: height > room + TOLERANCE };
    });
  } finally {
    root.remove();
  }
}

function createTextBox(element: DocumentText): { box: HTMLElement; content: HTMLElement } {
  const box = document.createElement('div');
  box.style.cssText = `position:absolute;left:0;top:0;${textBoxCss(element)}`;
  const content = document.createElement('div');
  content.style.cssText = TEXT_CONTENT_CSS;
  content.textContent = element.text;
  box.append(content);
  return { box, content };
}

const baselineKey = (element: DocumentText) => `${fontOf(element)} ${element.fontSize ?? TEXT_DEFAULTS.fontSize}`;

/**
 * The distance from the top of a character's box to the baseline, in pixels, for each font and size. Browsers round
 * it in their own ways, so it is measured: an empty inline block stands on the baseline.
 */
function measureBaselines(elements: readonly DocumentText[], root: HTMLElement): Map<string, number> {
  const probes = new Map<string, { content: HTMLElement; foot: HTMLElement }>();
  for (const element of elements) {
    const key = baselineKey(element);
    if (!probes.has(key)) {
      const { box, content } = createTextBox({ ...element, text: 'x', width: 1000, height: 1000 });
      const foot = document.createElement('span');
      foot.style.cssText = 'display:inline-block;width:0;height:0';
      content.append(foot);
      root.append(box);
      probes.set(key, { content, foot });
    }
  }
  const baselines = new Map<string, number>();
  for (const [key, { content, foot }] of probes) {
    const range = document.createRange();
    range.selectNodeContents(content.firstChild!);
    const { top, height } = range.getBoundingClientRect();
    if (!height) {
      throw new Error('The texts can only be measured while the widget is on the board and not hidden.');
    }
    baselines.set(key, foot.getBoundingClientRect().bottom - top);
  }
  return baselines;
}

/** Reads the lines word by word, and only inside broken or incomplete words character by character. */
function readRuns(content: HTMLElement, box: HTMLElement, baseline: number, supports: FontCoverage) {
  const runs: TextRun[] = [];
  const missing = new Set<string>();
  const node = content.firstChild as Text | null;
  if (!node) {
    return { runs, missing: [] };
  }
  const origin = box.getBoundingClientRect();
  const range = document.createRange();
  const text = node.data;
  let line: { start: number; end: number; top: number; left: number } | null = null;

  const rectsOf = (start: number, end: number) => {
    range.setStart(node, start);
    range.setEnd(node, end);
    return Array.from(range.getClientRects()).filter(rect => rect.width > 0);
  };
  const finish = () => {
    const drawable = line && toFontText(text.slice(line.start, line.end), supports);
    if (line && drawable) {
      runs.push({
        text: drawable,
        x: (line.left - origin.left) / PX_PER_MM,
        y: (line.top - origin.top + baseline) / PX_PER_MM,
      });
    }
    line = null;
  };
  const add = (start: number, end: number, rect: DOMRect) => {
    const continues =
      line !== null &&
      Math.abs(rect.top - line.top) < rect.height / 2 &&
      Array.from(text.slice(line.end, start)).every(space => supports(space.codePointAt(0)!));
    if (line && continues) {
      line.end = end;
      return;
    }
    finish();
    line = { start, end, top: rect.top, left: rect.left };
  };

  for (const { 0: word, index } of text.matchAll(/\S+/g)) {
    const rects = rectsOf(index, index + word.length);
    if (rects.length === 1 && toFontText(word, supports) !== null) {
      add(index, index + word.length, rects[0]);
      continue;
    }
    for (const { segment, index: offset } of GRAPHEMES.segment(word)) {
      const start = index + offset;
      const rect = rectsOf(start, start + segment.length).at(-1);
      if (toFontText(segment, supports) === null) {
        missing.add(segment);
        finish();
      } else if (rect) {
        add(start, start + segment.length, rect);
      }
    }
  }
  finish();
  return { runs, missing: [...missing] };
}
