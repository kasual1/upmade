import { Component, Element, Event, EventEmitter, h, Host, Listen, Method, Prop, State, Watch } from '@stencil/core';
import {
  IUpmadeMenuItem,
  IUpmadeMenuItemSelectEvent,
  UPMADE_CHAT_BOX_MENU_MENTION_ITEM,
  UpmadeChatBoxChip,
  UpmadeChatBoxMention,
  UpmadeChatBoxMentionItem,
  UpmadeMentionTrigger,
  UpmadeTermKey,
  filterMentionItems,
  findMentionTrigger,
  getMentionText,
  isMentionIntact,
  updateMentionsForEdit,
} from '@upmade/core';

export type UpmadeChatBoxMode = 'collapsed' | 'expanded';

/**
 * Whether a key belongs to an input method's composition. Safari fires the Enter that confirms one after
 * `compositionend`, with `isComposing` unset but key code 229.
 */
function isComposingKey(event: KeyboardEvent): boolean {
  return event.isComposing || event.keyCode === 229;
}

/** A text of the box with the mentions it had, as undo and redo restore it. */
interface UpmadeMentionHistoryEntry {
  text: string;
  mentions: UpmadeChatBoxMention[];
}

/** The index of the last entry with the given text before `end`, or -1. */
function findHistoryEntry(entries: readonly UpmadeMentionHistoryEntry[], text: string, end = entries.length): number {
  for (let index = end - 1; index >= 0; index--) {
    if (entries[index].text === text) {
      return index;
    }
  }
  return -1;
}

@Component({
  tag: 'upmade-chat-box',
  styleUrl: 'upmade-chat-box.css',
  shadow: true,
})
export class UpmadeChatBox {
  /** Chips shown at most; the rest are summarized as "+N more". */
  private static readonly MAX_VISIBLE_CHIPS = 3;

  /** Time in ms after the last caret movement before the caret starts blinking again. */
  private static readonly CARET_IDLE_DELAY = 150;

  /** Distance in px between the `@` menu and the line of its `@`, as between the "+" menu and its button. */
  private static readonly MENTION_MENU_OFFSET = 4;

  /** Space in px the `@` menu keeps from the edges that clip it. */
  private static readonly MENTION_MENU_MARGIN = 8;

  /** Matches the `@` menu lists at most; typing narrows the rest down. */
  private static readonly MAX_MENTION_MENU_ITEMS = 50;

  /** Texts whose mentions are remembered for undo. */
  private static readonly MAX_MENTION_HISTORY = 100;

  /** Current text value of the chat box. */
  @Prop({ mutable: true }) value: string = '';

  /**
   * Display mode. `collapsed` shows a single row and switches to `expanded`
   * automatically while focused once the text no longer fits on one line,
   * collapsing again when focus is lost.
   */
  @Prop({ mutable: true, reflect: true }) mode: UpmadeChatBoxMode = 'collapsed';

  /** Placeholder text shown when the chat box is empty. Falls back to the localized term. */
  @Prop() placeholder?: string;

  /** Whether the chat box is disabled. */
  @Prop() disabled: boolean = false;

  /** Whether to show a circulating progress indicator around the chat box border. */
  @Prop() loading: boolean = false;

  /** Resolved localized strings keyed by term key, supplied by the editor. */
  @Prop() terms: Partial<Record<UpmadeTermKey, string>> = {};

  /**
   * Chips shown above the box, e.g. the object or element the next prompt refers to.
   * The first three share one row as wide as the box; the rest are summarized as "+N more".
   * The box never changes this array: pass a new array to add, change or remove chips.
   * Each chip's remove button emits `chatChipRemove`.
   */
  @Prop() chips: UpmadeChatBoxChip[] = [];

  /**
   * Items of the "+" menu left of the input. The "+" is hidden without items. An item with `children` drills down:
   * the menu stays open and slides in its children (any depth), with a back button. A picked item's `action` runs
   * with its parent, then `menuItemSelect` is emitted. `isVisible` (also a function) hides items at every level,
   * and an item whose children are all hidden is hidden too; a label that is a term key is translated.
   */
  @Prop() menuItems: IUpmadeMenuItem[] = [];

  /**
   * Whether typing `@` at the start of the text or after a space opens a menu of `mentionItems` above the box, and
   * whether the "+" menu shows `UPMADE_CHAT_BOX_MENU_MENTION_ITEM`. Picking an item replaces what was typed with
   * `@` and its label; editing that text afterwards turns it back into plain text.
   */
  @Prop() mentionsEnabled: boolean = false;

  /**
   * What the `@` menu offers, best first. The box filters them by what is typed after `@`: labels that start with it
   * first, then labels with a word that does, then labels and `keywords` that contain it. Set it when
   * `mentionQueryChange` reports that a mention starts; a menu that is open follows later changes.
   */
  @Prop() mentionItems: UpmadeChatBoxMentionItem[] = [];

  /** Emitted when an item of the "+" menu is picked, after its `action`. */
  @Event() menuItemSelect!: EventEmitter<IUpmadeMenuItemSelectEvent>;

  /**
   * Emitted with what is typed after `@` while the caret is in a mention being typed, e.g. `''` right after typing
   * `@`, and with `null` once it is not.
   */
  @Event() mentionQueryChange!: EventEmitter<string | null>;

  /**
   * Emitted with all mentions in the text, in text order, whenever one is added or removed: by picking an item, by
   * editing or deleting its text, by `removeMentions()`, or when the text is cleared, e.g. after sending.
   */
  @Event() mentionsChange!: EventEmitter<UpmadeChatBoxMention[]>;

  /** Emitted with the current text when the user submits the chat box. */
  @Event() chatSubmit!: EventEmitter<string>;

  /** Emitted when the user stops the current response. */
  @Event() chatStop!: EventEmitter<void>;

  /** Emitted when the mode changes, including automatic expansion. */
  @Event() modeChange!: EventEmitter<UpmadeChatBoxMode>;

  /** Emitted with the chip whose remove button the user activated. The chip stays until `chips` no longer contains it. */
  @Event() chatChipRemove!: EventEmitter<UpmadeChatBoxChip>;

  private textareaRef?: HTMLTextAreaElement;

  private caretRef?: HTMLDivElement;

  private caretMirror?: HTMLDivElement;

  private caretFrame?: number;

  private caretIdleTimer?: ReturnType<typeof setTimeout>;

  private resizeObserver?: ResizeObserver;

  private shouldRevealCaret = false;

  /** Set by keyboard input so only typing (not clicking or focusing) keeps the caret solid. */
  private isTyping = false;

  @Element() host!: HTMLUpmadeChatBoxElement;

  @State() isFocused = false;

  /** The "+" button while its menu is open (the portal's anchor), else `null`. */
  @State() menuAnchor: HTMLElement | null = null;

  /** The "+" menu's items as shown: copies with hidden ones left out and labels translated, at every level. Resolved when the menu opens. */
  @State() visibleMenuItems: IUpmadeMenuItem[] = [];

  /** Maps each shown copy in `visibleMenuItems` to the item as configured. */
  private configuredMenuItems = new Map<IUpmadeMenuItem, IUpmadeMenuItem>();

