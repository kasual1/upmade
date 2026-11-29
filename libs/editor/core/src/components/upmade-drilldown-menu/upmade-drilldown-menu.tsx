import { Component, Element, Event, EventEmitter, h, Host, Method, Prop, State, Watch } from '@stencil/core';
import { IUpmadeMenuItem, IUpmadeMenuItemSelectEvent } from '@upmade/core';

type UpmadeDrilldownDirection = 'forward' | 'back';

/** A level that slides out while the next one slides in. */
interface UpmadeDrilldownLeavingLevel {
  path: IUpmadeMenuItem[];
  direction: UpmadeDrilldownDirection;
  /** Height when it started to leave, kept so its scroll position stays put while it slides out. */
  height: number;
  /** Transform and opacity it leaves from when it was still sliding in (a quick second navigation). */
  fromTransform?: string;
  fromOpacity?: string;
}

/** The `@keyframes` of a leaving level, per direction (see the CSS). */
const LEAVE_ANIMATIONS: Record<UpmadeDrilldownDirection, string> = {
  forward: 'drilldown-leave-to-left',
  back: 'drilldown-leave-to-right',
};

/**
 * A menu whose items can have nested children (any depth). Picking an item with children keeps the menu
 * open and slides its children in, with a header to go back; picking any other item emits `itemSelect`.
 * Looks like `upmade-menu` and uses its `--upmade-menu-*` CSS variables.
 */
@Component({
  tag: 'upmade-drilldown-menu',
  styleUrl: 'upmade-drilldown-menu.css',
  shadow: true,
})
export class UpmadeDrilldownMenu {
  /** Duration of the slide and height animation in ms. Keep in sync with the CSS. */
  private static readonly ANIMATION_DURATION = 200;

  @Element() host!: HTMLElement;

  /** Items of the root level. An item with `children` opens them as the next level instead of being picked. */
  @Prop() items: IUpmadeMenuItem[] = [];

  /** Accessible label of the back button of nested levels. */
  @Prop() backLabel: string = 'Back';

  /** Emitted when an item without children is picked, with its immediate parent (`null` on the root level). */
  @Event() itemSelect!: EventEmitter<IUpmadeMenuItemSelectEvent>;

  /** The opened parents, from the root level's down to the shown level's. Empty on the root level. */
  @State() path: IUpmadeMenuItem[] = [];

  @State() leaving: UpmadeDrilldownLeavingLevel | null = null;

  /** Direction of the last navigation, which picks the slide-in animation of the shown level. */
  @State() direction: UpmadeDrilldownDirection | null = null;

  /**
   * Whether the menu grows and shrinks at its top edge, i.e. a portal opened it above its anchor and keeps its
   * bottom in place. The levels then stay at the bottom while the height animates, so they slide in horizontally
   * instead of moving up with the top edge.
   */
  @State() growsUp = false;

  private viewportRef?: HTMLDivElement;

  private currentLevelRef?: HTMLDivElement;

  /** Viewport height before the last navigation, from which the height animates to the new level's. */
  private pendingHeightFrom: number | null = null;

  /** Index of the item to focus after rendering: `-1` focuses the first enabled item. */
  private pendingFocusIndex: number | null = null;

  /** Scroll positions of the levels above the shown one, restored when going back. */
  private scrollTops: number[] = [];

  private leavingTimer?: ReturnType<typeof setTimeout>;

  @Watch('items')
  onItemsChange(): void {
    this.resetToRoot();
  }

  /** Shows the root level again, without animation. */
  @Method()
  async reset(): Promise<void> {
    this.resetToRoot();
  }

  disconnectedCallback(): void {
    clearTimeout(this.leavingTimer);
  }

  componentDidRender(): void {
    this.sizeCurrentLevel();
    this.restoreScroll();
    this.applyPendingFocus();
  }

  private resetToRoot(): void {
    clearTimeout(this.leavingTimer);
    this.path = [];
    this.leaving = null;
    this.direction = null;
    this.scrollTops = [];
    this.pendingHeightFrom = null;
    this.pendingFocusIndex = null;
    if (this.viewportRef) {
      this.viewportRef.style.height = '';
    }
  }

