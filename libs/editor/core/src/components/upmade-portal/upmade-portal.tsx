import { Component, Host, Listen, Prop, State, Watch, h, Event, EventEmitter, Element } from '@stencil/core';
import { ObjectHelper } from '@upmade/core';
import { UpmadeHTMLHelper } from '@upmade/core';
import { UpmadeKeyboardHelper } from '@upmade/core';

@Component({
  tag: 'upmade-portal',
  shadow: true,
})
export class UpmadePortal {
  @Element() host: HTMLElement;

  @Prop() anchor: HTMLElement;
  @Watch('anchor')
  anchorChanged(newValue: HTMLElement) {
    if (newValue) {
      // Moving an open portal to another anchor reopens it, so no stale wrapper stays in the body.
      if (document.getElementById(this.id)) {
        this.closePortal();
      }
      this.openPortal();
      // Use requestAnimationFrame to wait for the browser to paint the portal content
      // so that getBoundingClientRect returns accurate dimensions
      requestAnimationFrame(() => {
        this.calculatePosition();
        this.animateIn();
        if (this.autoFocus) {
          this.focusFirstElement();
        }
      });
    } else {
      this.closePortal();
    }
  }

  @Prop() offsetX: number;
  @Prop() offsetY: number;
  @Prop() autoFocus: boolean = true;
  /**
   * Whether the content fades and scales in as it opens, from the side of the anchor it opens on, and back out as it
   * closes. Off by default. Without motion (`prefers-reduced-motion`), it opens and closes at once.
   */
  @Prop() animated: boolean = false;
  /**
   * The element the content is placed against, when other than `anchor`. The anchor still counts as part of the
   * portal for outside clicks and gets the focus back on Escape.
   */
  @Prop() positionTarget?: HTMLElement;
  /**
   * Where the content goes: `'auto'` (the default) below the target, else above it, aligned to the target's side
   * nearer the edge of the viewport; `'above-start'` above the target, aligned to its left edge, while it fits there.
   */
  @Prop() position: 'auto' | 'above-start' = 'auto';

  /** While an animated portal closes, its content stays shown until it has faded out. */
  @State() isClosing = false;
  /** Counts closes, so only the latest fade-out ends the closing state. */
  private closeToken = 0;

  @Event() close: EventEmitter<void>;

  @Listen('upmade-dismiss-menus', { target: 'window' })
  handleDismissMenus() {
    if (this.portal) {
      this.close.emit();
      this.closePortal();
    }
  }

  @Listen('click', { target: 'window' })
  handleOutsideClick(event: MouseEvent) {
    const isLastPortal = this.lastAddedPortal === this.portal;
    if (!isLastPortal) return;

    const target = event.target as HTMLElement;
    if (!this.host.contains(target)) {
      this.close.emit();
      this.closePortal();
    }
  }

  @Listen('pointerdown', { target: 'document', capture: true, passive: false })
  handleOutsidePointerDown(event: PointerEvent) {
    if (!this.portal) return;
    const isLastPortal = this.lastAddedPortal === this.portal;
    if (!isLastPortal) return;

    const path = event.composedPath();
    const isInsidePortal = path.some(el => el === this.host);
    const isOnAnchor = this.anchor && path.some(el => el === this.anchor);

    if (!isInsidePortal && !isOnAnchor) {
      event.stopPropagation();
      event.preventDefault();
      this.close.emit();
      this.closePortal();
    }
  }

  @Listen('keydown', { target: 'window' })
  handleKeyDown(event: KeyboardEvent) {
    const isLastPortal = this.lastAddedPortal === this.portal;
    if (!isLastPortal) return;

    if (event.key === 'Escape') {
      event.stopPropagation();
      this.anchor.focus();
      this.close.emit();
      this.closePortal();
      return;
    }

    if (event.key === 'Tab') {
      this.trapFocus(event);
      return;
    }

    if (event.key === 'Enter') {
      const activeElement = this.getDeepActiveElement() as HTMLElement;
      if (activeElement?.click) {
        event.preventDefault();
        activeElement.click();
      }
    }
  }