  private menuButtonRef?: HTMLButtonElement;

  @State() isScrollable = false;

  /** The mention the caret is typing, while the `@` menu may show. */
  @State() mentionTrigger: UpmadeMentionTrigger | null = null;

  /** Index of the highlighted item of the `@` menu. */
  @State() activeMentionIndex = 0;

  /** Mentions in the text, in text order. Kept in step with every edit. */
  private mentions: UpmadeChatBoxMention[] = [];

  /** The text the mentions were last placed in, to tell what an edit changed. */
  private mentionText = '';

  /** Start of a mention whose menu was closed with Escape; it stays closed until another mention starts. */
  private dismissedMentionStart: number | null = null;

  /** Set while the box edits mention text itself (picking or removing one), whose input must not reopen the menu. */
  private isEditingMentionText = false;

  /**
   * The box's recent texts with their mentions, oldest first; the last one is the current text. Undo walks back
   * through it and redo forward, so they bring back the mentions the restored text had at that point.
   */
  private mentionHistory: UpmadeMentionHistoryEntry[] = [{ text: '', mentions: [] }];

  /** Texts undo went back from, the nearest last, for redo. */
  private mentionFuture: UpmadeMentionHistoryEntry[] = [];

  /** Set while undo or redo restores mentions: they move through the history instead of adding to it. */
  private isRestoringMentions = false;

  /** The text and mentions an edit of the box's own produces, so its input takes the mentions as they are. */
  private pendingMentionEdit?: UpmadeMentionHistoryEntry;

  /**
   * Whether the menu showed items since the mention or its query last changed. Until it did, new items start on the
   * first row; once the user saw a highlighted row, it stays on its item when the items change.
   */
  private hasShownMentionItems = false;

  /** Set when the items change while the highlighted row is out of the list's view, so the list keeps its scroll. */
  private keepMentionScroll = false;

  /** The item and row last scrolled into the list's view, so the list scrolls only when the highlight moves. */
  private revealedMention?: { id: string; index: number };

  /** Whether the window and the visual viewport are watched, which they are while the menu is open. */
  private isWatchingMentionRoom = false;

  private mentionRoomFrame?: number;

  /** The `@` menu's items for the last items and query, so a keystroke filters them once. */
  private mentionMenuCache?: { items: UpmadeChatBoxMentionItem[]; query: string; result: UpmadeChatBoxMentionItem[] };

  /** The element that clips the `@` menu, found when the menu opens; `null` for the viewport. */
  private mentionClipElement?: Element | null;

  /** The side of its `@` line the open menu is on, kept while it fits so the menu does not jump as the list changes. */
  private mentionMenuPlacement: 'below' | 'above' | null = null;

  private mentionListRef?: HTMLDivElement;

  /** True while the box is expanded only because the text overflowed the collapsed row. */
  private isAutoExpanded = false;

  /** Ctrl+I toggles chat focus, unless another editable element owns the keystroke. */
  @Listen('keydown', { target: 'window' })
  handleWindowKeyDown(event: KeyboardEvent): void {
    if (this.disabled || isComposingKey(event) || !event.ctrlKey || event.shiftKey || event.altKey || event.metaKey || event.key.toLowerCase() !== 'i') {
      return;
    }

    const path = event.composedPath();
    if (!path.includes(this.host)) {
      const isInsideDialog = path.some(el => el instanceof HTMLElement && (el.tagName === 'DIALOG' || el.tagName === 'UPMADE-DIALOG' || el.getAttribute('role') === 'dialog'));
      const target = path[0];
      const isEditableTarget = target instanceof HTMLElement && (target.isContentEditable || target.matches('input, textarea, select'));
      if (isInsideDialog || isEditableTarget) {
        return;
      }
    }

    event.preventDefault();
    if (event.repeat) {
      return;
    }

    const textarea = this.textareaRef;
    if (textarea && this.host.shadowRoot?.activeElement === textarea) {
      textarea.blur();
      this.mode = 'collapsed';
      textarea.scrollTop = 0;
      textarea.scrollLeft = 0;
    } else {
      textarea?.focus();
    }
  }

  /**
   * The canvas prevents default on pointer events, so clicking it does not move focus.
   * Blur the textarea explicitly on any pointerdown outside the chat box.
   */
  @Listen('pointerdown', { target: 'document', capture: true })
  handleDocumentPointerDown(event: PointerEvent): void {
    const textarea = this.textareaRef;
    if (!textarea || !this.host.shadowRoot?.activeElement) {
      return;
    }

    if (!event.composedPath().includes(this.host)) {
      textarea.blur();
    }
  }

  @Watch('value')
  onValueChange(newValue: string): void {
    if (this.textareaRef && this.textareaRef.value !== newValue) {
      this.textareaRef.value = newValue ?? '';
    }
    // Text set from outside, e.g. cleared after sending: mentions it changed go.
    this.followMentionText(newValue ?? '');
    if (!this.isEditingMentionText) {
      this.updateMentionTrigger();
    }

    if (this.isAutoExpanded && !newValue) {
      this.isAutoExpanded = false;
      this.mode = 'collapsed';
    }
  }

  @Watch('mentionsEnabled')
  onMentionsEnabledChange(): void {
    this.updateMentionTrigger();
  }

  @Watch('mentionItems')
  onMentionItemsChange(_items: UpmadeChatBoxMentionItem[], previousItems?: UpmadeChatBoxMentionItem[]): void {
    const query = this.mentionTrigger?.query;
    if (query === undefined) {
      return;
    }
    // A list the user scrolled away from the highlighted row stays where it is.
    this.keepMentionScroll = !this.isActiveMentionInView();
    if (!this.hasShownMentionItems) {
      // The first items of a mention or query: the best match comes first.
      this.activeMentionIndex = 0;
      return;
    }
    // The highlight stays on the item the user saw, e.g. when an agent adds an object while the user picks one.
    const before = this.filterMentionMenuItems(previousItems ?? [], query);
    const activeId = before[Math.min(this.activeMentionIndex, before.length - 1)]?.id;
    const index = activeId === undefined ? -1 : this.getVisibleMentionItems().findIndex(item => item.id === activeId);
    this.activeMentionIndex = Math.max(0, index);
  }

  /** Whether the highlighted row is within the list's visible area. */
  private isActiveMentionInView(): boolean {
    const list = this.mentionListRef;
    const option = list?.isConnected ? list.querySelector('.chat-mention-option.active') : null;
    if (!list || !option) {
      return false;
    }
    const listRect = list.getBoundingClientRect();
    const optionRect = option.getBoundingClientRect();
    return optionRect.top >= listRect.top && optionRect.bottom <= listRect.bottom;
  }

  @Watch('mode')
  onModeChange(newMode: UpmadeChatBoxMode, oldMode: UpmadeChatBoxMode): void {
    if (newMode !== oldMode) {
      this.modeChange.emit(newMode);
    }
  }

  componentDidRender(): void {
    this.expandIfOverflowing();
    this.scheduleCaretUpdate();
    this.fitMentionMenu();
    this.revealActiveMention();
    if (this.getVisibleMentionItems().length > 0) {
      this.hasShownMentionItems = true;
    }
  }

