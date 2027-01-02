import { ObjectHelper } from '../../helpers/object.helper';
import { UpmadeDynamicObject } from './dynamic-object.class';
import { UpmadeFrameObject } from './frame-object.class';

/** What the objects did, in order, e.g. `attach a`. Outside the objects, so they stay serializable. */
let calls: string[] = [];

class TestFrameObject extends UpmadeFrameObject {
  override __class__: string = 'TestFrameObject';
  title = 'Test frame';

  constructor(id: string, public page: string = 'one') {
    super();
    this.id = id;
  }

  protected get documentKey(): string {
    return this.page;
  }

  protected buildDocument(): string {
    calls.push(`build ${this.id}`);
    return `<p>${this.page}</p>`;
  }

  protected override onIframeAttached(): void {
    calls.push(`attach ${this.id}, mounted: ${this.isMounted && !!this.elementRef}`);
  }

  protected override onIframeDetached(): void {
    calls.push(`detach ${this.id}, mounted: ${this.isMounted && !!this.elementRef}`);
  }
}

class ReloadingFrameObject extends TestFrameObject {
  protected override get keepsDocumentOnRemount(): boolean {
    return false;
  }
}

class FormFrameObject extends TestFrameObject {
  override get sandboxAttribute(): string {
    return 'allow-scripts allow-forms';
  }
}

