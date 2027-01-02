import { WidgetPeer, createDefinition, useSameRealmClone } from '../__fixtures__/widget-board';
import type { UpmadeWidgetDefinition } from '../interfaces/widget.interface';
import { UpmadeIconRegistry } from '../classes/registries/icon-registry.class';
import { UpmadeSvgExportHelper } from './svg-export.helper';
import { UpmadeWidgetCardHelper } from './widget-card.helper';

describe('UpmadeWidgetCardHelper', () => {
  let restoreClone: () => void;
  const peers: WidgetPeer[] = [];

  const addWidget = async (overrides: Partial<UpmadeWidgetDefinition> = {}, name?: string) => {
    const peer = await WidgetPeer.create('me', { widgets: [createDefinition(overrides)] });
    peers.push(peer);
    return peer.add({ name });
  };

  beforeEach(() => {
    restoreClone = useSameRealmClone();
  });

  afterEach(() => {
    peers.splice(0).forEach(peer => peer.close());
    restoreClone();
  });

  it('shows the icon and the title', async () => {
    const card = UpmadeWidgetCardHelper.toSvg(await addWidget(), 320, 400);

    expect(card).toMatch(/^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" width="320" height="400"/);
    expect(card).toContain('>Checklist</text>');
    expect(card).toContain(UpmadeIconRegistry.get('layoutTemplate')!.slice(-60));
  });

  it('shows an icon of the widget as an image and nothing else, whatever it contains', async () => {
    const icon = `data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>`;
    const card = UpmadeWidgetCardHelper.toSvg(await addWidget({ icon }), 320, 400);

    expect(card).toContain('<image href="data:image/svg+xml,&lt;svg xmlns=&quot;');
    expect(card).not.toContain('<script');
  });

  it('never refers to an icon on a server', async () => {
    const card = UpmadeWidgetCardHelper.toSvg(await addWidget({ icon: 'https://example.com/icon.svg' }), 320, 400);

    expect(card).not.toContain('example.com');
  });

  it('escapes the title, cuts a long one and leaves it out where there is no room', async () => {
    const widget = await addWidget({}, `<b>"Trip" & more</b> ${'x'.repeat(100)}`);

    const card = UpmadeWidgetCardHelper.toSvg(widget, 320, 400);
    expect(card).toContain('&lt;b&gt;&quot;Trip&quot; &amp; more&lt;/b&gt;');
    expect(/>([^<]+)<\/text>/.exec(card)![1]).toMatch(/…$/);
    expect(UpmadeWidgetCardHelper.toSvg(widget, 320, 40)).not.toContain('<text');
  });

  it('stands for the widget in an SVG of its objects', async () => {
    const widget = await addWidget();
    widget.scale = 2;

    const svg = UpmadeSvgExportHelper.generateSvg([widget]);
    expect(svg).toContain('width="160" height="200"');
    expect(svg).toContain('>Checklist</text>');
    expect(svg).not.toContain('[Iframe]');
  });
});
