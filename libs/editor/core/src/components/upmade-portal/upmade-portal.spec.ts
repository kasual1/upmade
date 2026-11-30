jest.mock('@stencil/core', () => ({
  ...jest.requireActual('@stencil/core/internal/testing'),
  Component: () => (cls: any) => cls,
  Prop: () => () => {},
  State: () => () => {},
  Watch: () => () => {},
  Event: () => () => {},
  Listen: () => () => {},
  Element: () => () => {},
  Host: (props: any, children: any[]) => ({ type: 'Host', props, children }),
  h: (tag: any, props: any, ...children: any[]) => ({ type: tag, props, children }),
}));

import { UpmadePortal } from './upmade-portal';

describe('upmade-portal', () => {
  let portal: UpmadePortal;
  let finish: () => void;
  let animate: jest.Mock;

  const open = () => {
    portal.anchor = document.createElement('button');
    (portal as any).openPortal();
    return document.getElementById((portal as any).id)!;
  };

  beforeEach(() => {
    portal = new UpmadePortal();
    portal.host = document.createElement('upmade-portal');
    portal.host.appendChild(document.createElement('div'));
    (portal as any).id = 'portal-test';
    finish = () => {};
    animate = jest.fn(() => ({ finished: new Promise<void>(resolve => (finish = resolve)) }));
    (HTMLElement.prototype as any).animate = animate;
    window.matchMedia = jest.fn(() => ({ matches: false })) as any;
  });

  afterEach(() => {
    delete (HTMLElement.prototype as any).animate;
    document.body.innerHTML = '';
  });

  it('closes at once when not animated', () => {
    const wrapper = open();
    (portal as any).closePortal();

    expect(wrapper.isConnected).toBe(false);
    expect(portal.host.isConnected).toBe(false);
    expect(animate).not.toHaveBeenCalled();
  });

  it('keeps an animated portal shown while it fades out, then removes it', async () => {
    portal.animated = true;
    const wrapper = open();
    (portal as any).closePortal();

    // Still there, no longer found as the open portal, and out of the way of clicks.
    expect(wrapper.isConnected).toBe(true);
    expect(wrapper.id).toBe('');
    expect(wrapper.style.pointerEvents).toBe('none');
    expect(portal.isClosing).toBe(true);
    expect((portal.render() as any).props.style.display).toBe('block');
    const [keyframes] = animate.mock.calls[0];
    expect(keyframes[keyframes.length - 1].opacity).toBe(0);

    finish();
    await Promise.resolve();
    await Promise.resolve();
    expect(wrapper.isConnected).toBe(false);
    expect(portal.host.isConnected).toBe(false);
    expect(portal.isClosing).toBe(false);
  });

  it('keeps the content when it opens again while fading out', async () => {
    portal.animated = true;
    const first = open();
    (portal as any).closePortal();
    const second = open();
    expect(portal.isClosing).toBe(false);

    finish();
    await Promise.resolve();
    await Promise.resolve();
    expect(first.isConnected).toBe(false);
    expect(second.contains(portal.host)).toBe(true);
    expect(portal.isClosing).toBe(false);
  });

  describe('position', () => {
    const rect = (left: number, top: number, width: number, height: number) =>
      ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top }) as DOMRect;

    const place = (setup: () => void) => {
      const wrapper = open();
      setup();
      wrapper.getBoundingClientRect = () => rect(0, 0, 120, 50);
      Object.defineProperty(window, 'innerWidth', { value: 1000, configurable: true });
      Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true });
      (portal as any).calculatePosition();
      return wrapper;
    };

    it('places the content above the position target, at its left edge, with "above-start"', () => {
      const target = document.createElement('div');
      target.getBoundingClientRect = () => rect(300, 600, 400, 0);
      const wrapper = place(() => {
        portal.anchor.getBoundingClientRect = () => rect(310, 700, 24, 24);
        portal.positionTarget = target;
        portal.position = 'above-start';
        portal.offsetX = 0;
        portal.offsetY = 8;
      });

      // Above the target (600 - 50 - 8), not the anchor, and at the target's left edge although it lies left of the middle.
      expect(wrapper.style.top).toBe('542px');
      expect(wrapper.style.left).toBe('300px');
      expect(wrapper.getAttribute('data-upmade-portal-placement')).toBe('above');
    });

    it('goes below the target where it does not fit above', () => {
      const target = document.createElement('div');
      target.getBoundingClientRect = () => rect(300, 20, 400, 0);
      const wrapper = place(() => {
        portal.anchor.getBoundingClientRect = () => rect(310, 30, 24, 24);
        portal.positionTarget = target;
        portal.position = 'above-start';
        portal.offsetY = 8;
      });

      expect(wrapper.style.top).toBe('28px');
      expect(wrapper.getAttribute('data-upmade-portal-placement')).toBe('below');
    });
  });

  it('closes at once without motion', () => {
    portal.animated = true;
    window.matchMedia = jest.fn(() => ({ matches: true })) as any;
    const wrapper = open();
    (portal as any).closePortal();

    expect(wrapper.isConnected).toBe(false);
    expect(animate).not.toHaveBeenCalled();
  });
});
