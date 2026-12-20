// The critical-path build step (scripts/critical-path.mjs): its helpers, and the whole step run on a small build in a
// temporary directory.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import {
  absoluteUrls,
  CriticalCssFinder,
  criticalFontFiles,
  extractInlinedCss,
  fontPreloadTags,
  nonBlockingStylesheet,
  optimizeCriticalPath,
  pageForMatching,
  rewriteStylesheetLinks,
  stylesheetHrefs,
  universalBeforePseudos,
  usesMonospace,
  withFontFaces,
} from '../scripts/critical-path.mjs';

const INTER = 'inter-latin-wght-normal-1111.woff2';
const MONO = 'jetbrains-mono-latin-wght-normal-2222.woff2';
const face = (family: string, file: string) =>
  `@font-face{font-family:${family};font-display:swap;src:url(/assets/fonts/${file})format("woff2-variations")}`;

const dirs: string[] = [];
const tempDir = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'critical-path-'));
  dirs.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe('stylesheetHrefs and rewriteStylesheetLinks', () => {
  const page = '<head><link rel=stylesheet href=/assets/css/a.css /><link rel="stylesheet" href="/b.css"></head>';

  test('find the stylesheet links, quoted or not', () => {
    expect(stylesheetHrefs(page)).toEqual(['/assets/css/a.css', '/b.css']);
  });

  test('put the critical CSS before each link, load it without blocking, and the font preloads first', () => {
    const criticalCss = new Map([
      ['/assets/css/a.css', '.a{color:red}'],
      ['/b.css', ''],
    ]);
    expect(rewriteStylesheetLinks(page, { criticalCss, fontPreloads: '<PRELOADS>' })).toBe(
      '<head><PRELOADS><style>.a{color:red}</style>' +
        nonBlockingStylesheet('/assets/css/a.css') +
        nonBlockingStylesheet('/b.css') +
        '</head>',
    );
  });

  test('leave a page they already rewrote as it is', () => {
    const criticalCss = new Map([
      ['/assets/css/a.css', '.a{}'],
      ['/b.css', ''],
    ]);
    const once = rewriteStylesheetLinks(page, { criticalCss });
    expect(stylesheetHrefs(once)).toEqual([]);
    expect(rewriteStylesheetLinks(once, { criticalCss: new Map() })).toBe(once);
  });

  test('leave a link without critical CSS as it is', () => {
    const criticalCss = new Map([['/b.css', '.b{}']]);
    expect(rewriteStylesheetLinks(page, { criticalCss, fontPreloads: '<PRELOADS>' })).toBe(
      '<head><link rel=stylesheet href=/assets/css/a.css /><PRELOADS><style>.b{}</style>' +
        nonBlockingStylesheet('/b.css') +
        '</head>',
    );
  });

  test('refuse CSS that would close its <style>', () => {
    const criticalCss = new Map([['/assets/css/a.css', 'a{content:"</style>"}'], ['/b.css', '']]);
    expect(() => rewriteStylesheetLinks(page, { criticalCss })).toThrow(/close its <style>/);
  });
});

describe('extractInlinedCss', () => {
  test('is the <style> just before the link', () => {
    const html = '<style>.page{}</style><style>.x{}</style><link rel="stylesheet" href="/a.css">';
    expect(extractInlinedCss(html, '/a.css')).toBe('.x{}');
  });

  test('is empty when nothing of the stylesheet is used', () => {
    expect(extractInlinedCss('<style>.page{}</style><meta><link rel="stylesheet" href="/a.css">', '/a.css')).toBe('');
  });

  test('throws when the link is gone', () => {
    expect(() => extractInlinedCss('<style>.x{}</style>', '/a.css')).toThrow(/no link/);
  });
});

describe('pageForMatching', () => {
  test('adds the attributes to <html> and wraps it in a container', () => {
    const html = '<!doctype html><html lang=en><body></body></html>';
    expect(pageForMatching(html, { 'data-theme': 'light' })).toBe(
      '<!doctype html><div data-beasties-container><html data-theme="light" lang=en><body></body></html></div>',
    );
  });
});

describe('universalBeforePseudos', () => {
  test.each([
    ['html.plugin-blog .markdown :not(pre)>code', 'html.plugin-blog .markdown *:not(pre)>code'],
    [':not(upmade-button):where(.a)', '*:not(upmade-button):where(.a)'],
    ['.markdown>:last-child', '.markdown>*:last-child'],
    ['::selection', '*::selection'],
    ['a:hover .b::before', 'a:hover .b::before'],
    ['.md\\:flex', '.md\\:flex'],
  ])('%s', (selector, expected) => {
    expect(universalBeforePseudos(selector)).toBe(expected);
  });
});

describe('CriticalCssFinder', () => {
  test('keeps a rule whose pseudo-class is a compound on its own', () => {
    const finder = new CriticalCssFinder({});
    expect(finder.normalizeCssSelector('html.plugin-blog .markdown :not(pre)>code')).toBe(
      'html.plugin-blog .markdown *>code',
    );
    expect(finder.normalizeCssSelector(':not(upmade-button):where(.a)')).toBe('*');
  });
});

