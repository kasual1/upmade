import { CSS_FONT_FAMILIES } from './fonts';
import { PX_PER_MM, PX_PER_PT } from './layout';
import { TEXT_DEFAULTS, type DocumentText } from './types';

/** Where the line under a text lies below the baseline, as a share of the font size. The PDF draws it the same way. */
export const UNDERLINE = { distance: 0.1, thickness: 0.06 };

const JUSTIFY_CONTENT = { top: 'flex-start', middle: 'safe center', bottom: 'safe flex-end' };

/**
 * The inline style of a text box at 96 pixels per inch. The editor and the measuring for the PDF both use it, which
 * makes them break the lines in the same places. Zoom with a CSS transform: it doesn't change the layout, `zoom` does.
 *
 * Ligatures are off and nothing is synthesized, because the PDF draws exactly the glyphs of the included fonts.
 */
export function textBoxCss(element: DocumentText): string {
  const style = { ...TEXT_DEFAULTS, ...element };
  return [
    'box-sizing:border-box',
    `width:${element.width * PX_PER_MM}px`,
    `height:${element.height * PX_PER_MM}px`,
    `padding:${style.padding * PX_PER_MM}px`,
    'display:flex',
    'flex-direction:column',
    `justify-content:${JUSTIFY_CONTENT[style.verticalAlign]}`,
    `text-align:${style.align}`,
    `color:${style.color}`,
    `font-family:"${CSS_FONT_FAMILIES[style.fontFamily]}",sans-serif`,
    `font-size:${style.fontSize * PX_PER_PT}px`,
    `font-weight:${style.bold ? 700 : 400}`,
    `font-style:${style.italic ? 'italic' : 'normal'}`,
    `line-height:${style.lineHeight}`,
    `text-decoration-line:${style.underline ? 'underline' : 'none'}`,
    `text-decoration-thickness:${UNDERLINE.thickness}em`,
    `text-underline-offset:${UNDERLINE.distance}em`,
    'text-decoration-skip-ink:none',
    'font-stretch:normal',
    'font-synthesis:none',
    'font-kerning:normal',
    'font-variant:normal',
    'font-variant-ligatures:none',
    'font-feature-settings:normal',
    'text-rendering:geometricPrecision',
    '-webkit-text-size-adjust:none',
    'text-size-adjust:none',
    'text-indent:0',
    'text-transform:none',
    'letter-spacing:normal',
    'word-spacing:normal',
    'white-space:pre-wrap',
    'text-wrap-style:auto',
    'tab-size:8',
    'overflow-wrap:break-word',
    'word-break:normal',
    'hyphens:none',
  ].join(';');
}

/** The inline style of the element inside the text box that holds the text, and nothing but the text. */
export const TEXT_CONTENT_CSS = 'flex:none;width:100%;margin:0;padding:0';
