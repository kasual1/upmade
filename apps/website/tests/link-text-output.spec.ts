// Post-build check that no link on the site has text that describes nothing: run `npm run build` first, then
// `npm run test:link-text`. Not part of `npm test`, like the other output checks. LINK_TEXT_BUILD_DIR (relative to
// apps/website or absolute) checks another build directory; Docusaurus_BASE_URL is the build's base URL, as for the
// build itself.
//
// Every page's links go through the rule of Lighthouse's SEO audit "Links do not have descriptive text"
// (tests/support/linkText.ts, which says how to keep a short visible label; tests/link-text.spec.ts tests the rule).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { SITE_URL } from '../site-urls.mjs';
import { nonDescriptiveLinks } from './support/linkText';

const websiteRoot = fileURLToPath(new URL('../', import.meta.url));
const buildRoot = path.resolve(websiteRoot, process.env.LINK_TEXT_BUILD_DIR ?? 'build');
const baseUrl = `/${(process.env.Docusaurus_BASE_URL || '/').split('/').filter(Boolean).join('/')}/`.replace('//', '/');
const pages = fs.existsSync(buildRoot)
  ? fs
      .readdirSync(buildRoot, { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.html') && !file.split(path.sep).includes('assets'))
  : [];

/** The URL a page of the build is loaded from, as Lighthouse loads it: the build's files are at the base URL. */
function pageUrl(file: string): URL {
  return new URL(`${baseUrl}${file.split(path.sep).join('/')}`.replace(/(^|\/)index\.html$/, '$1'), SITE_URL);
}

describe('link text in the built site', () => {
  test('the build exists', () => {
    expect(pages.length, `no HTML in ${buildRoot}: run npm run build first`).toBeGreaterThan(0);
    expect(pages).toContain('index.html');
  });

  test('every link says where it goes (Lighthouse: "Links do not have descriptive text")', () => {
    const failing = pages.flatMap((file) =>
      nonDescriptiveLinks(fs.readFileSync(path.join(buildRoot, file), 'utf8'), pageUrl(file)).map((link) => `${file}: ${link}`),
    );
    expect(failing).toEqual([]);
  });
});
