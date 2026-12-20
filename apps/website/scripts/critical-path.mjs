// Build step for the first paint of every page (the criticalPath plugin in docusaurus.config.ts runs it after the
// build). Two things made the first paint wait for the network:
//
// - The stylesheet. Docusaurus puts all of the site's CSS into one file (styles.<hash>.css, about 190 KB), and a
//   <link rel=stylesheet> blocks rendering until it has loaded. Each page now gets the rules it uses inlined into a
//   <style> (Beasties matches the stylesheet against the page's HTML), and the stylesheet itself loads without
//   blocking: a preload that turns into a stylesheet once loaded, with a <noscript> fallback. It still brings every
//   other rule (states the HTML doesn't show yet, such as the open mobile menu, and the other pages once the site
//   navigates client-side).
// - The fonts, which a browser only discovers once it has the CSS that uses them. The ones above the fold are
//   preloaded.
//
// Only those tags are changed: Beasties is used to find the critical CSS, but its re-serialised page is thrown away,
// so the rest of each HTML file (which React hydrates) stays byte for byte as Docusaurus wrote it.
import fs from "node:fs";
import path from "node:path";
import Beasties from "beasties";

/**
 * The fonts of the text above the fold, whose file names start so: Inter, and JetBrains Mono for code (and the landing
 * pages' monospace text). JetBrains Mono is only preloaded on the pages that use it (usesMonospace).
 */
export const CRITICAL_FONT_PREFIXES = ["inter-latin-wght-normal-", "jetbrains-mono-latin-wght-normal-"];

/** Whether the page shows monospace text: code, or an element in the landing pages' `data-font=mono`. */
export function usesMonospace(html) {
  const body = html.slice(Math.max(0, html.search(/<body\b/i)));
  return /<(?:code|pre|kbd|samp)\b|\bdata-font=["']?mono\b/i.test(body);
}

/**
 * A stylesheet link as Docusaurus writes it, quoted or not (`<link rel=stylesheet href=/assets/css/styles.x.css />`).
 * Not the <noscript> fallback this step writes, so a page it already rewrote is left as it is.
 */
const STYLESHEET_LINK = /(?<!<noscript>)<link rel="?stylesheet"? href="?([^"\s>]+)"?\s*\/?>/g;

/**
 * The attributes the inline script at the top of <body> sets on <html> before the first paint (the colour mode and
 * the announcement bar); the critical CSS is matched against the page with them, so rules such as
 * `[data-theme=light] .x` are included.
 */
export function firstPaintHtmlAttributes(colorMode = "light") {
  return {
    "data-theme": colorMode,
    "data-theme-choice": colorMode,
    "data-announcement-bar-initially-dismissed": "false",
  };
}

/** The file names of the critical fonts in `fontsDir` (assets/fonts of the build), one for each prefix. */
export function criticalFontFiles(fontsDir, prefixes = CRITICAL_FONT_PREFIXES) {
  const files = fs.readdirSync(fontsDir);
  return prefixes.map((prefix) => {
    const file = files.find((name) => name.startsWith(prefix) && name.endsWith(".woff2"));
    if (!file) throw new Error(`Missing critical font: ${prefix}*.woff2`);
    return file;
  });
}

/** `<link rel=preload>` tags for the font files `files` (file names in assets/fonts). */
export function fontPreloadTags(files, baseUrl) {
  return files
    .map((file) => `<link rel="preload" href="${baseUrl}assets/fonts/${file}" as="font" type="font/woff2" crossorigin>`)
    .join("");
}

/**
 * `css`, a page's critical CSS, with the @font-face rules of the font files `files` from `stylesheet` (the full CSS it
 * was taken from) added if it doesn't have them. Beasties only inlines the faces of the families it finds named in the
 * critical rules, and it doesn't look through custom properties: the docs' and blog posts' code is set in
 * `var(--ifm-font-family-monospace)`, so JetBrains Mono's face was left out there and the code was drawn in a fallback
 * font until the stylesheet had loaded. These are the preloaded fonts, so their faces are on every page.
 */
