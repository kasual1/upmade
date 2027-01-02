import { UpmadeWidgetDocumentHelper } from './widget-document.helper';

const options = { approvedHosts: [], token: 'abc123' };

describe('UpmadeWidgetDocumentHelper', () => {
  it('puts the start script before everything the widget brings', () => {
    const page = UpmadeWidgetDocumentHelper.build({ script: 'run()', css: 'p{color:red}', html: '<div id="root"></div>' }, options);
    const order = ['Content-Security-Policy', 'html{overscroll-behavior', 'p{color:red}', "token: 'abc123'", '<div id="root">', 'script.textContent = "run()"'];

    const positions = order.map(part => page.indexOf(part));
    expect(positions.every(position => position > 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    expect(page.startsWith('<!doctype html>')).toBe(true);
  });

  it('keeps code whole that contains tags', () => {
    const script = 'const a = "<!--<script"; const b = `</script><script>alert(1)</script>`; // \u2028';
    const page = UpmadeWidgetDocumentHelper.build({ script }, options);

    expect(page.match(/<\/script>/g)).toHaveLength(2);
    const [, code] = /textContent = ("[^]*");\n/.exec(page)!;
    expect(code).not.toContain('<');
    expect(JSON.parse(code)).toBe(script);
  });

  it('keeps styles inside their element', () => {
    const page = UpmadeWidgetDocumentHelper.build({ script: '', css: 'a::after{content:"</style><script>x</script>"}' }, options);

    expect(page).toContain('content:"<\\/style><script>');
    expect(page.match(/<\/style>/g)).toHaveLength(2);
  });

  it('lets the page reach the approved servers and nothing else', () => {
    const policy = UpmadeWidgetDocumentHelper.getContentSecurityPolicy(['api.example.com', 'localhost:3000']);

    expect(policy).toContain("default-src 'none';");
    expect(policy).toContain("frame-src 'none'");
    expect(policy).toContain('connect-src data: blob: https://api.example.com wss://api.example.com https://localhost:3000 wss://localhost:3000;');
    expect(UpmadeWidgetDocumentHelper.getContentSecurityPolicy([])).toContain('connect-src data: blob:;');
    expect(policy).not.toContain('"');
  });
});