describe('absoluteUrls', () => {
  test('finds the URLs that need no resolving, quoted (with escaped quotes) or not', () => {
    const css = [
      'a{background:url("data:image/svg+xml;utf8,<svg xmlns=\\"http://www.w3.org/2000/svg\\"/>")}',
      'b{src:url(/assets/fonts/x.woff2)format("woff2")}',
      'c{background:url( ../img/y.png )}',
      'd{fill:url(#gradient)}',
      "e{background:URL( 'https://example.com/a(b).png' )}",
    ].join('');
    expect(absoluteUrls(css).map(({ start, end }) => css.slice(start, end))).toEqual([
      'url("data:image/svg+xml;utf8,<svg xmlns=\\"http://www.w3.org/2000/svg\\"/>")',
      'url(/assets/fonts/x.woff2)',
      'url(#gradient)',
      "URL( 'https://example.com/a(b).png' )",
    ]);
  });
});

describe('fonts', () => {
  test('criticalFontFiles finds one file for each prefix, and throws when one is missing', () => {
    const dir = tempDir();
    for (const file of [INTER, MONO, 'inter-latin-ext-wght-normal-3333.woff2']) {
      fs.writeFileSync(path.join(dir, file), '');
    }
    expect(criticalFontFiles(dir)).toEqual([INTER, MONO]);
    expect(() => criticalFontFiles(dir, ['caveat-latin-'])).toThrow(/caveat-latin-/);
  });

  test.each([
    ['<body><p>text</p></body>', false],
    ['<body><p>run <code>npm i</code></p></body>', true],
    ['<body><pre>x</pre></body>', true],
    ['<body><span data-font=mono>x</span></body>', true],
    ['<head><style>code{}</style></head><body><p>text</p></body>', false],
  ])('usesMonospace(%s) is %s', (html, expected) => {
    expect(usesMonospace(html)).toBe(expected);
  });

  test('fontPreloadTags preloads each file under the base URL', () => {
    expect(fontPreloadTags([INTER], '/base/')).toBe(
      `<link rel="preload" href="/base/assets/fonts/${INTER}" as="font" type="font/woff2" crossorigin>`,
    );
  });

  test('withFontFaces adds the faces of the files the critical CSS lacks', () => {
    const stylesheet = [
      '.a{}',
      face('Inter Variable', INTER),
      face('Other', 'other.woff2'),
      face('JetBrains Mono Variable', MONO),
    ].join('');
    expect(withFontFaces(`.a{}${face('Inter Variable', INTER)}`, stylesheet, [INTER, MONO])).toBe(
      `.a{}${face('Inter Variable', INTER)}${face('JetBrains Mono Variable', MONO)}`,
    );
    expect(withFontFaces('', '', [INTER])).toBe('');
  });
});

