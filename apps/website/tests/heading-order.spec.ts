// The heading-order rule of tests/support/headingOrder.ts (Lighthouse's accessibility audit "Heading elements are not
// in a sequentially-descending order") on small pages, so it is tested without a build;
// tests/heading-order-output.spec.ts applies it to every page of a build.
import { describe, expect, test } from 'vitest';
import { headingOrderViolations, headings } from './support/headingOrder';

const page = (body: string) => `<html lang="en"><body>${body}</body></html>`;

describe('heading order rule', () => {
  test('going down one level at a time and up any number passes', () => {
    expect(headingOrderViolations(page('<h1>a</h1><h2>b</h2><h3>c</h3><h4>d</h4><h2>e</h2><h3>f</h3><h2>g</h2>'))).toEqual([]);
  });

  test('skipping a level going down fails, on the heading after the gap', () => {
    // a short blog post: its title, then the footer's column headings
    expect(headingOrderViolations(page('<h1>Post</h1><p>text</p><footer><h3>Docs</h3><h3>Community</h3></footer>'))).toEqual([
      'h1 "Post" -> h3 "Docs"',
    ]);
    // an API section going straight to its methods
    expect(headingOrderViolations(page('<h1>Editor</h1><h2>Selection</h2><h4>getSelectedObjects</h4><h4>clear</h4>'))).toEqual([
      'h2 "Selection" -> h4 "getSelectedObjects"',
    ]);
  });

  test('the first heading may be any level', () => {
    expect(headingOrderViolations(page('<h3>a</h3><h4>b</h4>'))).toEqual([]);
  });

  test('role="heading" and aria-level count, in document order', () => {
    expect(headings(page('<h1>a</h1><div role="heading">b</div><div role="heading" aria-level="4">c</div><h2 aria-level="3">d</h2>'))).toEqual([
      { level: 1, text: 'a' },
      { level: 2, text: 'b' },
      { level: 4, text: 'c' },
      { level: 3, text: 'd' },
    ]);
    expect(headingOrderViolations(page('<h1>a</h1><div role="heading" aria-level="3">b</div>'))).toEqual(['h1 "a" -> h3 "b"']);
    // an invalid aria-level falls back to the tag
    expect(headings(page('<h3 aria-level="0">a</h3><h4 aria-level="x">b</h4>')).map((h) => h.level)).toEqual([3, 4]);
  });

  test('headings that screen readers do not reach are left out', () => {
    const hidden = [
      '<div hidden><h4>x</h4></div>',
      '<div hidden="until-found"><h4>x</h4></div>',
      '<div inert><h4>x</h4></div>',
      '<h4 aria-hidden="TRUE">x</h4>',
      '<details><summary>s</summary><h4>x</h4></details>',
      // as Docusaurus renders an MDX <details> on the server: closed, the content nested
      '<details data-collapsed="true"><summary>s</summary><div><div><h4>x</h4></div></div></details>',
      '<div style="color: red; display:none"><h4>x</h4></div>',
      '<div style="visibility: hidden"><h4>x</h4></div>',
      '<div style="content-visibility: hidden"><h4>x</h4></div>',
      '<template><h4>x</h4></template>',
      '<noscript><h4>x</h4></noscript>',
    ];
    for (const html of hidden) {
      expect(headingOrderViolations(page(`<h1>a</h1>${html}<h2>b</h2>`)), html).toEqual([]);
      // nor do they fill a gap
      expect(headingOrderViolations(page(`<h1>a</h1>${html.replace(/h4/g, 'h2')}<h3>c</h3>`)), html).toEqual(['h1 "a" -> h3 "c"']);
    }
  });

  test('headings that screen readers reach count, also near hidden ones', () => {
    const shown = [
      '<details><summary><h4>x</h4></summary><p>y</p></details>',
      '<details open><summary>s</summary><h4>x</h4></details>',
      '<div style="visibility: hidden"><h4 style="visibility: visible">x</h4></div>',
      '<h4 style="content-visibility: hidden">x</h4>',
      '<h4 hidden="until-found">x</h4>',
      '<div style="display: block"><h4>x</h4></div>',
    ];
    for (const html of shown) expect(headingOrderViolations(page(`<h1>a</h1><h2>b</h2>${html}`)), html).toEqual(['h2 "b" -> h4 "x"']);
  });

  test('an h1–h6 with a role other than heading is reported, not guessed at', () => {
    expect(
      headingOrderViolations(
        page('<h1>a</h1><h3 role="presentation">b</h3><h2 role="foo">c</h2><h2 role="none foo">d</h2><h2 role="presentation" tabindex="0">e</h2>'),
      ),
    ).toEqual([
      'h3 "b" has role="presentation": leave the role out',
      'h2 "c" has role="foo": leave the role out',
      'h2 "d" has role="none foo": leave the role out',
      'h2 "e" has role="presentation": leave the role out',
    ]);
    // role="heading" in any case, or an empty role, keeps the h1–h6 a heading
    expect(headings(page('<h2 role="HEADING">a</h2><h3 role="">b</h3>'))).toEqual([
      { level: 2, text: 'a' },
      { level: 3, text: 'b' },
    ]);
  });

  test('other elements are headings only with role="heading" exactly, as the audit selects them', () => {
    expect(headings(page('<div role="HEADING" aria-level="3">a</div><div role="heading foo">b</div><div role=" heading">c</div>'))).toEqual([]);
    // so they don't fill a gap either
    expect(headingOrderViolations(page('<h1>a</h1><div role="HEADING" aria-level="2">b</div><h3>c</h3>'))).toEqual(['h1 "a" -> h3 "c"']);
  });

  test('visually hidden headings count', () => {
    expect(headingOrderViolations(page('<h1>a</h1><h3 class="srOnly">b</h3>'))).toEqual(['h1 "a" -> h3 "b"']);
  });
});
