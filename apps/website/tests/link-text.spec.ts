// The link-text rule of tests/support/linkText.ts (Lighthouse's SEO audit "Links do not have descriptive text") on
// small pages, so it is tested without a build; tests/link-text-output.spec.ts applies it to every page of a build.
import { describe, expect, test } from 'vitest';
import { nonDescriptiveLinks } from './support/linkText';

const page = new URL('https://upmade.io/preview/blog/');
const failing = (links: string) => nonDescriptiveLinks(`<html lang="en"><body>${links}</body></html>`, page);

describe('link text rule', () => {
  test('text that describes nothing fails, in any case and whitespace', () => {
    expect(failing('<a href="/a/">Read more</a><a href="/b/"> LEARN\n more </a><a href="/c/">here</a>')).toEqual([
      'Read more -> /a/',
      'LEARN more -> /b/',
      'here -> /c/',
    ]);
  });

  test('a full URL as the text fails; a shorter label passes', () => {
    expect(failing('<a href="https://github.com/a/b">https://github.com/a/b</a><a href="https://github.com/a/b">a/b</a>')).toEqual([
      'https://github.com/a/b -> https://github.com/a/b',
    ]);
  });

  test('the rest of the text, hidden by CSS, makes it descriptive; text that is never rendered does not', () => {
    expect(failing('<a href="/a/">Read more<span class="srOnly"> about a</span></a>')).toEqual([]);
    expect(
      failing(
        '<a href="/b/">Read more<span hidden> about b</span></a>' +
          '<a href="/c/">Read more<template> about c</template><script>"about c"</script></a>' +
          '<a href="/d/">Read more<svg><title>about d</title></svg></a>',
      ),
    ).toEqual(['Read more -> /b/', 'Read more -> /c/', 'Read more -> /d/']);
  });

  test('a link that is hidden now (an unselected tab) counts, by its whole text and as shown', () => {
    expect(
      failing(
        '<div role="tabpanel" hidden><p>Install it <a href="/a/">here</a>.</p></div>' +
          '<a href="/b/" hidden>Read more</a>' +
          '<div hidden="until-found"><a href="/c/">Learn more</a></div>' +
          // once shown, it reads "Read more"
          '<div role="tabpanel" hidden><a href="/d/">Read more<span hidden> about d</span></a></div>',
      ),
    ).toEqual(['here -> /a/', 'Read more -> /b/', 'Learn more -> /c/', 'Read more -> /d/']);
    expect(failing('<div role="tabpanel" hidden><a href="/e/">Read more<span class="srOnly"> about e</span></a></div>')).toEqual([]);
  });

  test('links that are not part of the page are skipped: in a template, in noscript', () => {
    expect(failing('<template><a href="/a/">here</a></template><noscript><a href="/b/">here</a></noscript>')).toEqual([]);
  });

  test('an aria-label does not count, as in the audit', () => {
    expect(failing('<a href="/a/" aria-label="Read more about a">Read more</a>')).toEqual(['Read more -> /a/']);
  });

  test('links to the page itself are skipped, under the base URL and absolute, with or without a fragment', () => {
    expect(
      failing(
        '<a href="/preview/blog/">More</a><a href="#top">Start</a><a href="/preview/blog/#x">here</a>' +
          '<a href="https://upmade.io/preview/blog/">This</a><a href="">Go</a>',
      ),
    ).toEqual([]);
    // the same path without the base URL, or as index.html, is another URL
    expect(failing('<a href="/blog/">More</a><a href="/preview/blog/index.html">This</a>')).toEqual([
      'More -> /blog/',
      'This -> /preview/blog/index.html',
    ]);
  });

  test('nofollow, javascript: and mailto: links and links without an href are skipped', () => {
    expect(
      failing(
        '<a href="/a/" rel="external nofollow">here</a><a href="JavaScript:void(0)">go</a>' +
          '<a href="mailto:hi@example.com">here</a><a>more</a><a href="  ">more</a>',
      ),
    ).toEqual([]);
    // the audit reads rel as written (Lighthouse 13 flags this one)
    expect(failing('<a href="/b/" rel="NoFollow">here</a>')).toEqual(['here -> /b/']);
  });

  test('an href that does not parse is still checked', () => {
    expect(failing('<a href="http://[bad">here</a>')).toEqual(['here -> http://[bad']);
  });
});
