/**
 * The rule of Lighthouse's accessibility audit "Heading elements are not in a sequentially-descending order" (axe-core's
 * heading-order rule, axe-core 4.14), applied to a page's HTML: for tests/heading-order-output.spec.ts (every page of a
 * build) and tests/heading-order.spec.ts (the rule itself). Not a spec itself (vitest only collects *.spec.ts).
 *
 * The page's headings, in document order, may go down only one level at a time (h1, h2, h3), and up any number (h4,
 * then h2). A heading is an h1–h6 or an element with role="heading"; its level is its aria-level if it has a valid one,
 * else its tag's, else 2. Like the audit, it leaves out headings that screen readers don't reach, as far as the HTML
 * says: in a hidden, inert or aria-hidden="true" element, in a closed <details> (but its summary), or hidden by an
 * inline style (display: none, visibility: hidden, content-visibility: hidden). It reads no stylesheet, so a heading
 * hidden by a class still counts here; that can fill a gap the audit sees, so hide headings with the hidden attribute.
 * Visually hidden headings (an srOnly class) count in the audit too. An h1–h6 with a role other than heading is
 * reported as it is: whether the audit counts it depends on axe's role rules, which this does not model.
 */
import { load } from 'cheerio';

/** Not part of the page a browser builds: a template's content, and noscript, which it reads as text. */
const NOT_IN_DOCUMENT = 'template, noscript';

/** Elements that screen readers don't reach, with their descendants (the hidden attribute: see below). */
const HIDDEN = '[inert], [aria-hidden="true" i]';

export interface Heading {
  level: number;
  text: string;
  /** The role attribute of an h1–h6 that has a role other than heading. */
  otherRole?: string;
}

/** The page's headings in document order, as the audit lists them. */
export function headings(html: string): Heading[] {
  const $ = load(html);
  $(NOT_IN_DOCUMENT).remove();
  // like the audit's selector: role="heading" exactly, on elements other than h1–h6
  const elements = $('h1, h2, h3, h4, h5, h6, [role="heading"]').toArray();

  /** Whether screen readers reach an element, as far as its HTML says (axe's isVisibleToScreenReaders, no stylesheets). */
  const reachable = (el: (typeof elements)[number]): boolean => {
    const path = [$(el), ...$(el).parents().toArray().map((parent) => $(parent))]; // the element, then its ancestors
    let visibility: string | undefined; // inherited: the nearest element that sets it decides
    for (const [i, node] of path.entries()) {
      if (node.is(HIDDEN)) return false;
      // hidden="until-found" hides only what is inside, like content-visibility: hidden
      if (node.is('[hidden]') && (i > 0 || !node.is('[hidden="until-found" i]'))) return false;
      const style = node.attr('style') ?? '';
      if (/(?:^|;)\s*display\s*:\s*none\b/i.test(style)) return false;
      if (i > 0 && /(?:^|;)\s*content-visibility\s*:\s*hidden\b/i.test(style)) return false;
      visibility ??= [...style.matchAll(/(?:^|;)\s*visibility\s*:\s*([a-z-]+)/gi)].pop()?.[1].toLowerCase();
      // a closed <details> shows only its first <summary>
      if (i > 0 && node.is('details:not([open])') && node.children('summary').get(0) !== path[i - 1].get(0)) return false;
    }
    return visibility !== 'hidden' && visibility !== 'collapse';
  };

  return elements.flatMap((el) => {
    if (!reachable(el)) return [];
    const tagLevel = /^h([1-6])$/.exec(el.tagName.toLowerCase())?.[1];
    const role = ($(el).attr('role') ?? '').trim().toLowerCase();
    const ariaLevel = Number.parseInt($(el).attr('aria-level') ?? '', 10);
    const level = ariaLevel >= 1 ? ariaLevel : tagLevel !== undefined ? Number(tagLevel) : 2;
    // (without the zero-width space Docusaurus puts in a heading's anchor link)
    const text = $(el).text().replace(/[\s\u200b]+/g, ' ').trim();
    return [tagLevel !== undefined && role !== '' && role !== 'heading' ? { level, text, otherRole: $(el).attr('role') } : { level, text }];
  });
}

/**
 * What the audit would fail, or what this rule can't judge: 'h1 "Title" -> h3 "Section"' for a heading that goes down
 * more than one level from the one before, 'h2 "Title" has role="…"' for an h1–h6 with another role.
 */
export function headingOrderViolations(html: string): string[] {
  const all = headings(html);
  const roles = all.filter((h) => h.otherRole !== undefined).map((h) => `h${h.level} "${h.text}" has role="${h.otherRole}": leave the role out`);
  const list = all.filter((h) => h.otherRole === undefined);
  const jumps = list.flatMap((heading, i) => {
    const previous = list[i - 1];
    if (!previous || heading.level - previous.level <= 1) return [];
    return [`h${previous.level} "${previous.text}" -> h${heading.level} "${heading.text}"`];
  });
  return [...roles, ...jumps];
}