  @Listen('resize', { target: 'window', capture: true })
  handleResize() {
    this.updatePosition();
  }

  @Listen('scroll', { target: 'window', capture: true })
  handleWindowScroll(event: Event) {
    if (!this.portal) return;

    // Scrolling inside the portal content (e.g. a height-constrained menu scrolling a
    // focused input into view) must not close the portal. It moves neither the anchor nor
    // the content's size, so only a field covered by the virtual keyboard needs handling;
    // re-measuring the height here would reset the scroll position of a constrained menu.
    if (event.composedPath().includes(this.host)) {
      if (this.portal.style.visibility === 'visible' && UpmadeKeyboardHelper.isKeyboardOpen()) {
        this.keepFocusedFieldVisible();
      }
      return;
    }

    // While a text field inside the portal is focused, the virtual keyboard shrinks the
    // viewport and the browser scrolls the page to reveal the field. In landscape this
    // pushes the anchor out of view; closing here would blur the field and dismiss the
    // keyboard immediately.
    if (this.isEditingInside()) {
      this.updatePosition();
      return;
    }

    const isInViewport = UpmadeHTMLHelper.isElementInViewport(this.anchor);

    if (!isInViewport) {
      this.anchor?.blur();
      this.closePortal();
      return;
    }

    this.calculatePosition();
  }

  private portal: HTMLElement;
  private id: string = `portal-${ObjectHelper.generateUUID()}`;
  private defaultOffset = 0;
  private minLeft = 0;
  private themeObserver: MutationObserver;
  private visualViewportFrame: number | null = null;
  private contentResizeObserver: ResizeObserver | null = null;
  /** Side of the anchor the portal was last placed on, kept while its content changes size. */
  private placement: 'below' | 'above' | null = null;
  /** A max-height change from the content observer, applied in the next frame (see applyMaxHeight). */
  private maxHeightFrame: number | null = null;
  private readonly keyboardPadding = 8;

  private focusFirstElement() {
    requestAnimationFrame(() => {
      this.firstFocusableElement?.focus?.();
    });
  }

  private getDeepActiveElement(): Element {
    let activeEl = document.activeElement;
    while (activeEl?.shadowRoot?.activeElement) {
      activeEl = activeEl.shadowRoot.activeElement;
    }
    return activeEl;
  }

  private isEditingInside(): boolean {
    const activeElement = this.getDeepActiveElement() as HTMLElement | null;
    if (!activeElement) return false;

    const isEditable = activeElement.tagName === 'INPUT' || activeElement.tagName === 'TEXTAREA' || activeElement.isContentEditable;
    if (!isEditable) return false;

    return this.isInsideHost(activeElement);
  }

  private isInsideHost(node: Node | null): boolean {
    let current: Node | null = node;
    while (current) {
      if (current === this.host) return true;
      current = current.parentNode ?? (current as ShadowRoot).host ?? null;
    }
    return false;
  }

  private trapFocus(event: KeyboardEvent) {
    const focusableElements = UpmadeHTMLHelper.getFocusableElements(this.host);
    if (focusableElements.length === 0) return;

    const firstFocusable = focusableElements[0];
    const lastFocusable = focusableElements[focusableElements.length - 1];
    const activeElement = this.getDeepActiveElement();

    if (event.shiftKey) {
      /* shift + tab */
      if (activeElement === firstFocusable) {
        lastFocusable.focus();
        event.preventDefault();
      }
    } else {
      /* tab */
      if (activeElement === lastFocusable) {
        firstFocusable.focus();
        event.preventDefault();
      }
    }
  }

  private get firstFocusableElement(): HTMLElement | null {
    const slotEl = this.host.shadowRoot?.querySelector('slot') as HTMLSlotElement | null;
    const firstAssigned = slotEl?.assignedElements({ flatten: true })[0] as HTMLElement | undefined;
    if (!firstAssigned) return null;

    const focusable = UpmadeHTMLHelper.getFocusableElements(firstAssigned);
    return focusable[0] ?? firstAssigned;
  }