export function withFontFaces(css, stylesheet, files) {
  const faces = stylesheet.match(/@font-face\s*\{[^}]*\}/g) ?? [];
  const missing = files
    .filter((file) => !css.includes(file))
    .flatMap((file) => faces.filter((face) => face.includes(file)));
  return css + missing.join("");
}

/** The tags that load `href` without blocking rendering, with a fallback for browsers without JavaScript. */
export function nonBlockingStylesheet(href) {
  return (
    `<link rel="preload" href="${href}" as="style" onload="this.onload=null;this.rel='stylesheet'">` +
    `<noscript><link rel="stylesheet" href="${href}"></noscript>`
  );
}

/** The hrefs of the page's stylesheet links, in order. */
export function stylesheetHrefs(html) {
  return [...html.matchAll(STYLESHEET_LINK)].map((match) => match[1]);
}

/**
 * The page as Beasties gets it, for matching only (the written page keeps its own tags):
 * - with `attributes` on its <html> tag (firstPaintHtmlAttributes);
 * - wrapped in a container element. Beasties looks for each selector among the descendants of its container, which is
 *   <html> by default, so a rule for <html> itself never matched: `html.landing-page, html.plugin-docs, ...`, which
 *   declares the landing pages' --lp-* tokens, or `html.plugin-docs` with the docs' colours. Its HTML parser
 *   (htmlparser2) keeps an <html> nested in another element where it is, so <html> becomes one of the descendants.
 */
export function pageForMatching(html, attributes = {}) {
  const tag = /<html\b/i.exec(html);
  if (!tag) throw new Error("No <html> tag");
  const extra = Object.entries(attributes)
    .map(([name, value]) => ` ${name}="${value}"`)
    .join("");
  const afterName = tag.index + tag[0].length;
  const htmlTag = html.slice(tag.index, afterName);
  return `${html.slice(0, tag.index)}<div data-beasties-container>${htmlTag}${extra}${html.slice(afterName)}</div>`;
}

/**
 * The critical CSS Beasties inlined for the stylesheet `href`: the <style> it put just before that stylesheet's link
 * (it is run with `preload: false`, so the link is left as it was).
 */
export function extractInlinedCss(processedHtml, href) {
  const link = processedHtml.indexOf(`<link rel="stylesheet" href="${href}">`);
  if (link === -1) throw new Error(`Beasties output has no link to ${href}`);
  const end = processedHtml.lastIndexOf("</style>", link);
  if (end === -1 || end + "</style>".length !== link) return ""; // nothing of it is used on the page
  const start = processedHtml.lastIndexOf("<style>", end);
  if (start === -1) throw new Error(`Beasties output has no <style> before ${href}`);
  return processedHtml.slice(start + "<style>".length, end);
}

/**
 * Rewrites a page's stylesheet links: each one `criticalCss` has the critical CSS of (by href) is preceded by it and
 * loaded without blocking, and the font preloads go before the first of those. Other links, and everything else in
 * `html`, are kept as they are.
 */
export function rewriteStylesheetLinks(html, { criticalCss, fontPreloads = "" }) {
  let first = true;
  return html.replace(STYLESHEET_LINK, (link, href) => {
    const css = criticalCss.get(href);
    if (css === undefined) return link;
    if (/<\/style/i.test(css)) throw new Error(`The critical CSS of ${href} would close its <style> early`);
    const preloads = first ? fontPreloads : "";
    first = false;
    return `${preloads}${css ? `<style>${css}</style>` : ""}${nonBlockingStylesheet(href)}`;
  });
}

/**
 * `selector` with a `*` before each pseudo-class or pseudo-element that starts a compound selector (`.a :not(b)`,
 * `.a > :first-child`, `:where(.b)`). See CriticalCssFinder.
 */
