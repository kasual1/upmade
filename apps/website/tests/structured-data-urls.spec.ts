import { describe, expect, it } from 'vitest';
import { addTrailingSlashToPageUrls, withPageTrailingSlash } from '../src/utils/structuredDataUrls';

const SITE = 'https://upmade.io';

describe('withPageTrailingSlash', () => {
  it('adds the slash to page URLs of the site, before the query and hash', () => {
    expect(withPageTrailingSlash('https://upmade.io/docs/react/fundamentals/objects', SITE)).toBe('https://upmade.io/docs/react/fundamentals/objects/');
    expect(withPageTrailingSlash('https://upmade.io/blog', SITE)).toBe('https://upmade.io/blog/');
    expect(withPageTrailingSlash('https://upmade.io/docs/x#a', SITE)).toBe('https://upmade.io/docs/x/#a');
    expect(withPageTrailingSlash('https://upmade.io/preview/blog?page=2', `${SITE}/`)).toBe('https://upmade.io/preview/blog/?page=2');
  });

  it('leaves slash URLs, the root, files, other sites and plain text alone', () => {
    for (const value of [
      'https://upmade.io/agentic/',
      'https://upmade.io',
      'https://upmade.io/',
      'https://upmade.io/img/blog/what-is-an-agentic-canvas.png',
      'https://upmade.io/llms.txt',
      'https://upmade.iox/docs',
      'https://github.com/kasual1/upmade',
      'Upmade docs',
    ]) {
      expect(withPageTrailingSlash(value, SITE)).toBe(value);
    }
  });
});

describe('addTrailingSlashToPageUrls', () => {
  it('fixes every page URL in nested JSON-LD and keeps everything else', () => {
    const blogPosting = {
      '@context': 'https://schema.org',
      '@type': 'BlogPosting',
      '@id': 'https://upmade.io/blog/2026/11/01/agentic-canvas',
      mainEntityOfPage: 'https://upmade.io/blog/2026/11/01/agentic-canvas',
      url: 'https://upmade.io/blog/2026/11/01/agentic-canvas',
      headline: 'What is an agentic canvas?',
      image: { '@type': 'ImageObject', url: 'https://upmade.io/img/blog/what-is-an-agentic-canvas.png' },
      isPartOf: { '@type': 'Blog', '@id': 'https://upmade.io/blog' },
      keywords: [],
      wordCount: 1200,
    };
    expect(addTrailingSlashToPageUrls(blogPosting, SITE)).toEqual({
      ...blogPosting,
      '@id': 'https://upmade.io/blog/2026/11/01/agentic-canvas/',
      mainEntityOfPage: 'https://upmade.io/blog/2026/11/01/agentic-canvas/',
      url: 'https://upmade.io/blog/2026/11/01/agentic-canvas/',
      isPartOf: { '@type': 'Blog', '@id': 'https://upmade.io/blog/' },
    });
    expect(blogPosting.url).toBe('https://upmade.io/blog/2026/11/01/agentic-canvas');
  });

  it('fixes the docs breadcrumb items', () => {
    const breadcrumbs = {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Objects', item: 'https://upmade.io/docs/react/fundamentals/objects' }],
    };
    expect(addTrailingSlashToPageUrls(breadcrumbs, SITE).itemListElement[0].item).toBe('https://upmade.io/docs/react/fundamentals/objects/');
  });
});