  private get lastAddedPortal(): HTMLElement | null {
    const portals = Array.from(document.querySelectorAll<HTMLElement>('[id^="portal-"]'));
    return portals.length ? portals[portals.length - 1] : null;
  }

  /** The element the content is placed against. */
  private get target(): HTMLElement {
    return this.positionTarget ?? this.anchor;
  }

  private calculateLeft() {
    if (!this.anchor || !this.portal) return 0;
    const refRect = this.target.getBoundingClientRect();
    const portalRect = this.portal.getBoundingClientRect();

    const offset = this.offsetX ?? this.defaultOffset;

    if (this.position === 'above-start' && this.placement === 'above') {
      const maxStart = window.innerWidth - portalRect.width - this.minLeft;
      return Math.round(Math.max(this.minLeft, Math.min(refRect.left + offset, maxStart)) + window.scrollX);
    }
    
    // Determine alignment based on anchor position
    // If anchor center is past the viewport midpoint, align to end (right edge of anchor)
    const anchorCenter = refRect.left + refRect.width / 2;
    const viewportMidpoint = window.innerWidth / 2;
    const shouldAlignEnd = anchorCenter > viewportMidpoint;

    let left: number;
    if (shouldAlignEnd) {
      // Align portal's right edge to anchor's right edge
      left = refRect.right - portalRect.width - offset;
    } else {
      // Align portal's left edge to anchor's left edge
      left = refRect.left + offset;
    }

    // Clamp to viewport bounds
    const maxLeft = window.innerWidth - portalRect.width - this.minLeft;
    if (left < this.minLeft) left = this.minLeft;
    if (left > maxLeft) left = maxLeft;

    return Math.round(left + window.scrollX);
  }

  /**
   * The portal's height without a max-height: a max-height from a previous placement would make the content seem
   * to fit, and lifting it afterwards would let the content overflow (and, with the content observer, flip back
   * and forth). Content smaller than its max-height has that height anyway. Otherwise the max-height is lifted just
   * for the measurement and the scroll positions inside, which the unconstrained layout resets, are restored.
   */
  private measureNaturalHeight(): number {
    const maxHeight = this.host.style.getPropertyValue('--upmade-portal-max-height');
    const height = this.measureHeight();
    if (!maxHeight || height < parseFloat(maxHeight) - 1) return height;

    const scrolled = this.getScrolledElements();
    this.host.style.removeProperty('--upmade-portal-max-height');
    const naturalHeight = this.measureHeight();
    this.host.style.setProperty('--upmade-portal-max-height', maxHeight);
    scrolled.forEach(([el, scrollTop]) => (el.scrollTop = scrollTop));
    return naturalHeight;
  }

  /** The portal's height; while it animates (see `animated`), without the animation's scale. */
  private measureHeight(): number {
    const isAnimating = typeof this.portal.getAnimations === 'function' && this.portal.getAnimations().length > 0;
    return isAnimating ? this.portal.offsetHeight : this.portal.getBoundingClientRect().height;
  }

  /** The elements inside the portal (shadow roots and slots included) that are scrolled. */
  private getScrolledElements(): Array<[HTMLElement, number]> {
    const scrolled: Array<[HTMLElement, number]> = [];
    const visit = (el: Element) => {
      if (el instanceof HTMLElement && el.scrollTop > 0) scrolled.push([el, el.scrollTop]);
      if (el instanceof HTMLSlotElement) {
        el.assignedElements({ flatten: true }).forEach(visit);
      } else {
        // A shadow host renders its shadow tree; its light children only through slots.
        Array.from((el.shadowRoot ?? el).children).forEach(visit);
      }
    };
    visit(this.host);
    return scrolled;
  }