  /**
   * Scrolls the highlighted row into the list's view when the highlight moved to another item or row, or with `force`.
   * Only the list scrolls, never the page around the editor.
   */
  private revealActiveMention(force = false): void {
    const list = this.mentionListRef;
    const items = this.getVisibleMentionItems();
    const index = Math.min(this.activeMentionIndex, items.length - 1);
    const active = items[index];
    const option = list?.isConnected ? list.querySelector('.chat-mention-option.active') : null;
    const revealed = this.revealedMention;
    const keepScroll = this.keepMentionScroll && !force;
    this.keepMentionScroll = false;
    if (list && option && active && !keepScroll && (force || revealed?.id !== active.id || revealed.index !== index)) {
      const listRect = list.getBoundingClientRect();
      const optionRect = option.getBoundingClientRect();
      if (optionRect.top < listRect.top) {
        list.scrollTop -= listRect.top - optionRect.top;
      } else if (optionRect.bottom > listRect.bottom) {
        list.scrollTop += optionRect.bottom - listRect.bottom;
      }
    }
    this.revealedMention = active ? { id: active.id, index } : undefined;
  }

  /**
   * Places the `@` menu at its `@`, over the box like the "+" menu over its button: below the line of the `@` where the
   * list fits, above it otherwise, on the side with more room when it fits on neither, where the list scrolls. The
   * menu stays on its side while the list still fits there. At least one row shows. Returns whether the list's
   * height changed.
   */
  private fitMentionMenu(): boolean {
    const list = this.mentionListRef;
    const menu = list?.parentElement;
    const box = menu?.parentElement;
    const textarea = this.textareaRef;
    const trigger = this.mentionTrigger;
    if (!list?.isConnected || !menu || !box || !textarea || !trigger) {
      this.mentionClipElement = undefined;
      this.mentionMenuPlacement = null;
      return false;
    }
    if (this.mentionClipElement === undefined) {
      this.mentionClipElement = this.findClippingAncestor();
    }
    const anchor = this.measureMentionAnchor(textarea, box, trigger.start);
    const boxRect = box.getBoundingClientRect();
    const originY = boxRect.top + box.clientTop;
    const clip = this.mentionClipElement?.getBoundingClientRect();
    const viewport = window.visualViewport;
    const viewTop = viewport?.offsetTop ?? 0;
    const viewBottom = viewTop + (viewport?.height ?? window.innerHeight);
    const clipTop = Math.max(clip?.top ?? viewTop, viewTop);
    const clipBottom = Math.min(clip?.bottom ?? viewBottom, viewBottom);

    const offset = UpmadeChatBox.MENTION_MENU_OFFSET;
    const margin = UpmadeChatBox.MENTION_MENU_MARGIN;
    const chrome = menu.offsetHeight - list.offsetHeight;
    const first = list.firstElementChild as HTMLElement | null;
    const row = first?.offsetHeight ?? 0;
    const gap = parseFloat(getComputedStyle(list).rowGap) || 0;
    // The list's height without the room limit: all its rows, up to eight.
    const natural = Math.min(list.scrollHeight, 8 * row + 7 * gap);
    const roomBelow = clipBottom - (originY + anchor.bottom + offset) - margin - chrome;
    const roomAbove = originY + anchor.top - offset - clipTop - margin - chrome;

    let placement = this.mentionMenuPlacement;
    const fits = (side: 'below' | 'above') => natural <= (side === 'below' ? roomBelow : roomAbove);
    if (!placement || !fits(placement)) {
      placement = fits('below') ? 'below' : fits('above') ? 'above' : roomBelow >= roomAbove ? 'below' : 'above';
    }
    this.mentionMenuPlacement = placement;

    const height = list.clientHeight;
    list.style.setProperty('--chat-mention-room', `${Math.max(row, Math.floor(placement === 'below' ? roomBelow : roomAbove))}px`);
    menu.style.left = `${Math.max(0, Math.min(anchor.left, box.clientWidth - menu.offsetWidth))}px`;
    if (placement === 'below') {
      menu.style.top = `${anchor.bottom + offset}px`;
      menu.style.bottom = 'auto';
    } else {
      menu.style.top = 'auto';
      menu.style.bottom = `${box.clientHeight - anchor.top + offset}px`;
    }
    return list.clientHeight !== height;
  }

  /**
   * Where the `@` of a mention is drawn, relative to the box's padding edge: its left edge and the top and bottom of its
   * line, kept within the visible part of the input when the text scrolled.
   */
  private measureMentionAnchor(textarea: HTMLTextAreaElement, box: HTMLElement, start: number): { left: number; top: number; bottom: number } {
    const mirror = this.getTextMirror(textarea);
    const marker = document.createElement('span');
    marker.textContent = textarea.value[start] ?? '@';
    mirror.textContent = textarea.value.slice(0, start);
    mirror.appendChild(marker);
    // The rest of the text, so the line wraps as in the input.
    mirror.appendChild(document.createTextNode(textarea.value.slice(start + 1)));

    const inputRect = textarea.getBoundingClientRect();
    const boxRect = box.getBoundingClientRect();
    const originX = inputRect.left + textarea.clientLeft - textarea.scrollLeft - boxRect.left - box.clientLeft;
    const inputTop = inputRect.top + textarea.clientTop - boxRect.top - box.clientTop;
    const originY = inputTop - textarea.scrollTop;
    const lineHeight = marker.offsetHeight;
    const top = Math.min(Math.max(originY + marker.offsetTop, inputTop), inputTop + textarea.clientHeight - lineHeight);
    const left = originX + marker.offsetLeft;
    mirror.textContent = '';
    return { left, top, bottom: top + lineHeight };
  }

  /** Fits the menu again once per frame, e.g. while the window resizes or a phone's keyboard opens. */
  private readonly scheduleMentionMenuFit = (): void => {
    if (this.mentionRoomFrame !== undefined) {
      return;
    }
    this.mentionRoomFrame = requestAnimationFrame(() => {
      this.mentionRoomFrame = undefined;
      // A list that got shorter may hide the highlighted row.
      if (this.fitMentionMenu()) {
        this.revealActiveMention(true);
      }
    });
  };

  /** Follows the window and the visual viewport while the menu is open, so the menu keeps fitting the room above the box. */
  private watchMentionRoom(watch: boolean): void {
    if (watch === this.isWatchingMentionRoom || typeof window === 'undefined') {
      return;
    }
    this.isWatchingMentionRoom = watch;
    const viewport = window.visualViewport;
    if (watch) {
      window.addEventListener('resize', this.scheduleMentionMenuFit);
      window.addEventListener('scroll', this.scheduleMentionMenuFit, { passive: true });
      viewport?.addEventListener('resize', this.scheduleMentionMenuFit);
      viewport?.addEventListener('scroll', this.scheduleMentionMenuFit);
      return;
    }
    window.removeEventListener('resize', this.scheduleMentionMenuFit);
    window.removeEventListener('scroll', this.scheduleMentionMenuFit);
    viewport?.removeEventListener('resize', this.scheduleMentionMenuFit);
    viewport?.removeEventListener('scroll', this.scheduleMentionMenuFit);
    if (this.mentionRoomFrame !== undefined) {
      cancelAnimationFrame(this.mentionRoomFrame);
      this.mentionRoomFrame = undefined;
    }
  }