describe('UpmadeFrameObject', () => {
  const createIframe = () => document.createElement('iframe');

  beforeEach(() => {
    calls = [];
  });

  it('is an embedded object without content elements', () => {
    const object = new TestFrameObject('a');

    expect(ObjectHelper.isUpmadeEmbeddedObject(object)).toBe(true);
    expect(ObjectHelper.isUpmadeElementAwareObject(object)).toBe(false);
  });

  describe('mounting', () => {
    it('prepares the iframe, connects to it and then loads the page', () => {
      const object = new TestFrameObject('a');
      const iframe = createIframe();

      object.mount(iframe);

      expect(object.elementRef).toBe(iframe);
      expect(iframe.title).toBe('Test frame');
      expect(iframe.getAttribute('sandbox')).toBe('allow-scripts');
      expect(iframe.style.pointerEvents).toBe('none');
      expect(iframe.srcdoc).toBe('<p>one</p>');
      expect(calls).toEqual(['attach a, mounted: true', 'build a']);
    });

    it('lets a subclass choose the sandbox', () => {
      const iframe = createIframe();
      new FormFrameObject('a').mount(iframe);
      expect(iframe.getAttribute('sandbox')).toBe('allow-scripts allow-forms');
    });

    it('does nothing when it is mounted on the same iframe already', () => {
      const object = new TestFrameObject('a');
      const iframe = createIframe();
      object.mount(iframe);
      calls = [];

      object.page = 'two';
      object.mount(iframe);

      expect(calls).toEqual([]);
      expect(iframe.srcdoc).toBe('<p>one</p>');
    });

    it('leaves its iframe before it mounts on another', () => {
      const object = new TestFrameObject('a');
      object.mount(createIframe());
      calls = [];

      const other = createIframe();
      object.mount(other);

      expect(object.elementRef).toBe(other);
      expect(calls).toEqual(['detach a, mounted: true', 'attach a, mounted: true', 'build a']);
    });

    it('releases the iframe once when it unmounts', () => {
      const object = new TestFrameObject('a');
      object.mount(createIframe());
      calls = [];

      object.unmount();
      object.unmount();

      expect(calls).toEqual(['detach a, mounted: true']);
      expect(object.isMounted).toBe(false);
      expect(object.elementRef).toBeNull();
      expect(object.getEmbeddedContentRoots()).toEqual([]);
    });

    it('keeps the page when an instance with the same page mounts on the iframe', () => {
      const iframe = createIframe();
      const previous = new TestFrameObject('a');
      previous.mount(iframe);
      iframe.dispatchEvent(new Event('load'));
      previous.unmount();
      calls = [];

      const replacement = new TestFrameObject('a');
      replacement.mount(iframe);

      expect(calls).toEqual(['attach a, mounted: true']);
      expect(replacement.isDocumentLoaded).toBe(true);
    });

    it('loads the page again when the iframe shows another one or is another one', () => {
      const iframe = createIframe();
      const object = new TestFrameObject('a');
      object.mount(iframe);
      object.unmount();

      object.page = 'two';
      object.mount(iframe);
      expect(iframe.srcdoc).toBe('<p>two</p>');
      object.unmount();

      const other = createIframe();
      object.mount(other);
      expect(other.srcdoc).toBe('<p>two</p>');
    });

    it('loads the page on every mount when a subclass asks for it', () => {
      const iframe = createIframe();
      const object = new ReloadingFrameObject('a');
      object.mount(iframe);
      object.unmount();
      calls = [];

      object.mount(iframe);

      expect(calls).toEqual(['attach a, mounted: true', 'build a']);
    });
  });

  it('reports its document as loaded, and rerenders, once the iframe has loaded the first one', () => {
    const object = new TestFrameObject('a');
    const rerender = jest.fn();
    object._core = { rerender } as any;
    const iframe = createIframe();

    object.mount(iframe);
    expect(object.isDocumentLoaded).toBe(false);

    iframe.dispatchEvent(new Event('load'));
    expect(object.isDocumentLoaded).toBe(true);
    expect(rerender).toHaveBeenCalledTimes(1);

    object.unmount();
    expect(object.isDocumentLoaded).toBe(false);
  });

  it('lets pointer events through while it is interactive, and gives up the focus afterwards', () => {
    const object = new TestFrameObject('a');
    const iframe = createIframe();
    const blur = jest.fn();
    iframe.blur = blur;

    object.setIsInteractive(true);
    object.mount(iframe);
    expect(iframe.style.pointerEvents).toBe('auto');
    expect(blur).not.toHaveBeenCalled();

    object.setIsInteractive(false);
    expect(object.isInteractive).toBe(false);
    expect(iframe.style.pointerEvents).toBe('none');
    expect(blur).toHaveBeenCalledTimes(1);
  });

  it('has the focus while it is interactive and its iframe is the active element', () => {
    const object = new TestFrameObject('a');
    const iframe = createIframe();
    object.mount(iframe);
    let activeElement = iframe;
    Object.defineProperty(document, 'activeElement', { configurable: true, get: () => activeElement });

    expect(object.hasFocusedInputElement()).toBe(false);
    object.setIsInteractive(true);
    expect(object.hasFocusedInputElement()).toBe(true);

    activeElement = createIframe();
    expect(object.hasFocusedInputElement()).toBe(false);
    delete (document as { activeElement?: unknown }).activeElement;
  });

  it('has the focus inside a shadow root, where the document only knows the host', () => {
    const object = new TestFrameObject('a');
    const iframe = createIframe();
    const root: { host: unknown; activeElement: unknown } = { host: {}, activeElement: iframe };
    iframe.getRootNode = () => root as unknown as Node;
    object.mount(iframe);
    object.setIsInteractive(true);

    expect(object.hasFocusedInputElement()).toBe(true);
    root.activeElement = null;
    expect(object.hasFocusedInputElement()).toBe(false);
  });

  describe('replacing an instance', () => {
    it('hands over the iframe with its page and the selection state', () => {
      const iframe = createIframe();
      const previous = new TestFrameObject('a');
      previous.mount(iframe);
      previous.setIsInteractive(true);
      previous.isSelected = true;
      previous.isHovered = true;
      calls = [];

      const replacement = new TestFrameObject('b');
      replacement.adoptTransientStateFrom(previous);

      expect(calls).toEqual(['detach a, mounted: true', 'attach b, mounted: true']);
      expect(replacement).toMatchObject({ isMounted: true, isInteractive: true, isSelected: true, isHovered: true });
      expect(replacement.elementRef).toBe(iframe);
      expect(iframe.style.pointerEvents).toBe('auto');
      expect(previous.isMounted).toBe(false);
      expect(previous.elementRef).toBeNull();
    });

    it('loads the page again, with its sandbox, when it changed', () => {
      const iframe = createIframe();
      const previous = new TestFrameObject('a');
      previous.mount(iframe);

      const replacement = new FormFrameObject('b', 'two');
      replacement.adoptTransientStateFrom(previous);

      expect(iframe.srcdoc).toBe('<p>two</p>');
      expect(iframe.getAttribute('sandbox')).toBe('allow-scripts allow-forms');
    });

    it('takes over only the selection state of an instance that is not mounted', () => {
      const previous = new TestFrameObject('a');
      previous.isSelected = true;

      const replacement = new TestFrameObject('b');
      replacement.adoptTransientStateFrom(previous);

      expect(replacement.isSelected).toBe(true);
      expect(replacement.isMounted).toBe(false);
      expect(calls).toEqual([]);
    });

    it('takes over nothing from another type of object', () => {
      const previous = new UpmadeDynamicObject();
      previous.isSelected = true;

      const replacement = new TestFrameObject('b');
      replacement.adoptTransientStateFrom(previous);

      expect(replacement.isSelected).toBe(false);
    });
  });

  it('saves its radius and shadow, and ignores values it cannot use', () => {
    const object = new TestFrameObject('a');
    object.borderRadius = '50%';
    object.boxShadow = 'none';
    object.mount(createIframe());

    const saved = object.serialize();
    expect(saved).toMatchObject({ id: 'a', borderRadius: '50%', boxShadow: 'none' });
    expect(new TestFrameObject('b').deserialize<TestFrameObject>(saved)).toMatchObject({ id: 'a', borderRadius: '50%', boxShadow: 'none', isMounted: false });

    const invalid = new TestFrameObject('b').deserialize<TestFrameObject>({ borderRadius: { top: 4 }, boxShadow: 4 });
    expect(invalid.borderRadius).toBeUndefined();
    expect(invalid.boxShadow).toBeUndefined();
  });

  it('is copied and cloned without its iframe', () => {
    const object = new TestFrameObject('a');
    object.borderRadius = 8;
    const iframe = createIframe();
    object.mount(iframe);

    const copy = object.copy();
    const clone = object.clone();

    expect(copy.id).not.toBe('a');
    expect(clone.id).toBe('a');
    [copy, clone].forEach(other => {
      expect(other).toBeInstanceOf(TestFrameObject);
      expect(other.borderRadius).toBe(8);
      expect(other.isMounted).toBe(false);
      expect(other.elementRef).toBeNull();
    });
    expect(object.elementRef).toBe(iframe);
  });
});
