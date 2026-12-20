/**
 * The rule of Lighthouse's SEO audit "Links do not have descriptive text" (lighthouse 13, core/audits/seo/link-text.js),
 * applied to a page's HTML: for tests/link-text-output.spec.ts (every page of a build) and tests/link-text.spec.ts (the
 * rule itself). Not a spec itself (vitest only collects *.spec.ts).
 *
 * A link fails when its text, trimmed and lower-cased, is one of the phrases below ("Read more", "Learn more", "here",
 * …) or a full http(s) URL. Like the audit, it reads the text of the link, not an aria-label, and skips links without
 * an href, rel="nofollow", javascript: and mailto: links and links to the page itself. To keep a short visible label,
 * put the rest of the text in the link, hidden on screen (WCAG technique C7: src/components/RenameBanner,
 * src/theme/BlogPostItem/Footer/ReadMoreLink). Hide it by clipping (an srOnly class), not with display: none or
 * visibility: hidden: the audit reads the link's innerText, which leaves such text out, and this rule, which reads the
 * HTML without its CSS, would not notice.
 *
 * A link that is hidden now (it or an ancestor has the hidden attribute, as an unselected tab panel does) counts too:
 * the audit reads every link of the page, a hidden one by its whole text, and reads it as shown once it is shown. Such a
 * link fails if either text describes nothing.
 */
import { load } from 'cheerio';

/** Lighthouse's English list (the site is English: <html lang="en">). */
export const NON_DESCRIPTIVE = new Set([
  'click here',
  'click this',
  'go',
  'here',
  'information',
  'learn more',
  'more',
  'more info',
  'more information',
  'right here',
  'read more',
  'see more',
  'start',
  'this',
]);

/** Not part of the page a browser builds: a template's content, and noscript, which it reads as text. */
const NOT_IN_DOCUMENT = 'template, noscript';

/** Inside a link that is shown, content that innerText leaves out whatever the CSS: it is never rendered. */
const NOT_RENDERED = 'script, style, [hidden], svg title, svg desc';

/** As Lighthouse's isFullUrl: no whitespace, an http(s) scheme with "//", and a URL that parses. */
export function isFullUrl(text: string): boolean {
  if (/\s/.test(text) || !/^https?:\/\//i.test(text)) return false;
  try {
    const url = new URL(text);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

/** A URL without its fragment, as Lighthouse's UrlUtils.equalWithExcludedFragments compares them. */
function withoutFragment(url: URL): string {
  const copy = new URL(url);
  copy.hash = '';
  return copy.href;
}

/** Whether the audit would flag a link with this text. */
function describesNothing(text: string): boolean {
  return text !== '' && (NON_DESCRIPTIVE.has(text.toLowerCase()) || isFullUrl(text));
}

/** The links of a page, loaded from pageUrl, whose text describes nothing: "<text> -> <href>". */
export function nonDescriptiveLinks(html: string, pageUrl: URL): string[] {
  const $ = load(html);
  $(NOT_IN_DOCUMENT).remove();
  return $('a[href]')
    .toArray()
    .flatMap((a) => {
      const href = $(a).attr('href')!.trim();
      // as the audit reads rel: the attribute as written, so "NoFollow" does not count
      if (!href || ($(a).attr('rel') ?? '').includes('nofollow')) return [];
      // The resolved URL, as the link's href property gives it (the attribute as written if it does not parse)
      let url: URL | undefined;
      try {
        url = new URL(href, pageUrl);
      } catch {
        url = undefined;
      }
      // javascript: and mailto: links, and links to the page itself (anchor links)
      if (/^(?:javascript|mailto):/i.test(url?.href ?? href)) return [];
      if (url && withoutFragment(url) === withoutFragment(pageUrl)) return [];
      // The texts the audit can read: as shown and, for a link that is hidden now, its whole text
      const shown = $(a).clone();
      shown.find(NOT_RENDERED).remove();
      const texts = $(a).closest('[hidden]').length > 0 ? [shown.text(), $(a).text()] : [shown.text()];
      const text = texts.map((t) => t.replace(/\s+/g, ' ').trim()).find(describesNothing);
      return text === undefined ? [] : [`${text} -> ${$(a).attr('href')}`];
    });
}