  /**
   * Sets (or, for `null`, removes) the content's max-height. From the content observer it waits a frame: changing
   * the observed element's size in its callback makes the browser report a "ResizeObserver loop" error.
   */
  private applyMaxHeight(maxHeight: string | null, deferred: boolean) {
    if (this.maxHeightFrame !== null) {
      cancelAnimationFrame(this.maxHeightFrame);
      this.maxHeightFrame = null;
    }
    const apply = () => {
      if (maxHeight === null) {
        this.host.style.removeProperty('--upmade-portal-max-height');
      } else {
        this.host.style.setProperty('--upmade-portal-max-height', maxHeight);
      }
    };
    if ((this.host.style.getPropertyValue('--upmade-portal-max-height') || null) === maxHeight) return;
    if (!deferred) {
      apply();
      return;
    }
    this.maxHeightFrame = requestAnimationFrame(() => {
      this.maxHeightFrame = null;
      if (this.portal) apply();
    });
  }

  private calculateTop(keepPlacement = false) {
    if (!this.anchor || !this.portal) return 0;

    const refRect = this.target.getBoundingClientRect();
    const portalRect = { height: this.measureNaturalHeight() };
    let maxHeight: string | null = null;
    const offset = this.offsetY ?? this.defaultOffset;
    const padding = 8; // Minimum padding from viewport edges

    let top = refRect.bottom + offset;
    const spaceBelow = window.innerHeight - refRect.bottom - offset - padding;
    const spaceAbove = refRect.top - offset - padding;
    const fitsBelow = portalRect.height <= spaceBelow;
    const fitsAbove = portalRect.height <= spaceAbove;

    if (this.position === 'above-start' && fitsAbove) {
      // Asked for above the target: there while it fits, also as its content changes size.
      top = refRect.top - portalRect.height - offset;
      this.placement = 'above';
    } else if (keepPlacement && this.placement === 'above' && fitsAbove) {
      // Content changed size while open above (e.g. a drilldown menu level): keep the bottom at the anchor.
      top = refRect.top - portalRect.height - offset;
    } else if (keepPlacement && this.placement === 'below') {
      // Content changed size while open below: stay below rather than jumping to the other side.
      top = refRect.bottom + offset;
      if (!fitsBelow) {
        maxHeight = `${spaceBelow}px`;
      }
    } else if (fitsBelow) {
      // Fits below the anchor
      top = refRect.bottom + offset;
      this.placement = 'below';
    } else if (fitsAbove) {
      // Fits above the anchor
      top = refRect.top - portalRect.height - offset;
      this.placement = 'above';
    } else {
      // Doesn't fit above or below - constrain the height
      if (spaceBelow >= spaceAbove) {
        // More space below, keep it below with constrained height
        top = refRect.bottom + offset;
        this.placement = 'below';
        maxHeight = `${spaceBelow}px`;
      } else {
        // More space above, position above with constrained height
        top = padding;
        this.placement = 'above';
        maxHeight = `${spaceAbove}px`;
      }
    }

    // From the content observer (keepPlacement) the change waits a frame; the observer then repositions again.
    this.applyMaxHeight(maxHeight, keepPlacement);

    return Math.round(top + window.scrollY);
  }

  private getThemeProvider(): HTMLElement | null {
    if (!this.anchor) return null;

    let current: HTMLElement | null = this.anchor;
    while (current) {
      const provider = current.closest('upmade-editor');
      if (provider instanceof HTMLElement) {
        return provider;
      }

      const portalProvider = current.closest('[id^="portal-"]');
      if (portalProvider instanceof HTMLElement) {
        return portalProvider;
      }

      const root = current.getRootNode();
      if (root instanceof ShadowRoot) {
        current = root.host as HTMLElement;
      } else {
        return null;
      }
    }
    return null;
  }

