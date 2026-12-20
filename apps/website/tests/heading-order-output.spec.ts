// Post-build check that no page skips a heading level: run `npm run build` first, then `npm run test:headings`. Not
// part of `npm test`, like the other output checks. HEADING_ORDER_BUILD_DIR (relative to apps/website or absolute)
// checks another build directory.
//
// Every page goes through the rule of Lighthouse's accessibility audit "Heading elements are not in a
// sequentially-descending order" (tests/support/headingOrder.ts; tests/heading-order.spec.ts tests the rule). The
// page's headings include the site's (the footer's column headings are h2s, so any page's h1 or headings can
// precede them).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { headingOrderViolations } from './support/headingOrder';

const websiteRoot = fileURLToPath(new URL('../', import.meta.url));
const buildRoot = path.resolve(websiteRoot, process.env.HEADING_ORDER_BUILD_DIR ?? 'build');
const pages = fs.existsSync(buildRoot)
  ? fs
      .readdirSync(buildRoot, { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.html') && !file.split(path.sep).includes('assets'))
  : [];

describe('heading order in the built site', () => {
  test('the build exists', () => {
    expect(pages.length, `no HTML in ${buildRoot}: run npm run build first`).toBeGreaterThan(0);
    expect(pages).toContain('index.html');
  });

  test('no page skips a heading level (Lighthouse: "Heading elements are not in a sequentially-descending order")', () => {
    const failing = pages.flatMap((file) =>
      headingOrderViolations(fs.readFileSync(path.join(buildRoot, file), 'utf8')).map((jump) => `${file}: ${jump}`),
    );
    expect(failing).toEqual([]);
  });
});
