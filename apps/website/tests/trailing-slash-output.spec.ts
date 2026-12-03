// Post-build check that the site never links one of its own pages without the trailing slash: run `npm run build`
// first, then `npm run test:urls`. Not part of `npm test`, like the other output checks. With trailingSlash: true,
// Cloudflare Pages answers /page with a 308 to /page/, and Search Console lists every such URL Google finds (in
// links, JSON-LD, feeds or the Markdown exports) under "Page with redirect". Script chunks under assets/ are skipped:
// their route data is not a link.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { SITE_URL } from '../site-urls.mjs';

const websiteRoot = fileURLToPath(new URL('../', import.meta.url));
const buildRoot = path.join(websiteRoot, 'build');
const baseUrl = `/${(process.env.Docusaurus_BASE_URL || '/').split('/').filter(Boolean).join('/')}/`.replace('//', '/');
const files = fs.existsSync(buildRoot)
  ? fs
      .readdirSync(buildRoot, { recursive: true, encoding: 'utf8' })
      .filter((file) => /\.(html|xml|txt|md|json)$/.test(file) && !file.split(path.sep).includes('assets'))
  : [];

const escapedSiteUrl = SITE_URL.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Absolute URLs of the site, in any attribute, JSON-LD value, feed entry or Markdown link. */
const ABSOLUTE = new RegExp(`${escapedSiteUrl}(/[^\\s"'<>)\\]\\\\]*)`, 'g');
/** Root-relative links in HTML attributes and Markdown. */
const RELATIVE = /(?:\bhref=["']?|\]\()(\/(?!\/)[^\s"'<>)]*)/g;

/** Whether a site path would be redirected because it names a page without its trailing slash. */
function isRedirectedPage(sitePath: string): boolean {
  let pathname: string;
  try {
    pathname = decodeURIComponent(sitePath.split(/[?#]/)[0]);
  } catch {
    return false;
  }
  if (!pathname.startsWith(baseUrl) || pathname.endsWith('/')) return false;
  const relativePath = pathname.slice(baseUrl.length);
  if (relativePath.slice(relativePath.lastIndexOf('/') + 1).includes('.')) return false;
  return fs.existsSync(path.join(buildRoot, relativePath, 'index.html'));
}

describe('internal URLs in the build', () => {
  test('the build exists', () => {
    expect(files.length, `${buildRoot} has no pages: run npm run build first`).toBeGreaterThan(0);
  });

  test('no built file names a page of the site without its trailing slash', () => {
    const offenders = new Map<string, Set<string>>();
    for (const file of files) {
      const text = fs.readFileSync(path.join(buildRoot, file), 'utf8');
      const sitePaths = [...text.matchAll(ABSOLUTE), ...text.matchAll(RELATIVE)].map((match) => match[1]);
      for (const sitePath of sitePaths) {
        if (!isRedirectedPage(sitePath)) continue;
        const pages = offenders.get(sitePath) ?? new Set<string>();
        offenders.set(sitePath, pages.add(file));
      }
    }
    const report = [...offenders].map(([sitePath, pages]) => `${sitePath} in ${[...pages].slice(0, 3).join(', ')}${pages.size > 3 ? ` and ${pages.size - 3} more` : ''}`);
    expect(report).toEqual([]);
  });
});