describe('optimizeCriticalPath', () => {
  const BODY = '<nav class=navbar></nav><div class=markdown><p><code>x</code></p></div>';
  const PLAIN = '<!doctype html><html><head></head><body></body></html>';
  const SVG = 'url("data:image/svg+xml;utf8,<svg xmlns=\\"http://www.w3.org/2000/svg\\"></svg>")';
  const stylesheet = [
    face('Inter Variable', INTER),
    face('JetBrains Mono Variable', MONO),
    ':not(upmade-button):where(body,body *){font-family:Inter Variable}',
    'html.plugin-docs{--accent:teal}',
    '[data-theme=light] .navbar{color:black}',
    '[data-theme=dark] .navbar{color:white}',
    '.markdown :not(pre)>code{border:0}',
    'code{font-family:var(--mono)}',
    '[class*=tocCollapsibleButton]{display:none}',
    '.navbar-sidebar{position:fixed;visibility:hidden}',
    '.buttonGroup_dke2{position:absolute}',
    `:root{--separator:${SVG}}`,
    '.markdown{background:url(img/paper.png)}',
    '.unused{color:red}',
  ].join('');
  const page = (body: string) =>
    '<!doctype html><html lang=en class="plugin-docs"><head><title>t</title>' +
    `<link rel=stylesheet href=/assets/css/styles.css /></head><body>${body}</body></html>`;

  const build = () => {
    const outDir = tempDir();
    fs.mkdirSync(path.join(outDir, 'assets', 'css'), { recursive: true });
    fs.mkdirSync(path.join(outDir, 'assets', 'fonts'), { recursive: true });
    fs.mkdirSync(path.join(outDir, 'docs'));
    fs.writeFileSync(path.join(outDir, 'assets', 'css', 'styles.css'), stylesheet);
    for (const file of [INTER, MONO]) fs.writeFileSync(path.join(outDir, 'assets', 'fonts', file), '');
    fs.writeFileSync(path.join(outDir, 'docs', 'index.html'), page(BODY));
    fs.writeFileSync(path.join(outDir, 'plain.html'), PLAIN);
    fs.writeFileSync(path.join(outDir, 'text.html'), page('<p>No code here.</p>'));
    return outDir;
  };

  test('inlines the rules the page uses, loads the stylesheet without blocking, and preloads the fonts', async () => {
    const outDir = build();
    expect(await optimizeCriticalPath({ outDir, baseUrl: '/', logLevel: 'silent' })).toEqual({ pages: 2 });
    const html = fs.readFileSync(path.join(outDir, 'docs', 'index.html'), 'utf8');
    const css = /<style>(.*?)<\/style>/s.exec(html)?.[1] ?? '';

    expect(css).toContain(':not(upmade-button):where(body,body *)');
    expect(css).toContain('html.plugin-docs{');
    expect(css).toContain('[data-theme=light] .navbar');
    expect(css).not.toContain('[data-theme=dark]');
    expect(css).toContain('.markdown :not(pre)>code');
    expect(css).toContain('[class*=tocCollapsibleButton]');
    expect(css).not.toContain('.unused');
    // What React adds on hydration: not in the HTML, but kept.
    expect(css).toContain('.navbar-sidebar{');
    expect(css).toContain('.buttonGroup_dke2{');
    // URLs are kept as they are, but a relative one is resolved against the stylesheet's.
    expect(css).toContain(`:root{--separator:${SVG}}`);
    expect(css).toContain('.markdown{background:url(/assets/css/img/paper.png)}');
    // Both faces, though no rule names JetBrains Mono (code's font is a custom property).
    expect(css).toContain(INTER);
    expect(css).toContain(MONO);

    expect(stylesheetHrefs(html)).toEqual([]);
    expect(html).toContain(nonBlockingStylesheet('/assets/css/styles.css'));
    expect(html.indexOf(`href="/assets/fonts/${INTER}"`)).toBeLessThan(html.indexOf('<style>'));
    expect(html).toContain(`href="/assets/fonts/${MONO}"`);
    // A page without code preloads Inter only (its CSS still has both faces).
    const text = fs.readFileSync(path.join(outDir, 'text.html'), 'utf8');
    expect(text).toContain(`href="/assets/fonts/${INTER}"`);
    expect(text).not.toContain(`<link rel="preload" href="/assets/fonts/${MONO}"`);
    expect(text).toContain(`url(/assets/fonts/${MONO})`);
    // The rest of the page is as it was.
    const tags = /<link rel="preload".*<\/noscript>/s;
    expect(html.replace(tags, '<LINK>')).toBe(page(BODY).replace(/<link rel=stylesheet[^>]*>/, '<LINK>'));
    // A page without a stylesheet is left alone.
    expect(fs.readFileSync(path.join(outDir, 'plain.html'), 'utf8')).toBe(PLAIN);
  });

  test('escapes a <style> in a data URI it puts back, as the rest of the CSS is', async () => {
    const outDir = build();
    const svg = `url("data:image/svg+xml,<svg><style>circle{fill:red}</style><circle r='5'/></svg>")`;
    fs.appendFileSync(path.join(outDir, 'assets', 'css', 'styles.css'), `.navbar{background:${svg}}`);
    await optimizeCriticalPath({ outDir, baseUrl: '/', logLevel: 'silent' });
    const html = fs.readFileSync(path.join(outDir, 'docs', 'index.html'), 'utf8');
    const escaped = String.raw`url("data:image/svg+xml,<svg>\3c style>circle{fill:red}\3c /style>`;
    expect(html).toContain(`.navbar{background:${escaped}`);
  });

  test('leaves a stylesheet that is not in the build render-blocking', async () => {
    const outDir = build();
    const remote = '<link rel=stylesheet href=https://cdn.example.com/katex.css />';
    const missing = '<!doctype html><html><head><link rel=stylesheet href=/gone.css /></head><body></body></html>';
    const docs = path.join(outDir, 'docs', 'index.html');
    fs.writeFileSync(docs, fs.readFileSync(docs, 'utf8').replace('</head>', `${remote}</head>`));
    fs.writeFileSync(path.join(outDir, 'missing.html'), missing);
    expect(await optimizeCriticalPath({ outDir, baseUrl: '/', logLevel: 'silent' })).toEqual({ pages: 2 });
    const html = fs.readFileSync(docs, 'utf8');
    expect(html).toContain(nonBlockingStylesheet('/assets/css/styles.css'));
    expect(html).toContain(remote);
    expect(fs.readFileSync(path.join(outDir, 'missing.html'), 'utf8')).toBe(missing);
  });

  test('changes nothing when run again', async () => {
    const outDir = build();
    await optimizeCriticalPath({ outDir, baseUrl: '/', logLevel: 'silent' });
    const once = fs.readFileSync(path.join(outDir, 'docs', 'index.html'), 'utf8');
    expect(await optimizeCriticalPath({ outDir, baseUrl: '/', logLevel: 'silent' })).toEqual({ pages: 0 });
    expect(fs.readFileSync(path.join(outDir, 'docs', 'index.html'), 'utf8')).toBe(once);
  });
});