  private get currentItems(): IUpmadeMenuItem[] {
    const parent = this.path[this.path.length - 1];
    return (parent ? parent.children : this.items) ?? [];
  }

  private hasChildren(item: IUpmadeMenuItem): boolean {
    return Array.isArray(item.children) && item.children.length > 0;
  }

  private get shouldAnimate(): boolean {
    return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  private navigate(path: IUpmadeMenuItem[], direction: UpmadeDrilldownDirection, focusIndex: number): void {
    clearTimeout(this.leavingTimer);
    this.growsUp = this.host.closest?.('[data-upmade-portal-placement]')?.getAttribute('data-upmade-portal-placement') === 'above';

    if (this.shouldAnimate && this.viewportRef && this.currentLevelRef) {
      // The current, possibly mid-animation height, so a quick second navigation continues smoothly.
      this.pendingHeightFrom = this.viewportRef.getBoundingClientRect().height;
      // Mid-slide, the level that was sliding in leaves from where it is instead of snapping back to fully shown.
      const motion = this.leaving ? this.getMotion(this.currentLevelRef) : {};
      this.leaving = { path: this.path, direction, height: this.currentLevelRef.getBoundingClientRect().height, ...motion };
      // Fallback for a missing animationend (e.g. the element got hidden mid-animation).
      this.leavingTimer = setTimeout(() => (this.leaving = null), UpmadeDrilldownMenu.ANIMATION_DURATION + 100);
    } else {
      this.leaving = null;
      this.pendingHeightFrom = null;
    }

    if (direction === 'forward') {
      this.scrollTops[this.path.length] = this.currentLevelRef?.scrollTop ?? 0;
    }

    this.direction = direction;
    this.path = path;
    this.pendingFocusIndex = focusIndex;
  }

  /** The level's transform and opacity right now, mid-animation included. */
  private getMotion(level: HTMLElement): Pick<UpmadeDrilldownLeavingLevel, 'fromTransform' | 'fromOpacity'> {
    try {
      const style = window.getComputedStyle(level);
      return {
        fromTransform: style.transform && style.transform !== 'none' ? style.transform : undefined,
        fromOpacity: style.opacity || undefined,
      };
    } catch {
      return {};
    }
  }

  private levelKey(path: IUpmadeMenuItem[]): string {
    return path.map(item => item.id).join('/') || '/';
  }

  private openChildren(item: IUpmadeMenuItem): void {
    this.navigate([...this.path, item], 'forward', -1);
  }

  private goBack = (): void => {
    if (this.path.length === 0) {
      return;
    }
    const parent = this.path[this.path.length - 1];
    const path = this.path.slice(0, -1);
    const siblings = (path.length ? path[path.length - 1].children : this.items) ?? [];
    this.navigate(path, 'back', Math.max(0, siblings.indexOf(parent)));
  };

  private activate(item: IUpmadeMenuItem): void {
    if (item.isDisabled) {
      return;
    }
    if (this.hasChildren(item)) {
      this.openChildren(item);
      return;
    }
    this.itemSelect.emit({ item, parent: this.path[this.path.length - 1] ?? null });
  }

  /**
   * While a level slides in, it gets its final height (what the viewport gives it) right away and keeps it: it is
   * the scroller from the start, so a restored scroll position sticks, and its scrollbar does not appear (narrowing
   * the rows) only when the slide ends. The viewport's height animates from the previous level's to it.
   */
  private sizeCurrentLevel(): void {
    const from = this.pendingHeightFrom;
    this.pendingHeightFrom = null;
    const viewport = this.viewportRef;
    const level = this.currentLevelRef;
    if (!viewport || !level) {
      return;
    }
    if (!this.leaving) {
      level.style.height = '';
      return;
    }
    if (from === null) {
      // A re-render mid-slide: the level keeps the height it was given.
      return;
    }

    viewport.style.height = '';
    level.style.height = '';
    const to = viewport.getBoundingClientRect().height;
    level.style.height = `${to}px`;
    if (Math.abs(from - to) < 0.5) {
      return;
    }

    // From the old height (auto → px does not transition), then transition to the new one.
    viewport.style.height = `${from}px`;
    void viewport.offsetHeight;
    viewport.style.height = `${to}px`;
  }

  private handleViewportTransitionEnd = (event: TransitionEvent): void => {
    // Back to auto at the same height, so later content changes size the menu again.
    if (event.target === this.viewportRef && event.propertyName === 'height') {
      this.viewportRef.style.height = '';
    }
  };

  private handleAnimationEnd = (event: AnimationEvent): void => {
    const leaving = this.leaving;
    const target = event.target as HTMLElement;
    // Only the end of the level leaving now: a quick second navigation sets a new one before the previous leaving
    // level is removed, and that one's animationend must not end the new slide.
    if (!leaving || target?.getAttribute?.('data-key') !== this.levelKey(leaving.path) || event.animationName !== LEAVE_ANIMATIONS[leaving.direction]) {
      return;
    }
    clearTimeout(this.leavingTimer);
    this.leaving = null;
  };

  /** Ignores the `null` Stencil passes when the previous level's element is removed after the new one was set. */
  private setCurrentLevelRef = (el: HTMLDivElement | null): void => {
    if (el) {
      this.currentLevelRef = el;
    }
  };

  private restoreScroll(): void {
    const level = this.currentLevelRef;
    if (!level || this.direction !== 'back' || this.pendingFocusIndex === null) {
      return;
    }
    const scrollTop = this.scrollTops[this.path.length];
    if (scrollTop) {
      level.scrollTop = scrollTop;
    }
    this.scrollTops.length = this.path.length;
  }

  private applyPendingFocus(): void {
    const index = this.pendingFocusIndex;
    this.pendingFocusIndex = null;
    if (index === null || !this.currentLevelRef) {
      return;
    }

    const rows = Array.from(this.currentLevelRef.querySelectorAll<HTMLElement>('.drilldown-item'));
    const target = index >= 0 ? rows[index] : rows.find(row => row.getAttribute('aria-disabled') !== 'true');
    const fallback = this.currentLevelRef.querySelector<HTMLElement>('.drilldown-back');
    // No scrolling: mid-slide the level is translated, and scrolling the viewport to it would break the animation.
    (target && target.getAttribute('aria-disabled') !== 'true' ? target : fallback ?? target)?.focus?.({ preventScroll: true });
  }

  /** The keyboard-reachable elements of the shown level: the back button and the enabled items. */
  private getFocusableRows(): HTMLElement[] {
    if (!this.currentLevelRef) {
      return [];
    }
    return Array.from(this.currentLevelRef.querySelectorAll<HTMLElement>('.drilldown-back, .drilldown-item')).filter(
      el => el.getAttribute('aria-disabled') !== 'true',
    );
  }

  private handleKeyDown = (event: KeyboardEvent): void => {
    const rows = this.getFocusableRows();
    const target = event.target as HTMLElement;
    const index = rows.indexOf(target);
    let next: HTMLElement | undefined;

    switch (event.key) {
      case 'ArrowDown':
        next = rows[(index + 1) % rows.length];
        break;
      case 'ArrowUp':
        next = rows[index <= 0 ? rows.length - 1 : index - 1];
        break;
      case 'Home':
        next = rows[0];
        break;
      case 'End':
        next = rows[rows.length - 1];
        break;
      case 'ArrowRight': {
        const item = this.currentItems[Number(target?.getAttribute?.('data-index') ?? NaN)];
        if (item && this.hasChildren(item) && !item.isDisabled) {
          this.openChildren(item);
        }
        break;
      }
      case 'ArrowLeft':
      case 'Backspace':
        this.goBack();
        break;
      default:
        // Enter and Space activate the focused button natively; Escape and Tab are the portal's.
        return;
    }

    // Keep arrow keys and Backspace from reaching the editor (e.g. moving or deleting the selection).
    event.preventDefault();
    event.stopPropagation();
    next?.focus();
  };

  private renderItem(item: IUpmadeMenuItem, index: number, isCurrent: boolean) {
    const hasChildren = this.hasChildren(item);
    const isDisabled = !!item.isDisabled;
    return (
      <button
        key={`${index}-${item.id}`}
        type="button"
        role="menuitem"
        class={{ 'drilldown-item': true, disabled: isDisabled, selected: !!item.isSelected, 'has-children': hasChildren }}
        data-index={String(index)}
        data-testid={`menu-item-${item.id}`}
        tabIndex={isCurrent && !isDisabled ? 0 : -1}
        // `disabled` too (also on a leaving level): the portal's focus trap counts every enabled button as
        // focusable, whatever its tabindex or an inert ancestor.
        disabled={isDisabled || !isCurrent}
        aria-disabled={isDisabled ? 'true' : null}
        aria-haspopup={hasChildren ? 'menu' : null}
        aria-expanded={hasChildren ? 'false' : null}
        onClick={isCurrent ? () => this.activate(item) : undefined}
      >
        <span class="drilldown-item-content">
          {item.icon && (
            <span class="drilldown-item-icon" title={item.iconTooltip}>
              <upmade-icon name={item.icon} size={16} style={item.iconColor ?? item.color ? { '--upmade-icon-color': item.iconColor ?? item.color } : undefined}></upmade-icon>
            </span>
          )}
          <span class="drilldown-item-label" style={item.color ? { color: item.color } : undefined}>
            {item.label}
          </span>
        </span>
        {hasChildren && <upmade-icon class="drilldown-chevron" name="chevronRight" size={16} aria-hidden="true"></upmade-icon>}
      </button>
    );
  }

  private renderLevel(path: IUpmadeMenuItem[], isCurrent: boolean) {
    const parent = path[path.length - 1] ?? null;
    const items = (parent ? parent.children : this.items) ?? [];
    const leaving = this.leaving;
    const animation = isCurrent ? (this.direction && leaving ? `enter-${this.direction}` : null) : `leave-${leaving.direction}`;
    const key = this.levelKey(path);
    let style: Record<string, string> | undefined;
    if (!isCurrent) {
      style = { height: `${leaving.height}px` };
      if (leaving.fromTransform) style['--drilldown-leave-from-transform'] = leaving.fromTransform;
      if (leaving.fromOpacity) style['--drilldown-leave-from-opacity'] = leaving.fromOpacity;
    }

    return (
      <div
        key={key}
        data-key={key}
        ref={isCurrent ? this.setCurrentLevelRef : undefined}
        class={{ 'drilldown-level': true, current: isCurrent, leaving: !isCurrent, [animation]: !!animation }}
        style={style}
        aria-hidden={isCurrent ? null : 'true'}
        inert={!isCurrent}
        onKeyDown={isCurrent ? this.handleKeyDown : undefined}
        onAnimationEnd={this.handleAnimationEnd}
      >
        <div class="drilldown-list" role="menu" aria-label={parent?.label}>
          {parent && (
            // A menuitem of the level's menu, since the arrow keys reach it; its name keeps the visible parent label.
            <button
              type="button"
              role="menuitem"
              class="drilldown-back"
              aria-label={`${this.backLabel}, ${parent.label}`}
              title={this.backLabel}
              tabIndex={isCurrent ? 0 : -1}
              disabled={!isCurrent}
              onClick={isCurrent ? this.goBack : undefined}
            >
              <upmade-icon name="chevronLeft" size={16} aria-hidden="true"></upmade-icon>
              <span class="drilldown-back-label">{parent.label}</span>
            </button>
          )}
          {items.map((item, index) => this.renderItem(item, index, isCurrent))}
        </div>
      </div>
    );
  }

  render() {
    return (
      <Host onClick={(event: MouseEvent) => event.stopPropagation()}>
        <div
          class={{ 'drilldown-viewport': true, animating: !!this.leaving, 'grows-up': this.growsUp }}
          ref={el => (this.viewportRef = el)}
          onTransitionEnd={this.handleViewportTransitionEnd}
        >
          {this.leaving && this.renderLevel(this.leaving.path, false)}
          {this.renderLevel(this.path, true)}
        </div>
      </Host>
    );
  }
}