  private openPortal() {
    // A fade-out still running ends without hiding the content, which moves into the new wrapper.
    this.closeToken++;
    this.isClosing = false;
    this.portal = document.createElement('div');
    this.portal.setAttribute('id', this.id);
    // Above the editor's overlays (toolbar, chat box, corner buttons: z-index 2), which a portal may cover.
    this.portal.style.zIndex = 'var(--upmade-portal-z-index, 3)';
    this.portal.style.position = 'absolute';
    this.portal.style.top = '0px';
    this.portal.style.left = '0px';
    this.portal.style.visibility = 'hidden';

    const themeProvider = this.getThemeProvider();
    if (themeProvider) {
      const applyTheme = () => {
        if (!this.portal) return;
        for (let i = 0; i < themeProvider.style.length; i++) {
          const prop = themeProvider.style[i];
          if (prop.startsWith('--upmade-')) {
            this.portal.style.setProperty(prop, themeProvider.style.getPropertyValue(prop));
          }
        }
      };

      applyTheme();

      this.themeObserver = new MutationObserver(() => applyTheme());
      this.themeObserver.observe(themeProvider, {
        attributes: true,
        attributeFilter: ['style'],
      });
    }

    this.portal.appendChild(this.host);
    document.body.append(this.portal);

    // On iOS the window does not resize when the virtual keyboard opens; only the visual
    // viewport does, so listen to it directly.
    window.visualViewport?.addEventListener('resize', this.handleVisualViewportChange);
    window.visualViewport?.addEventListener('scroll', this.handleVisualViewportChange);

    // Positioning runs once on open; content that changes size while open (e.g. a drilldown menu sliding in
    // another level) is repositioned, so a portal opened above its anchor keeps its bottom there.
    this.placement = null;
    if (typeof ResizeObserver !== 'undefined') {
      this.contentResizeObserver = new ResizeObserver(this.handleContentResize);
      this.contentResizeObserver.observe(this.host);
    }
  }