export function universalBeforePseudos(selector) {
  return selector.replace(/(^|[\s>+~])(?=::?[a-z-])/gi, "$1*");
}

/**
 * The `url()`s in `css` that need no resolving (`data:` and other schemes, absolute paths, fragments), with the index
 * where each starts and ends. A quoted URL may hold escaped quotes, as Infima's SVG data URIs do (`url("data:...<svg
 * xmlns=\"http://...\"...")`).
 */
export function absoluteUrls(css) {
  const urls = [];
  const start = /url\(\s*/gi;
  for (let match; (match = start.exec(css)); ) {
    let index = start.lastIndex;
    let value;
    const quote = css[index];
    if (quote === '"' || quote === "'") {
      let close = index + 1;
      while (close < css.length && css[close] !== quote) close += css[close] === "\\" ? 2 : 1;
      value = css.slice(index + 1, close);
      index = close + 1;
    } else {
      const close = css.indexOf(")", index);
      if (close === -1) break;
      value = css.slice(index, close).trim();
      index = close;
    }
    while (/\s/.test(css[index] ?? "")) index += 1;
    if (css[index] !== ")") continue;
    start.lastIndex = index + 1;
    if (/^(?:[a-z][\w+.-]*:|\/|#)/i.test(value)) urls.push({ start: match.index, end: index + 1 });
  }
  return urls;
}

/**
 * Beasties, finding the critical CSS without changing it.
 *
 * - It matches a selector against the page with its pseudo-classes and pseudo-elements taken out, which keeps every
 *   element the selector could match, but not where a pseudo-class is a compound selector on its own: nothing is left
 *   there, and the combinators around it run together. The blog's `html.plugin-blog .markdown :not(pre) > code`
 *   became `... .markdown > code`, so the rule for its inline code was left out, and a selector made of pseudo-classes
 *   only came out empty and was dropped, though it may match everything: the site's font rule
 *   `:not(upmade-button):where(...)` (as the minifier writes it), the landing pages' `:where([data-lp-page]) :is(p,
 *   h1, ...)`, Infima's `:where(.button--primary)`. With a `*` before such a pseudo-class, `*` is left in its place.
 * - It resolves the `url()`s of the CSS it inlines against the stylesheet's URL, and takes a quoted URL with escaped
 *   quotes in it for a relative path: Infima's `--ifm-breadcrumb-separator: url("data:image/svg+xml;utf8,<svg
 *   xmlns=\"http://...` became `url(/assets/css/"data:...`, which is invalid, so the docs' breadcrumb separators had
 *   no icon. The URLs that need no resolving are swapped for placeholders while it reads the stylesheet, and
 *   restoreUrls puts them back.
 */
export class CriticalCssFinder extends Beasties {
  #sheets = new Map();
  #urls = [];

  normalizeCssSelector(selector) {
    return super.normalizeCssSelector(universalBeforePseudos(selector));
  }

  async readFile(filename) {
    if (!this.#sheets.has(filename)) {
      const css = await super.readFile(filename);
      let protectedCss = "";
      let last = 0;
      for (const { start, end } of absoluteUrls(css)) {
        protectedCss += `${css.slice(last, start)}url(/__critical-path-url-${this.#urls.length}__)`;
        this.#urls.push(css.slice(start, end));
        last = end;
      }
      this.#sheets.set(filename, protectedCss + css.slice(last));
    }
    return this.#sheets.get(filename);
  }

  /**
   * `css`, which Beasties inlined, with the stylesheet's own `url()`s, escaped as Beasties' serialiser (postcss)
   * escapes the rest: a data URI of an SVG with a <style> in it doesn't end the page's <style>.
   */
  restoreUrls(css) {
    const restored = css.replace(/url\(\/__critical-path-url-(\d+)__\)/g, (_placeholder, index) =>
      this.#urls[index].replace(/<(\/?style\b|!--)/gi, "\\3c $1"),
    );
    if (restored.includes("__critical-path-url-")) throw new Error("A url() placeholder was left in the critical CSS");
    return restored;
  }
}

/**
 * Runs the step on every HTML page of a build: `outDir` is the build directory, `baseUrl` the site's base URL (the
 * stylesheet and font URLs start with it), `colorMode` the colour mode the pages start in.
 */
export async function optimizeCriticalPath({ outDir, baseUrl, colorMode = "light", logLevel = "warn" }) {
  const fontFiles = criticalFontFiles(path.join(outDir, "assets", "fonts"));
  const [textFont] = fontFiles;
  const beasties = new CriticalCssFinder({
    path: outDir,
    publicPath: baseUrl,
    // The links are rewritten by rewriteStylesheetLinks; Beasties only finds the critical CSS.
    preload: false,
    mergeStylesheets: false,
    // The pages' own <style> elements are left alone.
    reduceInlineStyles: false,
    // Always kept:
    // - selectors made of one class or id substring match, such as `[class*=tocCollapsibleButton]` (it hides the docs'
    //   mobile table of contents button): Beasties' fast path looks those up as a whole class name;
    // - the rules of what React adds to the page when it hydrates, which the HTML has none of: the mobile navbar's
    //   sidebar (hidden off-canvas, but in the page's flow, and wider than a phone, until its rules apply) and code
    //   blocks' copy and wrap buttons. The stylesheet no longer holds the scripts back, so React can get there first,
    //   for a returning visitor whose scripts are cached but whose stylesheet changed.
    allowRules: [
      /^\[(?:class|id)[*^$|]=[^\]]*\]$/,
      /navbar-sidebar/,
      /\.(?:buttonGroup|copyButton\w*|wordWrapButton\w*)_|\.clean-btn\b/,
    ],
    // The @font-face rules of the faces the page's text uses come along (withFontFaces adds those of the preloaded
    // fonts it misses), so the fonts apply before the stylesheet has loaded. The preloads themselves are
    // fontPreloadTags', which picks only the critical fonts.
    inlineFonts: true,
    preloadFonts: false,
    logLevel,
  });
  const attributes = firstPaintHtmlAttributes(colorMode);
  const stylesheets = new Map();
  const stylesheet = (href) => {
    if (!stylesheets.has(href)) {
      const file = href.startsWith(baseUrl) ? path.join(outDir, href.slice(baseUrl.length)) : undefined;
      const isFile = file !== undefined && fs.statSync(file, { throwIfNoEntry: false })?.isFile();
      stylesheets.set(href, isFile ? fs.readFileSync(file, "utf8") : null);
    }
    return stylesheets.get(href);
  };
  const pages = fs
    .readdirSync(outDir, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".html"));
  let rewritten = 0;
  for (const page of pages) {
    const file = path.join(outDir, page);
    const html = fs.readFileSync(file, "utf8");
    // Only the build's own stylesheets: one Beasties can't read (another site's, say) has no critical CSS, so it is
    // left render-blocking.
    const hrefs = stylesheetHrefs(html).filter((href) => {
      if (stylesheet(href) !== null) return true;
      if (logLevel !== "silent") console.warn(`[critical-path] ${page}: ${href} is not in the build, left as it is`);
      return false;
    });
    if (hrefs.length === 0) continue;
    const processed = await beasties.process(pageForMatching(html, attributes));
    const criticalCss = new Map(
      hrefs.map((href) => {
        const css = beasties.restoreUrls(extractInlinedCss(processed, href));
        return [href, withFontFaces(css, stylesheet(href), fontFiles)];
      }),
    );
    const fontPreloads = fontPreloadTags(usesMonospace(html) ? fontFiles : [textFont], baseUrl);
    fs.writeFileSync(file, rewriteStylesheetLinks(html, { criticalCss, fontPreloads }));
    rewritten += 1;
  }
  return { pages: rewritten };
}
