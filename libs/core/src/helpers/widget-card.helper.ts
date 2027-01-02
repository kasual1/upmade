import type { UpmadeWidgetObject } from '../classes/objects/widget-object.class';
import { UpmadeIconRegistry } from '../classes/registries/icon-registry.class';

/** The icon's share of the shorter side, and its smallest and largest size. */
const ICON_RATIO = 0.25;
const MIN_ICON_SIZE = 16;
const MAX_ICON_SIZE = 48;

const FONT_SIZE = 14;
const GAP = 12;
const PADDING = 12;

/** Average width of a character by its height. Chinese, Japanese and Korean ones are square. */
const CHARACTER_WIDTH = 0.56;
const FIRST_SQUARE_CHARACTER = '\u2e80';

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

const escape = (text: string): string => text.replace(/[&<>"]/g, character => ENTITIES[character]);

/** What stands for a widget in pictures of the board: browsers don't let a page draw the content of its iframes. */
export class UpmadeWidgetCardHelper {
  /** An `<svg>` element with the icon and title of a widget. It is complete, so it can also be an image of its own. */
  static toSvg(widget: UpmadeWidgetObject, width: number, height: number): string {
    const { colorBackground, colorBorder, colorText, colorTextMuted, fontFamily, radius } = widget._core.widgetManager.theme.tokens;
    const iconSize = Math.min(Math.max(Math.min(width, height) * ICON_RATIO, MIN_ICON_SIZE), MAX_ICON_SIZE);
    const title = height >= iconSize + GAP + FONT_SIZE + 2 * PADDING ? fitText(widget.title, width - 2 * PADDING) : '';
    const top = (height - iconSize - (title ? GAP + FONT_SIZE : 0)) / 2;
    const text =
      title &&
      `<text x="${width / 2}" y="${top + iconSize + GAP + FONT_SIZE * 0.8}" text-anchor="middle" font-family="${escape(fontFamily)}" font-size="${FONT_SIZE}" fill="${escape(colorText)}">${escape(title)}</text>`;

    return [
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
      `<rect x="0.5" y="0.5" width="${Math.max(0, width - 1)}" height="${Math.max(0, height - 1)}" rx="${parseFloat(radius) || 0}" fill="${escape(colorBackground)}" stroke="${escape(colorBorder)}"/>`,
      `<svg x="${(width - iconSize) / 2}" y="${top}" width="${iconSize}" height="${iconSize}" color="${escape(colorTextMuted)}" fill="${escape(colorTextMuted)}">${iconToSvg(widget.icon)}</svg>`,
      text,
      '</svg>',
    ].join('');
  }
}

/** An icon of a widget is an image, so nothing in it runs or loads anything. Registered icons belong to the app. */
function iconToSvg(icon: string): string {
  if (icon.startsWith('data:image/')) {
    return `<image href="${escape(icon)}" width="100%" height="100%"/>`;
  }
  return (UpmadeIconRegistry.get(icon) ?? '').replace(/^<svg\b([^>]*)>/, (_tag, attributes: string) => `<svg${attributes.replace(/\s(?:width|height)="[^"]*"/g, '')}>`);
}

/** Cuts a text that is probably wider than this. */
function fitText(text: string, width: number): string {
  const characters = Array.from(text);
  let used = 0;
  for (let index = 0; index < characters.length; index++) {
    used += (characters[index] >= FIRST_SQUARE_CHARACTER ? 1 : CHARACTER_WIDTH) * FONT_SIZE;
    if (used > width) {
      return `${characters.slice(0, Math.max(1, index - 1)).join('').trimEnd()}…`;
    }
  }
  return text;
}
