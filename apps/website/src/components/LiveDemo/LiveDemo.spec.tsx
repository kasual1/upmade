import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test, vi } from 'vitest';
import LiveDemo from './index';

vi.mock('@theme/CodeBlock', () => ({ default: () => null }));
vi.mock('@docusaurus/useDocusaurusContext', () => ({
  default: () => ({ siteConfig: { customFields: { demoBaseUrls: { angular: 'https://demos.example' } } } }),
}));
vi.mock('@docusaurus/router', () => ({ useLocation: () => ({ pathname: '/docs/angular/' }) }));

describe('LiveDemo (server render)', () => {
  test('shows the reset button left of the StackBlitz link', () => {
    const html = renderToStaticMarkup(
      <LiveDemo repoUrl="https://github.com/kasual1/upmade/tree/main/apps/demos/angular" demoPath="/examples/demo" />,
    );
    expect(html).toMatch(/<button[^>]*aria-label="Reset demo"[^>]*><svg[^>]*lucide-rotate-ccw.*<\/button><a[^>]*aria-label="Open in StackBlitz"/s);
  });

  test('shows the reset button without a StackBlitz link', () => {
    const html = renderToStaticMarkup(<LiveDemo iframeUrl="https://demos.example" />);
    expect(html).toContain('aria-label="Reset demo"');
    expect(html).not.toContain('Open in StackBlitz');
  });
});
