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
 *
 * With `virtualFocus`, the menu never takes focus, e.g. while an input keeps it for typing: a highlighted row stands in
 * for the focused one, and the input forwards its keys as `keydown` events dispatched on the menu's element.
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

  /**
   * Leaves focus where it is, e.g. in an input the user types into, instead of moving it into the menu. A highlighted
   * row then stands in for the focused one: the pointer moves it, and so do the keys dispatched on the menu's element
   * as `keydown` events (↑ and ↓, which reach a nested level's back row too, → or Enter to open an item's children, ← or
   * Enter on the back row to go back, Enter or Tab to pick). A key the menu used is marked with `preventDefault()`. When
   * `items` change, the shown level and the highlighted row stay while they are still there. A polite live region
   * announces the highlighted row.
   */
  @Prop({ reflect: true }) virtualFocus: boolean = false;

  /** With `virtualFocus`: when it changes, e.g. with a new filter, the first item of the shown level is highlighted. */
  @Prop() highlightKey?: string;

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

  /**
   * With `virtualFocus`: the index of the highlighted item of the shown level, or `BACK_ROW` for the back row of a
   * nested level.
   */
  @State() highlightIndex = 0;

  /** `highlightIndex` of a nested level's back row, which comes before the level's items. */
  private static readonly BACK_ROW = -1;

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
  onItemsChange(_items?: IUpmadeMenuItem[], previousItems?: IUpmadeMenuItem[]): void {
    if (this.virtualFocus) {
      this.followItems(previousItems ?? []);
      return;
    }
    this.resetToRoot();
  }

  @Watch('highlightKey')
  onHighlightKeyChange(): void {
    this.highlightIndex = this.firstEnabledIndex(this.currentItems);
  }

  /**
   * With `virtualFocus`, keeps the shown level and the highlighted item across new items, matched by `id`: a level
   * whose parent is gone, or has no children left, gives way to the nearest one above it that is still there.
   */
  private followItems(previousItems: IUpmadeMenuItem[]): void {
    const previousLevel = (this.path.length ? this.path[this.path.length - 1].children : previousItems) ?? [];
    const wasOnBack = this.highlightIndex === UpmadeDrilldownMenu.BACK_ROW;
    const highlightedId = previousLevel[this.highlightIndex]?.id;
    const previousPathLength = this.path.length;
    const path: IUpmadeMenuItem[] = [];
    let level = this.items ?? [];
    for (const parent of this.path) {
      const next = level.find(item => item.id === parent.id && this.hasChildren(item));
      if (!next) {
        break;
      }
      path.push(next);
      level = next.children;
    }
    if (path.length !== this.path.length) {
      clearTimeout(this.leavingTimer);
      this.leaving = null;
      this.direction = null;
      this.scrollTops.length = path.length;
    }
    this.path = path;
    // The back row stays highlighted while its level is still shown.
    if (wasOnBack && path.length > 0 && path.length === previousPathLength) {
      return;
    }
    const index = level.findIndex(item => item.id === highlightedId && !item.isDisabled);
    this.highlightIndex = index >= 0 ? index : this.firstEnabledIndex(level);
  }

  private firstEnabledIndex(items: IUpmadeMenuItem[]): number {
    return Math.max(0, items.findIndex(item => !item.isDisabled));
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
    if (this.virtualFocus) {
      this.pendingFocusIndex = null;
      this.revealHighlight();
    } else {
      this.applyPendingFocus();
    }
  }

  /** Scrolls the highlighted row into the shown level's view, scrolling only the level. */
  private revealHighlight(): void {
    const level = this.currentLevelRef;
    const row = level?.querySelector<HTMLElement>('.drilldown-item.active, .drilldown-back.active');
    if (!level || !row) {
      return;
    }
    const levelRect = level.getBoundingClientRect();
    const rowRect = row.getBoundingClientRect();
    if (rowRect.top < levelRect.top) {
      level.scrollTop -= levelRect.top - rowRect.top;
    } else if (rowRect.bottom > levelRect.bottom) {
      level.scrollTop += rowRect.bottom - levelRect.bottom;
    }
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
    if (this.virtualFocus) {
      this.highlightIndex = focusIndex >= 0 ? focusIndex : this.firstEnabledIndex(this.currentItems);
    }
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

  /**
   * With `virtualFocus`, handles a key the input forwarded: moves the highlight, opens or leaves a level, or picks the
   * highlighted item. Marks a key it used with `preventDefault()`.
   */
  private handleVirtualKeyDown = (event: KeyboardEvent): void => {
    if (!this.virtualFocus || event.defaultPrevented) {
      return;
    }
    const items = this.currentItems;
    const back = UpmadeDrilldownMenu.BACK_ROW;
    // The rows the highlight moves through: a nested level's back row first, then the enabled items.
    const rows = [...(this.path.length > 0 ? [back] : []), ...items.map((item, index) => (item.isDisabled ? null : index)).filter((index): index is number => index !== null)];
    const isOnBack = this.highlightIndex === back && this.path.length > 0;
    const highlighted = isOnBack ? undefined : items[this.highlightIndex];
    const position = rows.indexOf(this.highlightIndex);
    switch (event.key) {
      case 'ArrowDown':
        if (rows.length === 0) return;
        this.highlightIndex = rows[(position + 1) % rows.length];
        break;
      case 'ArrowUp':
        if (rows.length === 0) return;
        this.highlightIndex = rows[position <= 0 ? rows.length - 1 : position - 1];
        break;
      case 'ArrowRight':
        if (!highlighted || highlighted.isDisabled || !this.hasChildren(highlighted)) return;
        this.openChildren(highlighted);
        break;
      case 'ArrowLeft':
        if (this.path.length === 0) return;
        this.goBack();
        break;
      case 'Enter':
      case 'Tab':
        if (event.shiftKey) return;
        if (isOnBack) {
          this.goBack();
          break;
        }
        if (!highlighted || highlighted.isDisabled) return;
        this.activate(highlighted);
        break;
      default:
        return;
    }
    event.preventDefault();
  };

  /** Keeps the focus where it is while the pointer presses a row, with `virtualFocus`. */
  private keepFocus = (event: MouseEvent): void => {
    event.preventDefault();
  };

  private renderItem(item: IUpmadeMenuItem, index: number, isCurrent: boolean) {
    const hasChildren = this.hasChildren(item);
    const isDisabled = !!item.isDisabled;
    const isVirtual = this.virtualFocus;
    const isHighlighted = isVirtual && isCurrent && index === this.highlightIndex && !isDisabled;
    // A checkbox item (`isChecked` set) keeps room for its check mark, so the menu does not change width as it toggles.
    const isCheckbox = !hasChildren && item.isChecked !== undefined;
    return (
      <button
        key={`${index}-${item.id}`}
        type="button"
        role={isCheckbox ? 'menuitemcheckbox' : 'menuitem'}
        aria-checked={isCheckbox ? String(!!item.isChecked) : null}
        class={{ 'drilldown-item': true, disabled: isDisabled, selected: !!item.isSelected, 'has-children': hasChildren, active: isHighlighted }}
        data-index={String(index)}
        data-testid={`menu-item-${item.id}`}
        tabIndex={isCurrent && !isDisabled && !isVirtual ? 0 : -1}
        // `disabled` too (also on a leaving level): the portal's focus trap counts every enabled button as
        // focusable, whatever its tabindex or an inert ancestor.
        disabled={isDisabled || !isCurrent}
        aria-disabled={isDisabled ? 'true' : null}
        aria-haspopup={hasChildren ? 'menu' : null}
        aria-expanded={hasChildren ? 'false' : null}
        onClick={isCurrent ? () => this.activate(item) : undefined}
        onMouseDown={isVirtual ? this.keepFocus : undefined}
        onMouseMove={
          isVirtual && isCurrent && !isDisabled
            ? () => {
                if (this.highlightIndex !== index) {
                  this.highlightIndex = index;
                }
              }
            : undefined
        }
      >
        <span class="drilldown-item-content">
          {item.iconSrc ? (
            <span class="drilldown-item-icon" title={item.iconTooltip}>
              <img class="drilldown-item-image" src={item.iconSrc} alt="" aria-hidden="true" draggable={false} />
            </span>
          ) : (
            item.icon && (
              <span class="drilldown-item-icon" title={item.iconTooltip}>
                <upmade-icon name={item.icon} size={16} style={item.iconColor ?? item.color ? { '--upmade-icon-color': item.iconColor ?? item.color } : undefined}></upmade-icon>
              </span>
            )
          )}
          <span class="drilldown-item-label" style={item.color ? { color: item.color } : undefined}>
            {item.label}
          </span>
        </span>
        {hasChildren && <upmade-icon class="drilldown-chevron" name="chevronRight" size={16} aria-hidden="true"></upmade-icon>}
        {isCheckbox && (
          <upmade-icon class={{ 'drilldown-check': true, checked: !!item.isChecked }} name="check" size={16} aria-hidden="true"></upmade-icon>
        )}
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
              class={{ 'drilldown-back': true, active: this.virtualFocus && isCurrent && this.highlightIndex === UpmadeDrilldownMenu.BACK_ROW }}
              aria-label={`${this.backLabel}, ${parent.label}`}
              title={this.backLabel}
              tabIndex={isCurrent && !this.virtualFocus ? 0 : -1}
              disabled={!isCurrent}
              onClick={isCurrent ? this.goBack : undefined}
              onMouseDown={this.virtualFocus ? this.keepFocus : undefined}
              onMouseMove={
                this.virtualFocus && isCurrent
                  ? () => {
                      if (this.highlightIndex !== UpmadeDrilldownMenu.BACK_ROW) {
                        this.highlightIndex = UpmadeDrilldownMenu.BACK_ROW;
                      }
                    }
                  : undefined
              }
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
    const parent = this.path[this.path.length - 1];
    let announcement = '';
    if (this.virtualFocus) {
      const highlighted = this.currentItems[this.highlightIndex];
      if (this.highlightIndex === UpmadeDrilldownMenu.BACK_ROW && parent) {
        announcement = `${this.backLabel}, ${parent.label}`;
      } else if (highlighted && !highlighted.isDisabled) {
        announcement = highlighted.label;
      }
    }
    return (
      <Host onClick={(event: MouseEvent) => event.stopPropagation()} onKeyDown={this.handleVirtualKeyDown}>
        <div
          class={{ 'drilldown-viewport': true, animating: !!this.leaving, 'grows-up': this.growsUp }}
          ref={el => (this.viewportRef = el)}
          onTransitionEnd={this.handleViewportTransitionEnd}
        >
          {this.leaving && this.renderLevel(this.leaving.path, false)}
          {this.renderLevel(this.path, true)}
        </div>
        {this.virtualFocus && (
          // The focus stays outside the menu, so the highlighted row is announced instead.
          <div class="drilldown-live" aria-live="polite" aria-atomic="true">
            {announcement}
          </div>
        )}
      </Host>
    );
  }
}