  private closePortal() {
    this.themeObserver?.disconnect();
    this.themeObserver = null;
    window.visualViewport?.removeEventListener('resize', this.handleVisualViewportChange);
    window.visualViewport?.removeEventListener('scroll', this.handleVisualViewportChange);
    if (this.visualViewportFrame !== null) {
      cancelAnimationFrame(this.visualViewportFrame);
      this.visualViewportFrame = null;
    }
    this.contentResizeObserver?.disconnect();
    this.contentResizeObserver = null;
    this.placement = null;
    if (this.maxHeightFrame !== null) {
      cancelAnimationFrame(this.maxHeightFrame);
      this.maxHeightFrame = null;
    }
    const portal = document.getElementById(this.id);
    if (!portal) return;
    if (this.animated && !this.prefersReducedMotion() && typeof portal.animate === 'function') {
      // Faded out before it goes; reopening meanwhile builds a new wrapper and moves the content into it.
      portal.removeAttribute('id');
      portal.style.pointerEvents = 'none';
      this.isClosing = true;
      const token = ++this.closeToken;
      const done = () => {
        if (portal.contains(this.host)) this.host.remove();
        portal.remove();
        if (token === this.closeToken) this.isClosing = false;
      };
      portal.animate(this.getMotionKeyframes(portal, 4, 0.98).reverse(), { duration: 120, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' }).finished.then(done, done);
      return;
    }
    document.body.removeChild(portal);
    this.host.remove();
  }

  /** Fades and scales an animated portal in, from the side of the anchor it opened on. */
  private animateIn() {
    const portal = this.portal;
    if (!this.animated || !portal || this.prefersReducedMotion() || typeof portal.animate !== 'function') return;
    portal.animate(this.getMotionKeyframes(portal, 6, 0.96), { duration: 160, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
  }

  /** From hidden, slightly shifted towards the anchor and scaled down around the anchor's side, to in place. */
  private getMotionKeyframes(portal: HTMLElement, shift: number, scale: number): Keyframe[] {
    const above = portal.getAttribute('data-upmade-portal-placement') === 'above';
    const transformOrigin = above ? 'bottom left' : 'top left';
    return [
      { opacity: 0, transform: `translateY(${above ? shift : -shift}px) scale(${scale})`, transformOrigin },
      { opacity: 1, transform: 'none', transformOrigin },
    ];
  }

  private prefersReducedMotion(): boolean {
    return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  private handleVisualViewportChange = () => {
    if (this.visualViewportFrame !== null) return;
    this.visualViewportFrame = requestAnimationFrame(() => {
      this.visualViewportFrame = null;
      this.updatePosition();
    });
  };

  /**
   * Called at most once per frame, after layout and before paint, so repositioning here keeps up with content that
   * animates its size (no one-frame lag that would make an above-anchor portal's bottom wobble).
   */
  private handleContentResize = () => {
    // Not before the first positioning, which waits for the content to render (see anchorChanged).
    if (this.portal?.style.visibility !== 'visible') return;
    this.updatePosition(true);
  };

  /**
   * Repositions the portal after a viewport change. While the virtual keyboard is open the
   * portal keeps its size, since the keyboard shrinks the viewport drastically (especially in
   * landscape) and would otherwise collapse its max-height. Instead, only a focused text field
   * inside the portal is kept visible above the keyboard. Layout is recalculated once the
   * keyboard closes.
   */
  private updatePosition(keepPlacement = false) {
    if (!this.anchor || !this.portal) return;

    const isPositioned = this.portal.style.visibility === 'visible';
    if (isPositioned && UpmadeKeyboardHelper.isKeyboardOpen()) {
      this.keepFocusedFieldVisible();
      return;
    }

    this.calculatePosition(keepPlacement);
  }

  /**
   * Makes sure the focused text field inside the portal lies within the visual viewport,
   * i.e. is not covered by the virtual keyboard. First scrolls the portal content (e.g. a long
   * menu), then shifts the whole portal if that is not enough.
   */
  private keepFocusedFieldVisible() {
    const viewport = window.visualViewport;
    if (!viewport || !this.portal || !this.isEditingInside()) return;

    const field = this.getDeepActiveElement() as HTMLElement;
    const visibleTop = viewport.offsetTop + this.keyboardPadding;
    const visibleBottom = viewport.offsetTop + viewport.height - this.keyboardPadding;

    let rect = field.getBoundingClientRect();
    if (rect.top >= visibleTop && rect.bottom <= visibleBottom) return;

    if (rect.bottom > visibleBottom) {
      const scrollContainer = UpmadeHTMLHelper.getScrollableParent(field);
      if (scrollContainer instanceof HTMLElement && this.isInsideHost(scrollContainer)) {
        // Scroll no further than bringing the field to the top of the scroll container.
        const maxScroll = Math.max(0, rect.top - scrollContainer.getBoundingClientRect().top - this.keyboardPadding);
        scrollContainer.scrollTop += Math.min(rect.bottom - visibleBottom, maxScroll);
        rect = field.getBoundingClientRect();
      }
    }

    let shift = 0;
    if (rect.bottom > visibleBottom) {
      shift = visibleBottom - rect.bottom;
    }
    if (rect.top + shift < visibleTop) {
      shift = visibleTop - rect.top;
    }

    if (shift !== 0) {
      const currentTop = parseFloat(this.portal.style.top) || 0;
      this.portal.style.top = `${Math.round(currentTop + shift)}px`;
    }
  }

  private calculatePosition(keepPlacement = false) {
    if (!this.anchor || !this.portal) return;

    const top = this.calculateTop(keepPlacement);
    const left = this.calculateLeft();
    this.portal.style.top = `${top}px`;
    this.portal.style.left = `${left}px`;
    // Content that changes size can grow away from the anchor (e.g. upmade-drilldown-menu keeps its rows in place).
    if (this.placement) {
      this.portal.setAttribute('data-upmade-portal-placement', this.placement);
    }
    this.portal.style.visibility = 'visible';
  }

  render() {
    return (
      <Host style={{ display: this.anchor || this.isClosing ? 'block' : 'none' }}>
        <slot />
      </Host>
    );
  }
}