  /** The nearest ancestor, across shadow roots, that hides what overflows it. */
  private findClippingAncestor(): Element | null {
    let node: Element | null = this.host;
    while (node) {
      const root = node.getRootNode() as ShadowRoot | Document;
      node = node.assignedSlot ?? node.parentElement ?? ('host' in root ? root.host : null);
      if (!node || node === document.documentElement || node === document.body) {
        return null;
      }
      const style = getComputedStyle(node);
      if (style.overflowX !== 'visible' || style.overflowY !== 'visible') {
        return node;
      }
    }
    return null;
  }

  componentWillLoad(): void {
    // A draft given as `value` has no mentions; undo can go back to it.
    this.mentionText = this.value ?? '';
    this.mentionHistory = [{ text: this.mentionText, mentions: [] }];
  }

  connectedCallback(): void {
    document.addEventListener('selectionchange', this.scheduleCaretUpdate);
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        this.expandIfOverflowing();
        this.scheduleCaretUpdate();
        // A box that grows, e.g. while it expands for a long query, pushes the menu up into less room.
        if (this.isWatchingMentionRoom) {
          this.scheduleMentionMenuFit();
        }
      });
      this.resizeObserver.observe(this.host);
    }
  }

  disconnectedCallback(): void {
    document.removeEventListener('selectionchange', this.scheduleCaretUpdate);
    this.resizeObserver?.disconnect();
    if (this.caretFrame !== undefined) {
      cancelAnimationFrame(this.caretFrame);
      this.caretFrame = undefined;
    }
    clearTimeout(this.caretIdleTimer);
    this.caretMirror?.remove();
    this.watchMentionRoom(false);
  }

  private scheduleCaretUpdate = (): void => {
    if (this.caretFrame !== undefined) {
      return;
    }
    this.caretFrame = requestAnimationFrame(() => {
      this.caretFrame = undefined;
      this.updateInputHeight();
      this.updateCaret();
      this.updateMentionTrigger();
    });
  };

  /**
   * Native carets cannot be widened via CSS, so the native caret is hidden and a custom
   * caret is positioned by measuring the text before the selection in a hidden mirror element.
   */
  private updateCaret(): void {
    const textarea = this.textareaRef;
    const caret = this.caretRef;
    if (!textarea || !caret) {
      return;
    }

    const isFocused = this.host.shadowRoot?.activeElement === textarea;
    if (!isFocused || this.disabled || textarea.selectionStart !== textarea.selectionEnd) {
      this.shouldRevealCaret = false;
      this.isTyping = false;
      clearTimeout(this.caretIdleTimer);
      caret.classList.remove('visible', 'typing');
      return;
    }

    const mirror = this.getTextMirror(textarea);
    const marker = document.createElement('span');
    marker.textContent = '\u200b';
    mirror.textContent = textarea.value.slice(0, textarea.selectionStart);
    mirror.appendChild(marker);

    if (this.mode === 'expanded' && !this.isScrollable) {
      // Growing content fits the final height; scrolling against the animated height makes it jump.
      textarea.scrollTop = 0;
      this.shouldRevealCaret = false;
    } else if (this.shouldRevealCaret) {
      this.shouldRevealCaret = false;
      const style = getComputedStyle(textarea);
      const caretTop = marker.offsetTop - textarea.scrollTop;
      const visibleTop = parseFloat(style.paddingTop);
      const visibleBottom = textarea.clientHeight - parseFloat(style.paddingBottom);
      if (caretTop + marker.offsetHeight > visibleBottom) {
        textarea.scrollTop += caretTop + marker.offsetHeight - visibleBottom;
      } else if (caretTop < visibleTop) {
        textarea.scrollTop -= visibleTop - caretTop;
      }
    }

    const top = textarea.offsetTop + marker.offsetTop - textarea.scrollTop;
    const left = textarea.offsetLeft + marker.offsetLeft - textarea.scrollLeft;

    caret.style.height = `${marker.offsetHeight}px`;
    caret.style.transform = `translate(${left}px, ${top}px)`;
    caret.classList.add('visible');

    if (this.isTyping) {
      // Keep the caret solid while the user types; blinking resumes once they pause.
      this.isTyping = false;
      caret.classList.add('typing');
      clearTimeout(this.caretIdleTimer);
      this.caretIdleTimer = setTimeout(() => caret.classList.remove('typing'), UpmadeChatBox.CARET_IDLE_DELAY);
    } else if (!caret.classList.contains('typing')) {
      // Clicking or otherwise moving the caret restarts the blink so it appears right away.
      caret.style.animation = 'none';
      void caret.offsetWidth;
      caret.style.animation = '';
    }
  }

  private getTextMirror(textarea: HTMLTextAreaElement): HTMLDivElement {
    const style = getComputedStyle(textarea);
    const mirror = this.caretMirror ?? (this.caretMirror = document.createElement('div'));
    if (!mirror.isConnected) {
      textarea.parentElement?.appendChild(mirror);
    }

    const paddingLeft = parseFloat(style.paddingLeft);
    const paddingRight = parseFloat(style.paddingRight);
    Object.assign(mirror.style, {
      position: 'absolute',
      visibility: 'hidden',
      top: '0',
      left: '0',
      boxSizing: 'content-box',
      width: `${textarea.clientWidth - paddingLeft - paddingRight}px`,
      padding: style.padding,
      border: '0',
      font: style.font,
      letterSpacing: style.letterSpacing,
      lineHeight: style.lineHeight,
      whiteSpace: 'pre-wrap',
      overflowWrap: 'break-word',
      wordBreak: style.wordBreak,
      height: '0',
      overflow: 'hidden',
      pointerEvents: 'none',
    });

    return mirror;
  }

  private updateInputHeight(): void {
    const textarea = this.textareaRef;
    if (!textarea || this.mode === 'collapsed') {
      this.isScrollable = false;
      return;
    }

    const style = getComputedStyle(textarea);
    const maxHeight = Math.ceil(5 * parseFloat(style.lineHeight) + parseFloat(style.paddingTop) + parseFloat(style.paddingBottom));
    const mirror = this.getTextMirror(textarea);
    // Include the empty row after a trailing newline, just like the native textarea.
    mirror.textContent = `${textarea.value}\u200b`;
    const contentHeight = mirror.scrollHeight;
    textarea.style.setProperty('--chat-input-height', `${Math.min(contentHeight, maxHeight)}px`);
    this.isScrollable = contentHeight > maxHeight;
  }

  private expandIfOverflowing(): void {
    const textarea = this.textareaRef;
    if (this.mode !== 'collapsed' || !textarea || this.host.shadowRoot?.activeElement !== textarea) {
      return;
    }

    if (textarea.scrollHeight > textarea.clientHeight + 1) {
      this.isAutoExpanded = true;
      this.mode = 'expanded';
    }
  }

  private get canSubmit(): boolean {
    return !this.disabled && (this.value ?? '').trim().length > 0;
  }

  private get resolvedPlaceholder(): string {
    return this.placeholder ?? this.terms['chatBox.placeholder'] ?? 'Ask the AI...';
  }

  /** The caret, and an open `@` menu with its `@`, follow the text when it scrolls. */
  private handleInputScroll = (): void => {
    this.scheduleCaretUpdate();
    if (this.isWatchingMentionRoom) {
      this.scheduleMentionMenuFit();
    }
  };

  private handleInput = (event: Event): void => {
    this.shouldRevealCaret = true;
    this.isTyping = true;
    const textarea = event.target as HTMLTextAreaElement;
    const inputType = (event as InputEvent).inputType;
    // Undo and redo can bring back a mention's text; its mention comes back with it.
    const isHistory = inputType === 'historyUndo' || inputType === 'historyRedo';
    const pending = this.pendingMentionEdit;
    this.pendingMentionEdit = undefined;
    if (pending && pending.text === textarea.value) {
      this.mentionText = pending.text;
      this.setMentions(pending.mentions);
    } else if (!isHistory) {
      this.followMentionText(textarea.value, textarea.selectionEnd);
    } else if (!this.restoreMentions(textarea.value, inputType === 'historyRedo')) {
      this.followUnknownHistoryText(textarea.value, inputType === 'historyRedo');
    }
    this.value = textarea.value;
    if (!this.isEditingMentionText) {
      this.updateMentionTrigger();
    }
    this.expandIfOverflowing();
    this.scheduleCaretUpdate();
  };

  private handleFocus = (): void => {
    this.shouldRevealCaret = true;
    const wasCollapsed = this.mode === 'collapsed';
    this.isFocused = true;
    this.expandIfOverflowing();
    if (wasCollapsed) {
      this.moveCaretToEnd();
    }
    this.scheduleCaretUpdate();
  };

  /** Focusing a collapsed box resumes typing at the end instead of where the user clicked. */
  private handlePointerDown = (event: PointerEvent): void => {
    if (this.isFocused || this.mode !== 'collapsed' || event.button !== 0 || !this.textareaRef) {
      return;
    }
    event.preventDefault();
    this.textareaRef.focus();
  };

  private moveCaretToEnd(): void {
    const textarea = this.textareaRef;
    if (!textarea) {
      return;
    }
    const end = textarea.value.length;
    textarea.setSelectionRange(end, end);
    // Re-apply after layout settles: the box may have just expanded, and touch taps place the caret after focus.
    requestAnimationFrame(() => {
      if (this.host.shadowRoot?.activeElement === textarea) {
        const latestEnd = textarea.value.length;
        textarea.setSelectionRange(latestEnd, latestEnd);
        this.shouldRevealCaret = true;
        this.scheduleCaretUpdate();
      }
    });
  }

  private handleBlur = (): void => {
    this.isFocused = false;
    this.updateMentionTrigger();
    if (this.isAutoExpanded) {
      this.isAutoExpanded = false;
      this.mode = 'collapsed';
      if (this.textareaRef) {
        this.textareaRef.scrollTop = 0;
        this.textareaRef.scrollLeft = 0;
      }
    }
    this.scheduleCaretUpdate();
  };

  private handleKeyDown = (event: KeyboardEvent): void => {
    this.shouldRevealCaret = true;
    this.isTyping = true;
    this.scheduleCaretUpdate();

    if (this.handleMentionKeyDown(event)) {
      return;
    }

    if (event.key === 'Escape' && !isComposingKey(event)) {
      event.preventDefault();
      event.stopPropagation();
      this.textareaRef?.blur();
      return;
    }

    if (event.key === 'Enter' && !event.shiftKey && !isComposingKey(event)) {
      event.preventDefault();
      this.submit();
    }
  };

  private handleSelect = (): void => {
    this.shouldRevealCaret = true;
    this.scheduleCaretUpdate();
  };

  private submit = (): void => {
    // While a response runs, Enter keeps the draft for the next prompt.
    if (!this.canSubmit || this.loading) {
      return;
    }

    this.chatSubmit.emit(this.value);
    this.value = '';
  };

  /** Pressing a chip must not move focus out of the input, which would collapse an auto-expanded box. */
  private preventFocusChange = (event: MouseEvent): void => {
    event.preventDefault();
  };

  private removeChip(chip: UpmadeChatBoxChip, event: MouseEvent): void {
    // Only keyboard activation leaves focus on the button (mousedown is prevented), and the button may disappear with its chip.
    if (this.host?.shadowRoot?.activeElement === event.currentTarget) {
      this.textareaRef?.focus();
    }
    this.chatChipRemove.emit(chip);
  }

  private renderChips() {
    const removeLabel = this.terms['chatBox.removeChip'] ?? 'Remove';
    const chips = this.chips ?? [];
    const visibleChips = chips.slice(0, UpmadeChatBox.MAX_VISIBLE_CHIPS);
    const hiddenCount = chips.length - visibleChips.length;
    // Always rendered, so screen readers announce chips as they appear and change.
    return (
      <div class="chat-chips" aria-live="polite">
        {visibleChips.map(chip => (
          <div
            key={chip.id}
            class="chat-chip"
            role="group"
            aria-label={chip.detail ? `${chip.label}, ${chip.detail}` : chip.label}
            onMouseDown={this.preventFocusChange}
          >
            {chip.icon && (
              <upmade-icon
                class="chat-chip-icon"
                name={chip.icon}
                size={14}
                style={chip.color ? { color: chip.color, '--upmade-icon-color': chip.color } : undefined}
                aria-hidden="true"
              ></upmade-icon>
            )}
            <span class="chat-chip-label">{chip.label}</span>
            {chip.detail && (
              <span class="chat-chip-separator" aria-hidden="true">
                ›
              </span>
            )}
            {chip.detail && <span class="chat-chip-detail">{chip.detail}</span>}
            {chip.hint && <span class="chat-chip-hint">{chip.hint}</span>}
            <button
              class="chat-chip-remove"
              type="button"
              aria-label={removeLabel}
              title={removeLabel}
              disabled={this.disabled}
              onClick={event => this.removeChip(chip, event)}
            >
              <upmade-icon name="x" size={14} aria-hidden="true"></upmade-icon>
            </button>
          </div>
        ))}
        {hiddenCount > 0 && (
          <span class="chat-chips-more">
            +{hiddenCount} {this.terms['chatBox.moreChips'] ?? 'more'}
          </span>
        )}
      </div>
    );
  }

  private handleButtonClick = (): void => {
    if (this.loading) {
      this.chatStop.emit();
      return;
    }

    this.submit();
  };

  // ─── "@" mentions ───────────────────────────────────────────────────────────

  /**
   * Removes mentions by the id of their item, e.g. because the chip of a mentioned object was closed: their `@label`
   * leaves the text, with a space next to it so no double space stays. While the box has focus, this is one edit,
   * which a single undo takes back. With `keepText`, e.g. for a deleted object, the text stays as plain words, and
   * undo and redo no longer bring these mentions back.
   */
  @Method()
  async removeMentions(ids: string[], options: { keepText?: boolean } = {}): Promise<void> {
    const removing = new Set(ids);
    if (options.keepText) {
      this.forgetMentionSnapshots(removing);
    }
    const removed = this.mentions.filter(mention => removing.has(mention.id));
    if (removed.length === 0) {
      return;
    }
    if (options.keepText) {
      this.setMentions(this.mentions.filter(mention => !removing.has(mention.id)));
      return;
    }

    const textarea = this.textareaRef;
    const original = this.mentionText;
    let text = original;
    let mentions = this.mentions.filter(mention => !removing.has(mention.id));
    let caret = textarea ? textarea.selectionStart : text.length;
    // Where the first removal starts and the last one ends in the original text: an `@` and a space or the end, never
    // inside a character.
    let firstStart = text.length;
    let lastEnd = 0;
    // From the last to the first, so earlier positions stay valid.
    for (const mention of [...removed].sort((a, b) => b.start - a.start)) {
      let start = mention.start;
      let end = mention.end;
      if (text[end] === ' ') {
        end++;
      } else if (start > 0 && text[start - 1] === ' ') {
        start--;
      }
      caret = caret >= end ? caret - (end - start) : Math.min(caret, start);
      const next = text.slice(0, start) + text.slice(end);
      mentions = updateMentionsForEdit(text, next, mentions, start);
      text = next;
      firstStart = start;
      lastEnd = Math.max(lastEnd, end);
    }

    if (textarea && this.host.shadowRoot?.activeElement === textarea) {
      // One edit, as typing would make it, so a single undo brings back all of them; its input takes these mentions.
      this.pendingMentionEdit = { text, mentions };
      this.isEditingMentionText = true;
      try {
        // The part that differs, between the common start and the common end of the two texts, but at least the
        // removals themselves: a common start inside the next mention's title could split an emoji the browser then
        // deletes whole.
        let prefix = 0;
        while (prefix < firstStart && original[prefix] === text[prefix]) {
          prefix++;
        }
        let suffix = 0;
        while (suffix < text.length - prefix && original.length - suffix > lastEnd && original[original.length - 1 - suffix] === text[text.length - 1 - suffix]) {
          suffix++;
        }
        textarea.setSelectionRange(prefix, original.length - suffix);
        this.replaceSelection(text.slice(prefix, text.length - suffix));
      } finally {
        this.isEditingMentionText = false;
        this.pendingMentionEdit = undefined;
      }
      textarea.setSelectionRange(caret, caret);
    }
    if (this.mentionText !== text) {
      // Not focused, or the edit did not go through.
      this.mentionText = text;
      this.setMentions(mentions);
      this.value = text;
      if (textarea) {
        textarea.value = text;
      }
    }
    this.updateMentionTrigger();
    this.scheduleCaretUpdate();
  }

  /** Moves the mentions along with a new text; `caret` places the edit exactly. */
  private followMentionText(text: string, caret?: number): void {
    if (text === this.mentionText) {
      return;
    }
    const mentions = updateMentionsForEdit(this.mentionText, text, this.mentions, caret);
    this.mentionText = text;
    this.setMentions(mentions);
  }

  /** Stores the mentions and emits `mentionsChange` when one was added or removed (not when they only moved). */
  private setMentions(mentions: UpmadeChatBoxMention[]): void {
    const previous = this.mentions;
    this.mentions = mentions;
    this.rememberMentions();
    const key = (list: UpmadeChatBoxMention[]) => list.map(mention => `${mention.id}\u0000${mention.label}`).join('\u0001');
    if (key(previous) !== key(mentions)) {
      this.mentionsChange.emit(mentions.map(mention => ({ ...mention })));
    }
  }

  /**
   * Records the current text with its mentions as the newest history entry, for undo. A new text adds an entry; the
   * same text updates the newest one, e.g. when a pick records its mention. Either way redo has nothing left to redo.
   */
  private rememberMentions(): void {
    if (this.isRestoringMentions) {
      return;
    }
    const entry: UpmadeMentionHistoryEntry = { text: this.mentionText, mentions: this.mentions.map(mention => ({ ...mention })) };
    const history = this.mentionHistory;
    if (history[history.length - 1]?.text === entry.text) {
      // The same text, e.g. a pick recording its mention or a deleted object's mention turning into words.
      history[history.length - 1] = entry;
      return;
    }
    history.push(entry);
    if (history.length > UpmadeChatBox.MAX_MENTION_HISTORY) {
      history.shift();
    }
    this.mentionFuture = [];
  }

  /**
   * Follows a text undo or redo restored that the history does not know, e.g. from before its oldest entry, without
   * losing what redo can still bring back: undo keeps the text it left for redo.
   */
  private followUnknownHistoryText(text: string, redo: boolean): void {
    const history = this.mentionHistory;
    if (!redo && history.length > 0) {
      this.mentionFuture.push(history.pop()!);
    }
    this.isRestoringMentions = true;
    try {
      this.followMentionText(text);
    } finally {
      this.isRestoringMentions = false;
    }
    history.push({ text, mentions: this.mentions.map(mention => ({ ...mention })) });
  }

  /**
   * Brings back the mentions a text had when undo or redo restored it: undo goes back to the latest earlier entry
   * with that text, redo forward to the nearest undone one. Returns whether there was such an entry.
   */
  private restoreMentions(text: string, redo: boolean): boolean {
    const history = this.mentionHistory;
    const future = this.mentionFuture;
    if (redo) {
      const index = findHistoryEntry(future, text);
      if (index < 0) {
        return false;
      }
      // The redone entry and those between it and the current one become history again, the redone one last.
      history.push(...future.splice(index).reverse());
    } else {
      const index = findHistoryEntry(history, text, history.length - 1);
      if (index < 0) {
        return false;
      }
      future.push(...history.splice(index + 1).reverse());
    }
    const current = history[history.length - 1];
    this.mentionText = text;
    this.isRestoringMentions = true;
    try {
      this.setMentions(current.mentions.filter(mention => isMentionIntact(text, mention)).map(mention => ({ ...mention })));
    } finally {
      this.isRestoringMentions = false;
    }
    return true;
  }

  /** Forgets the remembered mentions of items that went away, so undo and redo cannot bring them back. */
  private forgetMentionSnapshots(ids: ReadonlySet<string>): void {
    const forget = (entries: UpmadeMentionHistoryEntry[]) =>
      entries.map(entry => (entry.mentions.some(mention => ids.has(mention.id)) ? { ...entry, mentions: entry.mentions.filter(mention => !ids.has(mention.id)) } : entry));
    this.mentionHistory = forget(this.mentionHistory);
    this.mentionFuture = forget(this.mentionFuture);
  }

  /** Finds the mention the caret is typing, unless the box is unfocused, has a selection or offers no mentions. */
  private updateMentionTrigger(): void {
    const textarea = this.textareaRef;
    let trigger: UpmadeMentionTrigger | null = null;
    if (this.mentionsEnabled && !this.disabled && textarea && this.isFocused && textarea.selectionStart === textarea.selectionEnd) {
      trigger = findMentionTrigger(textarea.value, textarea.selectionStart, this.mentions);
    }
    if (trigger?.start !== this.dismissedMentionStart) {
      this.dismissedMentionStart = null;
    } else {
      trigger = null;
    }

    const previous = this.mentionTrigger;
    if (previous?.start === trigger?.start && previous?.query === trigger?.query) {
      return;
    }
    this.mentionTrigger = trigger;
    this.activeMentionIndex = 0;
    this.hasShownMentionItems = false;
    this.watchMentionRoom(!!trigger);
    if (!trigger) {
      this.mentionClipElement = undefined;
    }
    if ((previous?.query ?? null) !== (trigger?.query ?? null)) {
      this.mentionQueryChange.emit(trigger ? trigger.query : null);
    }
  }

  /** The items the `@` menu shows for what is typed; empty while it is closed. */
  private getVisibleMentionItems(): UpmadeChatBoxMentionItem[] {
    const query = this.mentionTrigger?.query;
    return query === undefined ? [] : this.filterMentionMenuItems(this.mentionItems ?? [], query);
  }

  /** The best matches of a query, as many as the menu lists. */
  private filterMentionMenuItems(items: UpmadeChatBoxMentionItem[], query: string): UpmadeChatBoxMentionItem[] {
    const cache = this.mentionMenuCache;
    if (cache?.items === items && cache.query === query) {
      return cache.result;
    }
    const result = filterMentionItems(items, query).slice(0, UpmadeChatBox.MAX_MENTION_MENU_ITEMS);
    this.mentionMenuCache = { items, query, result };
    return result;
  }

  /** Handles the keys of the `@` menu and of mentions in the text. Returns whether the key was used. */
  private handleMentionKeyDown(event: KeyboardEvent): boolean {
    if (isComposingKey(event) || event.altKey || event.ctrlKey || event.metaKey) {
      return false;
    }
    const items = this.getVisibleMentionItems();
    if (items.length > 0) {
      const active = Math.min(this.activeMentionIndex, items.length - 1);
      switch (event.key) {
        case 'ArrowDown':
          event.preventDefault();
          this.activeMentionIndex = (active + 1) % items.length;
          return true;
        case 'ArrowUp':
          event.preventDefault();
          this.activeMentionIndex = (active - 1 + items.length) % items.length;
          return true;
        case 'Enter':
        case 'Tab':
          if (event.shiftKey) {
            return false;
          }
          event.preventDefault();
          this.pickMention(items[active]);
          return true;
        case 'Escape':
          event.preventDefault();
          event.stopPropagation();
          this.dismissedMentionStart = this.mentionTrigger?.start ?? null;
          this.updateMentionTrigger();
          return true;
      }
    }
    return this.deleteWholeMention(event);
  }

  /** Backspace right after a mention, or Delete right before it, removes all of it at once, like a token. */
  private deleteWholeMention(event: KeyboardEvent): boolean {
    const textarea = this.textareaRef;
    if (!textarea || (event.key !== 'Backspace' && event.key !== 'Delete') || event.shiftKey || textarea.selectionStart !== textarea.selectionEnd) {
      return false;
    }
    const caret = textarea.selectionStart;
    const mention = this.mentions.find(candidate => (event.key === 'Backspace' ? candidate.end === caret : candidate.start === caret));
    if (!mention) {
      return false;
    }
    event.preventDefault();
    textarea.setSelectionRange(mention.start, mention.end);
    this.replaceSelection('');
    return true;
  }

  /** Replaces what is typed after `@` with the item's `@label` and a space, and records the mention. */
  private pickMention(item: UpmadeChatBoxMentionItem): void {
    const textarea = this.textareaRef;
    const trigger = this.mentionTrigger;
    if (!textarea || !trigger || !item) {
      return;
    }
    const caret = textarea.selectionStart;
    const text = getMentionText(item.label);
    const following = textarea.value[caret];
    const insert = following === undefined || !/\s/.test(following) ? `${text} ` : text;
    textarea.setSelectionRange(trigger.start, caret);
    this.isEditingMentionText = true;
    try {
      this.replaceSelection(insert);
    } finally {
      this.isEditingMentionText = false;
    }
    const mention: UpmadeChatBoxMention = { id: item.id, label: item.label, start: trigger.start, end: trigger.start + text.length };
    const mentions = [...this.mentions.filter(other => other.end <= mention.start || other.start >= mention.end), mention].sort((a, b) => a.start - b.start);
    this.setMentions(mentions);
    this.updateMentionTrigger();
  }

  /**
   * Replaces the selected text as typing would, so the browser's undo history keeps it, and falls back to setting the
   * text where `insertText` is unavailable. Either way the box follows the edit like any input.
   */
  private replaceSelection(text: string): void {
    const textarea = this.textareaRef;
    if (!textarea) {
      return;
    }
    if (this.host.shadowRoot?.activeElement !== textarea) {
      textarea.focus();
    }
    const command = text ? 'insertText' : 'delete';
    let done = false;
    try {
      done = typeof document.execCommand === 'function' && document.execCommand(command, false, text);
    } catch {
      done = false;
    }
    if (!done) {
      textarea.setRangeText(text, textarea.selectionStart, textarea.selectionEnd, 'end');
      // `Event` is Stencil's decorator here.
      textarea.dispatchEvent(new window.Event('input', { bubbles: true }));
    }
  }

  /**
   * Starts a mention from the "+" menu: `@` where the caret was, after a space where needed. A collapsed box resumes
   * at the end of the text, as any focus does.
   */
  private startMention(): void {
    const textarea = this.textareaRef;
    if (!textarea || this.disabled) {
      return;
    }
    const caret = this.mode === 'collapsed' ? textarea.value.length : textarea.selectionEnd;
    textarea.focus();
    textarea.setSelectionRange(caret, caret);
    const before = textarea.value[caret - 1];
    this.replaceSelection(before === undefined || /\s/.test(before) ? '@' : ' @');
    this.updateMentionTrigger();
  }

  private renderMentionMenu() {
    const items = this.getVisibleMentionItems();
    if (items.length === 0) {
      return null;
    }
    const active = Math.min(this.activeMentionIndex, items.length - 1);
    return (
      <div class="chat-mention-menu" onMouseDown={this.preventFocusChange}>
        <div
          ref={el => (this.mentionListRef = el)}
          id="chat-mention-list"
          class="chat-mention-list"
          role="listbox"
          aria-label={this.terms['chatBox.mentions'] ?? 'Objects to mention'}
        >
          {items.map((item, index) => (
            <div
              key={item.id}
              id={`chat-mention-option-${index}`}
              class={{ 'chat-mention-option': true, active: index === active }}
              role="option"
              aria-selected={index === active ? 'true' : 'false'}
              onMouseMove={() => {
                if (this.activeMentionIndex !== index) {
                  this.activeMentionIndex = index;
                }
              }}
              onClick={() => this.pickMention(item)}
            >
              {item.icon && (
                <upmade-icon
                  class="chat-mention-icon"
                  name={item.icon}
                  size={16}
                  style={item.color ? { color: item.color, '--upmade-icon-color': item.color } : undefined}
                  aria-hidden="true"
                ></upmade-icon>
              )}
              <span class="chat-mention-label">{item.label}</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // ─── "+" menu ───────────────────────────────────────────────────────────────

  private toggleMenu = async (event: MouseEvent) => {
    event.stopPropagation();
    if (this.menuAnchor) {
      this.closeMenu();
      return;
    }
    // Other open menus of the editor close, as with the "⋮" menu.
    window.dispatchEvent(new CustomEvent('upmade-dismiss-menus'));
    const button = this.menuButtonRef;
    this.visibleMenuItems = await this.resolveMenuItems();
    if (this.visibleMenuItems.length > 0) {
      this.menuAnchor = button ?? null;
    }
  };

  private closeMenu = () => {
    this.menuAnchor = null;
  };

  private async resolveMenuItems(): Promise<IUpmadeMenuItem[]> {
    const configured = new Map<IUpmadeMenuItem, IUpmadeMenuItem>();
    const items = await this.resolveMenuLevel(this.menuItems ?? [], configured);
    this.configuredMenuItems = configured;
    return items;
  }

  /** Resolves one level and, recursively, the levels below it. Records each copy's configured item in `configured`. */
  private async resolveMenuLevel(levelItems: IUpmadeMenuItem[], configured: Map<IUpmadeMenuItem, IUpmadeMenuItem>): Promise<IUpmadeMenuItem[]> {
    const items = await Promise.all(
      levelItems.map(async (item): Promise<IUpmadeMenuItem | null> => {
        if (item === UPMADE_CHAT_BOX_MENU_MENTION_ITEM && !this.mentionsEnabled) {
          return null;
        }
        let isVisible: boolean;
        try {
          isVisible = (typeof item.isVisible === 'function' ? await item.isVisible() : item.isVisible) !== false;
        } catch {
          isVisible = false;
        }
        if (!isVisible) {
          return null;
        }

        const hasChildren = Array.isArray(item.children) && item.children.length > 0;
        const children = hasChildren ? await this.resolveMenuLevel(item.children, configured) : undefined;
        // A parent whose children are all hidden would open an empty level: hide it as well.
        if (hasChildren && children.length === 0) {
          return null;
        }

        // Copies: the menu never changes the configured items.
        const copy: IUpmadeMenuItem = { ...item, label: this.terms[item.label as UpmadeTermKey] ?? item.label, children };
        configured.set(copy, item);
        return copy;
      }),
    );
    return items.filter((item): item is IUpmadeMenuItem => !!item);
  }

  private handleMenuItemSelect = (event: CustomEvent<IUpmadeMenuItemSelectEvent>) => {
    event.stopPropagation();
    // The menu shows translated copies: hand out the item and its parent as configured.
    const { item: shownItem, parent: shownParent } = event.detail;
    const item = this.configuredMenuItems.get(shownItem) ?? shownItem;
    const parent = shownParent ? this.configuredMenuItems.get(shownParent) ?? shownParent : null;
    this.closeMenu();
    if (!item.isDisabled) {
      try {
        item.action?.(item, parent);
      } catch (error) {
        console.error('[Upmade] A chat box menu action failed:', error);
      }
      if (item === UPMADE_CHAT_BOX_MENU_MENTION_ITEM) {
        this.startMention();
      }
      this.menuItemSelect.emit({ item, parent });
    }
  };

  private renderMenu() {
    if (!this.menuItems?.length) {
      return null;
    }
    const label = this.terms['chatBox.menu'] ?? 'Add';
    const isOpen = !!this.menuAnchor;
    return [
      <button
        ref={el => (this.menuButtonRef = el)}
        class={{ 'chat-menu-button': true, 'is-open': isOpen }}
        type="button"
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={String(isOpen)}
        disabled={this.disabled}
        onClick={this.toggleMenu}
      >
        <upmade-icon name="plus" size={16} aria-hidden="true"></upmade-icon>
      </button>,
      // Opens above the button when there is no room below; closes on Escape and outside clicks.
      <upmade-portal anchor={this.menuAnchor} offsetY={4} onClose={this.closeMenu}>
        <upmade-drilldown-menu
          items={this.visibleMenuItems}
          backLabel={this.terms['chatBox.menu.back'] ?? 'Back'}
          onItemSelect={this.handleMenuItemSelect}
        ></upmade-drilldown-menu>
      </upmade-portal>,
    ];
  }

  render() {
    const submitLabel = this.terms['chatBox.submit'] ?? 'Send';
    const buttonLabel = this.loading ? this.terms['chatBox.stop'] ?? 'Stop' : submitLabel;
    // A collapsed, unfocused box previews only the first line, since textareas cannot truncate explicit line breaks.
    const lines = (this.value ?? '').split('\n');
    const showPreview = this.mode === 'collapsed' && !this.isFocused && lines.length > 1;
    const mentionItemCount = this.getVisibleMentionItems().length;
    const isMentionMenuOpen = mentionItemCount > 0;

    return (
      <Host>
        {this.renderChips()}
        <div class="chat-box" aria-busy={this.loading ? 'true' : 'false'}>
          {this.renderMentionMenu()}
          {this.loading && (
            <svg class="chat-progress" aria-hidden="true">
              <rect class="chat-progress-ring" x="1" y="1" pathLength="100" />
            </svg>
          )}
          <div class={{ 'chat-input-container': true, collapsed: this.mode === 'collapsed', 'has-preview': showPreview, 'has-menu': this.menuItems?.length > 0 }}>
            {this.renderMenu()}
            <textarea
              ref={el => (this.textareaRef = el)}
              class={{ 'chat-input': true, scrollable: this.isScrollable }}
              value={this.value}
              placeholder={this.resolvedPlaceholder}
              aria-label={this.resolvedPlaceholder}
              aria-autocomplete={this.mentionsEnabled ? 'list' : undefined}
              aria-controls={isMentionMenuOpen ? 'chat-mention-list' : undefined}
              aria-expanded={this.mentionsEnabled ? String(isMentionMenuOpen) : undefined}
              aria-activedescendant={isMentionMenuOpen ? `chat-mention-option-${Math.min(this.activeMentionIndex, mentionItemCount - 1)}` : undefined}
              disabled={this.disabled}
              rows={this.mode === 'collapsed' ? 1 : 2}
              onInput={this.handleInput}
              onKeyDown={this.handleKeyDown}
              onFocus={this.handleFocus}
              onBlur={this.handleBlur}
              onScroll={this.handleInputScroll}
              onSelect={this.handleSelect}
              onPointerDown={this.handlePointerDown}
              onPointerUp={this.scheduleCaretUpdate}
              onTransitionEnd={this.scheduleCaretUpdate}
            ></textarea>
            {showPreview && (
              <div class="chat-preview" aria-hidden="true">
                {lines[0]}…
              </div>
            )}
            <div class="chat-caret" ref={el => (this.caretRef = el)} aria-hidden="true"></div>
            <button
              class="chat-submit"
              type="button"
              aria-label={buttonLabel}
              disabled={this.disabled || (!this.loading && !this.canSubmit)}
              onClick={this.handleButtonClick}
            >
              <upmade-icon name={this.loading ? 'square' : 'arrowUp'} size={16} aria-hidden="true"></upmade-icon>
            </button>
          </div>
        </div>
      </Host>
    );
  }
}
