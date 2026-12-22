import { Component, Element, Event, EventEmitter, h, Host, Listen, Method, Prop, State, Watch } from '@stencil/core';
import {
  IUpmadeMenuItem,
  IUpmadeMenuItemSelectEvent,
  UpmadeChatBoxChip,
  UpmadeTermKey,
} from '@upmade/core';
import { agentFaceMarkup, renderAgentFace } from '../../helpers/agent-face';
import { UpmadeChatBoxAgent, UpmadeChatBoxAgentMentionItem, UpmadeChatBoxAgentMentionSelectEvent, UpmadeAgentShape } from '../../utils/chat/chat-box.interface';
import { UpmadeAgentMentionTrigger, filterAgentMentionMenu, findAgentMentionTrigger } from '../../utils/chat/chat-agent-mention.helper';

export type UpmadeChatBoxMode = 'collapsed' | 'expanded';

/**
 * Whether a key belongs to an input method's composition. Safari fires the Enter that confirms one after
 * `compositionend`, with `isComposing` unset but key code 229.
 */
function isComposingKey(event: KeyboardEvent): boolean {
  return event.isComposing || event.keyCode === 229;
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

  /** Distance in px between the `@` menu and the chips above the box (or the box, below it), as for the "+" menu. */
  private static readonly AGENT_MENTION_MENU_GAP = 8;

  /** Space in px the `@` menu keeps from the edges that clip it. */
  private static readonly AGENT_MENTION_MENU_MARGIN = 8;

  /** Matches the `@` menu lists at most; typing narrows the rest down. */
  private static readonly MAX_AGENT_MENTION_MENU_ITEMS = 50;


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

  /** Whether the agent is working: an empty box shows a shimmering "Thinking..." label and the send button stops it. */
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
   * The agents shown above the box (top left), each a circle with a dot in its colour (as on its cursor label); the selected
   * one (`agent`) opens up into a pill with its name and a remove button. Clicking one emits `agentSelect`, its remove
   * button `agentRemove`. Alt+Q emits `agentSelect` with the agent after the selected one (after the last, the first).
   */
  @Prop() agents: UpmadeChatBoxAgent[] = [];

  /** IDs of the `agents` that are working on a prompt: their dots pulse. */
  @Prop() busyAgentIds: string[] = [];

  /**
   * The agent the next prompt is addressed to, selected among `agents`: the placeholder reads "Message Pink...", and
   * Backspace in the empty input emits `agentSelect` with `null`.
   */
  @Prop() agent: UpmadeChatBoxChip | null = null;

  /**
   * Items of the "+" menu left of the input. The "+" is hidden without items. An item with `children` drills down:
   * the menu stays open and slides in its children (any depth), with a back button. A picked item's `action` runs
   * with its parent, then `menuItemSelect` is emitted. `isVisible` (also a function) hides items at every level,
   * and an item whose children are all hidden is hidden too; a label that is a term key is translated.
   */
  @Prop() menuItems: IUpmadeMenuItem[] = [];

  /**
   * Whether typing `@` at the start of the text or after a space opens the menu of `mentionItems` at the `@`, and whether
   * the agents row offers "Add agent" with the agents of `agentMentionItems`. Picking an entry of the `@` menu writes
   * `@` and its name into the text in place of what was typed, drawn highlighted (in the entry's `color` when it has
   * one), and emits `mentionItemSelect`, so the app can act on it too (e.g. add a chip for a mentioned object).
   */
  @Prop() agentMentionsEnabled: boolean = false;

  /**
   * Whether the agents row offers "Add agent" (the "+" after the agents once there are some) and its right Alt+"+"
   * shortcut, to add the agents of `agentMentionItems`. Off by default. Agents already in the row show either way.
   */
  @Prop() isAddAgentVisible: boolean = false;

  /**
   * The agents "Add agent" (and the "+" after the agents) offers to add, with `isAddAgentVisible`; picking one emits
   * `agentMentionItemSelect`.
   */
  @Prop() agentMentionItems: UpmadeChatBoxAgentMentionItem[] = [];

  /**
   * What the `@` menu offers, e.g. what is on the board: entries to mention and, with `children`, entries that open a
   * further level in place, as a drill-down. The box filters them by what is typed after `@`, level by level: entries whose
   * names start with it first, then names with a word that does, then names and `keywords` that contain it, then the
   * entries with children that match or have children that do. With nothing to offer, or nothing matching, the menu shows
   * a short notice instead (Escape closes it). The input keeps focus all along: ↑ and ↓ move the highlight, which reaches
   * the back row of a level an entry opened, → or Enter opens an entry's children, ← or Enter on the back row goes back,
   * Enter or Tab picks. A menu that is open follows later changes.
   */
  @Prop() mentionItems: UpmadeChatBoxAgentMentionItem[] = [];

  /** Emitted when an item of the "+" menu is picked, after its `action`. */
  @Event() menuItemSelect!: EventEmitter<IUpmadeMenuItemSelectEvent>;

  /**
   * Emitted with what is typed after `@` while the caret is in a mention being typed, e.g. `''` right after typing
   * `@`, and with `null` once it is not.
   */
  @Event() agentMentionQueryChange!: EventEmitter<string | null>;

  /** Emitted when an agent of the agents row's picker ("Add agent") is picked, with `parent: null`. */
  @Event() agentMentionItemSelect!: EventEmitter<UpmadeChatBoxAgentMentionSelectEvent>;

  /**
   * Emitted when an entry of the `@` menu is picked, after its mention was written into the text, with the entry whose
   * level showed it (`null` on the first level). Also for each entry whose mention is pasted back in, copied from a
   * chat box's text (with `parent: null`), so the app can act on it again.
   */
  @Event() mentionItemSelect!: EventEmitter<UpmadeChatBoxAgentMentionSelectEvent>;

  /**
   * Emitted when a mention written by picking an entry of the `@` menu leaves the text as the user edits it, e.g. with
   * Backspace, which removes a mention as a whole, with that entry, so the app can let go of it too (e.g. of the chip of a
   * mentioned object). Not when the text is cleared as it is sent.
   */
  @Event() mentionItemRemove!: EventEmitter<UpmadeChatBoxAgentMentionItem>;

  /** Emitted with the current text when the user submits the chat box. */
  @Event() chatSubmit!: EventEmitter<string>;

  /** Emitted when the user stops the current response. */
  @Event() chatStop!: EventEmitter<void>;

  /** Emitted when the mode changes, including automatic expansion. */
  @Event() modeChange!: EventEmitter<UpmadeChatBoxMode>;

  /** Emitted with the chip whose remove button the user activated. The chip stays until `chips` no longer contains it. */
  @Event() chatChipRemove!: EventEmitter<UpmadeChatBoxChip>;

  /**
   * Emitted with an agent of `agents` the user clicked, and with `null` when they let go of the selected one with
   * Backspace in the empty input.
   */
  @Event() agentSelect!: EventEmitter<UpmadeChatBoxAgent | null>;

  /** Emitted with an agent of `agents` whose remove button the user clicked. */
  @Event() agentRemove!: EventEmitter<UpmadeChatBoxAgent>;

  private textareaRef?: HTMLTextAreaElement;

  private caretRef?: HTMLDivElement;

  private caretMirror?: HTMLDivElement;

  /**
   * The mentions picked in the `@` menu, where they stand in the text (`@Name`), in order: each is drawn highlighted, an
   * agent's in its colour. They move along as the text around them is edited; one whose text is edited itself, or
   * deleted, goes (see `followMentions()`). Mentions of entries with the same name stay apart, each with its entry.
   */
  @State() mentions: UpmadeChatBoxMention[] = [];

  /** The text `mentions` stand in. */
  private mentionsText = '';

  /** The layer behind the input that draws its text with the mentions highlighted, and the text inside it. */
  private highlightsRef?: HTMLDivElement;
  private highlightsTextRef?: HTMLDivElement;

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

  /** The "Add agent" or "+" button after the agents while its menu of the agents one can add (`agentMentionItems`) is open. */
  @State() agentMenuAnchor: HTMLElement | null = null;

  /** While the agent picker plays its closing animation, it stays rendered. */
  @State() isAgentMenuClosing = false;

  /** The "+" menu's items as shown: copies with hidden ones left out and labels translated, at every level. Resolved when the menu opens. */
  @State() visibleMenuItems: IUpmadeMenuItem[] = [];

  /** Maps each shown copy in `visibleMenuItems` to the item as configured. */
  private configuredMenuItems = new Map<IUpmadeMenuItem, IUpmadeMenuItem>();

  private menuButtonRef?: HTMLButtonElement;

  /**
   * Whether the open "+" menu leaves the focus in the input: when opened on a touch screen while typing, so the virtual
   * keyboard stays open. The input then forwards the menu's keys to it, as for the `@` menu.
   */
  @State() isMenuKeepingInputFocus = false;

  private plusMenuRef?: HTMLUpmadeDrilldownMenuElement;

  @State() isScrollable = false;

  /** The mention the caret is typing, while the `@` menu may show. */
  @State() agentMentionTrigger: UpmadeAgentMentionTrigger | null = null;

  /**
   * Counts the mentions the `@` menu opened for: each new one gets a menu of its own, starting on its first level, also
   * when keys come so fast that the previous menu never rendered as closed.
   */
  private agentMentionMenuCount = 0;

  /** Start of a mention whose menu was closed with Escape; it stays closed until another mention starts. */
  private dismissedAgentMentionStart: number | null = null;

  /** Whether the window and the visual viewport are watched, which they are while the menu is open. */
  private isWatchingAgentMentionRoom = false;

  private agentMentionRoomFrame?: number;

  /** The `@` menu's items for the last items and query, so a keystroke filters them once. */
  private agentMentionMenuCache?: { items: UpmadeChatBoxAgentMentionItem[]; query: string; result: UpmadeChatBoxAgentMentionItem[] };

  /** The element that clips the `@` menu, found when the menu opens; `null` for the viewport. */
  private agentMentionClipElement?: Element | null;

  /** The side of its `@` line the open menu is on, kept while it fits so the menu does not jump as the list changes. */
  private agentMentionMenuPlacement: 'below' | 'above' | null = null;

  /** The drill-down menu the `@` menu shows its items in; the box forwards the menu's keys to it. */
  private agentMentionMenuRef?: HTMLUpmadeDrilldownMenuElement;

  /** The `@` menu's items as the drill-down shows them, for the filtered items, and the entry each one stands for. */
  private agentMentionDrilldownCache?: {
    items: UpmadeChatBoxAgentMentionItem[];
    menuItems: IUpmadeMenuItem[];
    sources: Map<IUpmadeMenuItem, UpmadeChatBoxAgentMentionItem>;
  };

  /** True while the box is expanded only because the text overflowed the collapsed row. */
  private isAutoExpanded = false;

  /**
   * Ctrl+I toggles chat focus, and Alt+Q selects the next of the `agents`, unless another editable element owns the
   * keystroke. The right Alt key (AltGr, or the right Option key on macOS) with "+" toggles the agent picker.
   */
  @Listen('keydown', { target: 'window' })
  handleWindowKeyDown(event: KeyboardEvent): void {
    if (event.code === 'AltRight') {
      this.isRightAltDown = true;
    }
    if (this.handleAddAgentShortcut(event)) {
      return;
    }
    if (this.disabled || isComposingKey(event) || event.shiftKey || event.metaKey) {
      return;
    }
    const isFocusShortcut = event.ctrlKey && !event.altKey && event.key.toLowerCase() === 'i';
    // By the key's place, not its character: on macOS, Option+Q types "œ".
    const isAgentShortcut = event.altKey && !event.ctrlKey && event.code === 'KeyQ';
    if ((!isFocusShortcut && !isAgentShortcut) || (isAgentShortcut && this.agents.length === 0)) {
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
    if (isAgentShortcut) {
      // Held down, it keeps going.
      this.selectNextAgent();
      return;
    }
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

  @Listen('keyup', { target: 'window' })
  handleWindowKeyUp(event: KeyboardEvent): void {
    if (event.code === 'AltRight') {
      this.isRightAltDown = false;
    }
  }

  /** A key let go of while the page had no focus never reaches `keyup`. */
  @Listen('blur', { target: 'window' })
  handleWindowBlur(): void {
    this.isRightAltDown = false;
  }

  /** Whether the right Alt key (AltGr, or the right Option key on macOS) is held down. */
  private isRightAltDown = false;

  /**
   * The right Alt key with "+" (AltGr+"+" on layouts with AltGr, the right Option key with "+" on macOS, with or
   * without Shift) opens or closes the agent picker at the visible "Add agent" or "+" button, wherever focus is, unless
   * a dialog owns the keystroke. Whatever the key would type, e.g. "~" on German layouts, is not typed. Returns whether
   * the key was the shortcut.
   */
  private handleAddAgentShortcut(event: KeyboardEvent): boolean {
    // Which Alt is held is only told by its own key events; AltGr also reports the AltGraph modifier.
    const isRightAlt = this.isRightAltDown || !!event.getModifierState?.('AltGraph');
    // Without "Add agent" there is no shortcut: the key types as usual.
    if (!this.isAddAgentVisible || !isRightAlt || event.metaKey || !UpmadeChatBox.isPlusKey(event)) {
      return false;
    }
    if (this.disabled || !this.hasAgentMenu) {
      return true;
    }
    const isInsideDialog = event
      .composedPath()
      .some(el => el instanceof HTMLElement && (el.tagName === 'DIALOG' || el.tagName === 'UPMADE-DIALOG' || el.getAttribute('role') === 'dialog'));
    if (isInsideDialog) {
      return true;
    }
    event.preventDefault();
    if (event.repeat) {
      return true;
    }
    this.toggleAgentMenu(event, this.agents?.length > 0 ? this.agentMenuButtonRef : this.addAgentPillRef);
    return true;
  }

  /**
   * Whether the key is "+", whatever Shift turns it into: Shift+"=" types "+" on US layouts, while on German and Nordic
   * layouts "+" has its own key (`BracketRight`), which types "*" with Shift. Other layouts are found through the
   * keyboard's layout map where the browser offers it.
   */
  private static isPlusKey(event: KeyboardEvent): boolean {
    if (event.key === '+' || event.code === 'Equal' || event.code === 'NumpadAdd') {
      return true;
    }
    // German and Nordic "+": "*" with Shift, "~" with AltGr.
    if (event.code === 'BracketRight' && (event.key === '*' || event.key === '~')) {
      return true;
    }
    return UpmadeChatBox.plusKeyCodes.has(event.code);
  }

  /** The codes of the keys that type "+" without Shift on the user's layout, once the browser told them. */
  private static plusKeyCodes = new Set<string>();

  private static plusKeyCodesRequested = false;

  /** Asks the browser once which keys type "+" on the user's layout (Chromium only; others keep the fallbacks). */
  private static requestPlusKeyCodes(): void {
    if (UpmadeChatBox.plusKeyCodesRequested) {
      return;
    }
    UpmadeChatBox.plusKeyCodesRequested = true;
    const keyboard = (navigator as Navigator & { keyboard?: { getLayoutMap?: () => Promise<Map<string, string>> } }).keyboard;
    keyboard
      ?.getLayoutMap?.()
      .then(map => map.forEach((value, code) => value === '+' && UpmadeChatBox.plusKeyCodes.add(code)))
      .catch(() => undefined);
  }

  /** Selects the agent after the selected one in `agents`, the first after the last, or the first while none is selected. */
  private selectNextAgent(): void {
    const selectedId = this.agent ? (this.agent.agentId ?? this.agent.id) : null;
    const index = this.agents.findIndex(agent => agent.id === selectedId);
    // The ones after it, then from the first; never one on its way out.
    const next = [...this.agents.slice(index + 1), ...this.agents.slice(0, index + 1)].find(agent => !agent.isLeaving);
    // Selecting the selected agent again would let go of it.
    if (next && next.id !== selectedId) {
      this.agentSelect.emit(next);
    }
  }

  /**
   * The canvas prevents default on pointer events, so clicking it does not move focus.
   * Blur the textarea explicitly on any pointerdown outside the chat box.
   */
  /** Another menu of the editor opening closes the agent picker. */
  /**
   * Escape closes the open agent picker wherever focus is, also when it was opened with the pointer and focus stayed in
   * the input or on the page. It does nothing else then: the input keeps focus, and nothing else on the page reacts.
   */
  @Listen('keydown', { target: 'window', capture: true })
  handleWindowKeyDownCapture(event: KeyboardEvent): void {
    if (event.key !== 'Escape' || isComposingKey(event) || !this.agentMenuAnchor || this.isAgentMenuClosing) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    this.closeAgentMenu();
  }

  @Listen('upmade-dismiss-menus', { target: 'window' })
  handleDismissMenus(): void {
    this.closeAgentMenu();
  }

  @Listen('pointerdown', { target: 'document', capture: true })
  handleDocumentPointerDown(event: PointerEvent): void {
    // A press outside the agent picker and the button that opened it closes the picker.
    const path = event.composedPath();
    if (this.agentMenuAnchor && !path.includes(this.agentMenuRef) && !path.includes(this.agentMenuAnchor)) {
      this.closeAgentMenu();
    }
    const textarea = this.textareaRef;
    if (!textarea || !this.host.shadowRoot?.activeElement) {
      return;
    }

    // The "+" menu counts as part of the box, although its portal moves it out: pressing one of its rows while the input
    // keeps the focus (on a touch screen) leaves the virtual keyboard open.
    const isInMenu = !!this.menuAnchor && !!this.plusMenuRef && path.includes(this.plusMenuRef);
    if (!path.includes(this.host) && !isInMenu) {
      textarea.blur();
    }
  }

  @Watch('value')
  onValueChange(newValue: string): void {
    if (this.textareaRef && this.textareaRef.value !== newValue) {
      this.textareaRef.value = newValue ?? '';
    }
    // Set from outside, e.g. cleared after sending: the mentions follow without reporting what goes.
    if ((newValue ?? '') !== this.mentionsText) {
      this.followMentions(this.mentionsText, newValue ?? '', false);
    }
    this.updateAgentMentionTrigger();

    if (this.isAutoExpanded && !newValue) {
      this.isAutoExpanded = false;
      this.mode = 'collapsed';
    }
  }

  @Watch('agentMentionsEnabled')
  onAgentMentionsEnabledChange(): void {
    this.updateAgentMentionTrigger();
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
    this.fitAgentMentionMenu();
    this.syncHighlights();
  }

  /**
   * Lays the highlight layer out like the input: the same padding, font and wrapping, as wide as its text area (without
   * a scrollbar), scrolled as far. Called after rendering, on scrolling and when the input's height settles.
   */
  private syncHighlights(): void {
    const layer = this.highlightsRef;
    const text = this.highlightsTextRef;
    const textarea = this.textareaRef;
    if (!layer || layer.hidden || !text?.isConnected || !textarea) {
      return;
    }
    const style = getComputedStyle(textarea);
    Object.assign(layer.style, {
      width: `${textarea.clientWidth}px`,
      height: `${textarea.clientHeight}px`,
      padding: style.padding,
      font: style.font,
      letterSpacing: style.letterSpacing,
      lineHeight: style.lineHeight,
      textIndent: style.textIndent,
      whiteSpace: style.whiteSpace === 'pre' ? 'pre' : 'pre-wrap',
      overflowWrap: 'break-word',
      wordBreak: style.wordBreak,
    });
    text.style.transform = `translate(${-textarea.scrollLeft}px, ${-textarea.scrollTop}px)`;
  }

  /**
   * Places the `@` menu where the "+" menu opens: where the agents row is, at the box's left edge, above the box, so
   * it never covers it. Where it does not fit there, it goes below the box if there is more room, and its level
   * scrolls where it fits on neither side. At least one row shows. The menu's height is the drill-down's
   * (`--upmade-portal-max-height`), and its side tells the drill-down where it grows (`data-upmade-portal-placement`).
   */
  private fitAgentMentionMenu(): void {
    const drilldown = this.agentMentionMenuRef;
    const menu = drilldown?.parentElement;
    const box = menu?.parentElement;
    const trigger = this.agentMentionTrigger;
    // The drill-down renders its levels after the box: until it did, there is nothing to measure.
    const level = drilldown?.shadowRoot?.querySelector<HTMLElement>('.drilldown-level.current');
    if (!drilldown?.isConnected || !menu || !box || !trigger || !level) {
      if (!trigger) {
        this.agentMentionClipElement = undefined;
        this.agentMentionMenuPlacement = null;
      }
      return;
    }
    if (this.agentMentionClipElement === undefined) {
      this.agentMentionClipElement = this.findClippingAncestor();
    }
    const boxRect = box.getBoundingClientRect();
    // The box's padding edge, which `top`, `bottom` and `left` are relative to.
    const originX = boxRect.left + box.clientLeft;
    const originY = boxRect.top + box.clientTop;
    const clip = this.agentMentionClipElement?.getBoundingClientRect();
    const viewport = window.visualViewport;
    const viewTop = viewport?.offsetTop ?? 0;
    const viewBottom = viewTop + (viewport?.height ?? window.innerHeight);
    const clipTop = Math.max(clip?.top ?? viewTop, viewTop);
    const clipBottom = Math.min(clip?.bottom ?? viewBottom, viewBottom);

    const gap = UpmadeChatBox.AGENT_MENTION_MENU_GAP;
    const margin = UpmadeChatBox.AGENT_MENTION_MENU_MARGIN;
    // The drill-down's border, and the level's padding around its rows.
    const chrome = drilldown.offsetHeight - drilldown.clientHeight;
    const style = getComputedStyle(level);
    const padding = (parseFloat(style.paddingTop) || 0) + (parseFloat(style.paddingBottom) || 0);
    const rowGap = parseFloat(style.rowGap) || 0;
    const row = level.querySelector<HTMLElement>('.drilldown-back, .drilldown-item')?.offsetHeight ?? 0;
    // The menu's height without the room limit: all rows of the shown level, up to eight.
    const natural = Math.min(level.scrollHeight, 8 * row + 7 * rowGap + padding) + chrome;
    // Above: its bottom where the agents row's is, a gap above the box. Below: a gap under the box.
    const aboveBottom = boxRect.top - gap;
    const belowTop = boxRect.bottom + gap;
    const roomAbove = aboveBottom - clipTop - margin;
    const roomBelow = clipBottom - belowTop - margin;

    const placement = natural <= roomAbove || roomAbove >= roomBelow ? 'above' : 'below';
    this.agentMentionMenuPlacement = placement;

    const room = Math.floor(placement === 'above' ? roomAbove : roomBelow);
    drilldown.style.setProperty('--upmade-portal-max-height', `${Math.max(row + padding + chrome, room)}px`);
    menu.setAttribute('data-upmade-portal-placement', placement);
    menu.style.left = `${boxRect.left - originX}px`;
    if (placement === 'above') {
      menu.style.top = 'auto';
      menu.style.bottom = `${originY + box.clientHeight - aboveBottom}px`;
    } else {
      menu.style.top = `${belowTop - originY}px`;
      menu.style.bottom = 'auto';
    }
    menu.style.visibility = 'visible';
  }

  /**
   * Places a menu that just opened as soon as its rows are in the DOM. The menu stays hidden until it is placed, so it
   * never shows at its CSS defaults, on the box's left edge.
   */
  private readonly setAgentMentionMenuRef = (el?: HTMLUpmadeDrilldownMenuElement): void => {
    this.agentMentionMenuRef = el;
    if (el && this.agentMentionMenuPlacement === null) {
      queueMicrotask(() => this.fitAgentMentionMenu());
    }
  };

  /** Fits the menu again once per frame, e.g. while the window resizes or a phone's keyboard opens. */
  private readonly scheduleAgentMentionMenuFit = (): void => {
    if (this.agentMentionRoomFrame !== undefined) {
      return;
    }
    this.agentMentionRoomFrame = requestAnimationFrame(() => {
      this.agentMentionRoomFrame = undefined;
      this.fitAgentMentionMenu();
    });
  };

  /** Follows the window and the visual viewport while the menu is open, so the menu keeps fitting the room above the box. */
  private watchAgentMentionRoom(watch: boolean): void {
    if (watch === this.isWatchingAgentMentionRoom || typeof window === 'undefined') {
      return;
    }
    this.isWatchingAgentMentionRoom = watch;
    const viewport = window.visualViewport;
    if (watch) {
      window.addEventListener('resize', this.scheduleAgentMentionMenuFit);
      window.addEventListener('scroll', this.scheduleAgentMentionMenuFit, { passive: true });
      viewport?.addEventListener('resize', this.scheduleAgentMentionMenuFit);
      viewport?.addEventListener('scroll', this.scheduleAgentMentionMenuFit);
      return;
    }
    window.removeEventListener('resize', this.scheduleAgentMentionMenuFit);
    window.removeEventListener('scroll', this.scheduleAgentMentionMenuFit);
    viewport?.removeEventListener('resize', this.scheduleAgentMentionMenuFit);
    viewport?.removeEventListener('scroll', this.scheduleAgentMentionMenuFit);
    if (this.agentMentionRoomFrame !== undefined) {
      cancelAnimationFrame(this.agentMentionRoomFrame);
      this.agentMentionRoomFrame = undefined;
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

  connectedCallback(): void {
    UpmadeChatBox.requestPlusKeyCodes();
    document.addEventListener('selectionchange', this.scheduleCaretUpdate);
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        this.expandIfOverflowing();
        this.scheduleCaretUpdate();
        // A box that grows, e.g. while it expands for a long query, pushes the menu up into less room.
        if (this.isWatchingAgentMentionRoom) {
          this.scheduleAgentMentionMenuFit();
        }
      });
      this.resizeObserver.observe(this.host);
    }
  }

  disconnectedCallback(): void {
    clearTimeout(this.agentMenuCloseTimer);
    document.removeEventListener('selectionchange', this.scheduleCaretUpdate);
    this.resizeObserver?.disconnect();
    if (this.caretFrame !== undefined) {
      cancelAnimationFrame(this.caretFrame);
      this.caretFrame = undefined;
    }
    clearTimeout(this.caretIdleTimer);
    this.caretMirror?.remove();
    this.watchAgentMentionRoom(false);
  }

  private scheduleCaretUpdate = (): void => {
    if (this.caretFrame !== undefined) {
      return;
    }
    this.caretFrame = requestAnimationFrame(() => {
      this.caretFrame = undefined;
      this.updateInputHeight();
      this.updateCaret();
      this.syncHighlights();
      this.updateAgentMentionTrigger();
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
    if (this.placeholder !== undefined) {
      return this.placeholder;
    }
    if (this.agent) {
      return (this.terms['chatBox.agentPlaceholder'] ?? 'Message {name}...').replace('{name}', this.agent.label);
    }
    return this.terms['chatBox.placeholder'] ?? 'Ask the AI...';
  }

  /** The caret, and an open `@` menu with its `@`, follow the text when it scrolls. */
  private handleInputScroll = (): void => {
    this.scheduleCaretUpdate();
    this.syncHighlights();
    if (this.isWatchingAgentMentionRoom) {
      this.scheduleAgentMentionMenuFit();
    }
  };

  private handleInput = (event: Event): void => {
    this.shouldRevealCaret = true;
    this.isTyping = true;
    const textarea = event.target as HTMLTextAreaElement;
    // Before the value changes, whose watcher would follow the edit without reporting the mentions that went.
    this.followMentions(this.mentionsText, textarea.value, true);
    this.value = textarea.value;
    this.updateAgentMentionTrigger();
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

  private handleBlur = (event?: FocusEvent): void => {
    this.isFocused = false;
    this.updateAgentMentionTrigger();
    // Focus going to the "+" or into its menu stays in the box: it stays expanded until focus leaves the box.
    if (!this.menuAnchor && (!event || event.relatedTarget !== this.menuButtonRef)) {
      this.collapseAutoExpanded();
    }
    this.scheduleCaretUpdate();
  };

  /** Collapses a box that expanded on its own as its text grew past one row. */
  private collapseAutoExpanded(): void {
    if (!this.isAutoExpanded) {
      return;
    }
    this.isAutoExpanded = false;
    this.mode = 'collapsed';
    if (this.textareaRef) {
      this.textareaRef.scrollTop = 0;
      this.textareaRef.scrollLeft = 0;
    }
  }

  /** Collapses a box that expanded on its own once focus is no longer in it (its input, its "+" or the open menu). */
  private collapseIfFocusLeft = (): void => {
    const active = this.host?.shadowRoot?.activeElement;
    if (this.menuAnchor || active === this.textareaRef || active === this.menuButtonRef) {
      return;
    }
    this.collapseAutoExpanded();
  };

  private handleKeyDown = (event: KeyboardEvent): void => {
    this.shouldRevealCaret = true;
    this.isTyping = true;
    this.scheduleCaretUpdate();

    if (this.handleAgentMentionKeyDown(event)) {
      return;
    }

    if (this.handleMenuKeyDown(event)) {
      return;
    }

    if (this.deleteMentionAtCaret(event)) {
      return;
    }

    // Backspace in the empty input lets go of the selected agent, which stays among the agents.
    if (event.key === 'Backspace' && this.agent && !this.disabled && !(this.textareaRef?.value ?? this.value) && !isComposingKey(event)) {
      event.preventDefault();
      this.agentSelect.emit(null);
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
    this.removeMentionsOfChip(chip);
    this.chatChipRemove.emit(chip);
  }

  /**
   * Removes the mentions of the entries that `chip` stands for (`chipId`) from the text, each with a space after it,
   * so none is left doubled. As edits of the text (`mentionItemRemove` tells of them); in an unfocused box without
   * focusing it, so it stays as it is.
   */
  private removeMentionsOfChip(chip: UpmadeChatBoxChip): void {
    const textarea = this.textareaRef;
    if (!textarea || this.disabled || textarea.value !== this.mentionsText) {
      return;
    }
    // From the last, so the earlier ones stay where they are.
    const linked = this.mentions.filter(mention => mention.item?.chipId === chip.id).reverse();
    for (const mention of linked) {
      const text = textarea.value;
      const end = text[mention.end] === ' ' ? mention.end + 1 : mention.end;
      if (this.host?.shadowRoot?.activeElement === textarea) {
        textarea.setSelectionRange(mention.start, end);
        this.replaceSelection('');
      } else {
        textarea.setRangeText('', mention.start, end, 'start');
        // `Event` is Stencil's decorator here.
        textarea.dispatchEvent(new window.Event('input', { bubbles: true }));
      }
    }
  }

  /** The agents above the box; the input keeps focus while one is pressed. */
  private renderAgents() {
    const row = this.renderAgentsRow();
    if (!row) {
      return null;
    }
    // The agent picker slides over the row, centred above the box; the agents behind it dim, as they do while the "+"
    // menu or the `@` menu, which open over them, is open.
    return (
      <div
        class={{
          'chat-agents-row': true,
          'is-picking': !!this.agentMenuAnchor && !this.isAgentMenuClosing,
          'is-menu-open': !!this.menuAnchor || (this.agentMentionsEnabled && !!this.agentMentionTrigger),
        }}
      >
        {row}
        {this.renderAgentMenu()}
      </div>
    );
  }

  private renderAgentsRow() {
    const agents = this.agents ?? [];
    if (agents.length === 0) {
      return this.renderAddAgentPill();
    }
    return (
      <upmade-chat-agents
        class="chat-agents"
        agents={agents}
        selectedId={this.agent?.agentId ?? this.agent?.id ?? null}
        busyIds={this.busyAgentIds}
        disabled={this.disabled}
        terms={this.terms}
        onChatAgentSelect={(event: CustomEvent<UpmadeChatBoxAgent>) => {
          event.stopPropagation();
          this.agentSelect.emit(event.detail);
        }}
        onChatAgentRemove={(event: CustomEvent<UpmadeChatBoxAgent>) => {
          event.stopPropagation();
          this.agentRemove.emit(event.detail);
        }}
      >
        {this.renderAddAgent()}
      </upmade-chat-agents>
    );
  }

  private renderChips() {
    const removeLabel = this.terms['chatBox.removeChip'] ?? 'Remove';
    const chips = this.chips ?? [];
    const visibleChips = chips.slice(0, UpmadeChatBox.MAX_VISIBLE_CHIPS);
    const hiddenCount = chips.length - visibleChips.length;
    // Always rendered, so screen readers announce chips as they appear and change.
    return (
      <div key="chips" class="chat-chips" aria-live="polite">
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
                size={12}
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
              <upmade-icon name="x" size={12} aria-hidden="true"></upmade-icon>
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

  /** The text split into plain parts and its `mentions`. `null` while it has none. */
  private getHighlightedParts(): { text: string; mark?: UpmadeChatBoxMention }[] | null {
    const text = this.value ?? '';
    const mentions = this.mentions.filter(mention => text.slice(mention.start, mention.end) === mention.text);
    if (!text || mentions.length === 0) {
      return null;
    }
    const cache = this.highlightCache;
    if (cache?.text === text && cache.mentions === this.mentions) {
      return cache.parts;
    }
    const parts: { text: string; mark?: UpmadeChatBoxMention }[] = [];
    let at = 0;
    for (const mention of mentions) {
      if (mention.start > at) parts.push({ text: text.slice(at, mention.start) });
      parts.push({ text: mention.text, mark: mention });
      at = mention.end;
    }
    if (at < text.length) parts.push({ text: text.slice(at) });
    this.highlightCache = { text, mentions: this.mentions, parts };
    return parts;
  }

  private highlightCache: { text: string; mentions: UpmadeChatBoxMention[]; parts: { text: string; mark?: UpmadeChatBoxMention }[] } | null = null;

  /**
   * Backspace with the caret at the end of a mention, or inside one, removes the whole mention; so does Delete at its
   * start or inside it. One edit, which a single undo takes back. Returns whether it did.
   */
  private deleteMentionAtCaret(event: KeyboardEvent): boolean {
    const textarea = this.textareaRef;
    const isBackspace = event.key === 'Backspace';
    if ((!isBackspace && event.key !== 'Delete') || !textarea || this.disabled || isComposingKey(event) || event.metaKey) {
      return false;
    }
    const caret = textarea.selectionStart;
    if (caret !== textarea.selectionEnd || this.mentions.length === 0 || textarea.value !== this.mentionsText) {
      return false;
    }
    const mention = this.mentions.find(found =>
      isBackspace ? caret > found.start && caret <= found.end : caret >= found.start && caret < found.end,
    );
    if (!mention) {
      return false;
    }
    event.preventDefault();
    textarea.setSelectionRange(mention.start, mention.end);
    this.replaceSelection('');
    return true;
  }

  /**
   * Follows an edit from `previous` to `next` text with the `mentions`: those before or after the edited part move
   * along; one the edit touched (deleted, typed into, cut by a selection that was deleted or typed over) or that no
   * longer stands on its own goes. With `report`, emits `mentionItemRemove` for each entry none of whose mentions is
   * left.
   */
  private followMentions(previous: string, next: string, report: boolean): void {
    this.mentionsText = next;
    const mentions = this.mentions;
    if (mentions.length === 0 || previous === next) {
      return;
    }
    // The edited part: between what both texts start with and what both end with.
    const shorter = Math.min(previous.length, next.length);
    let prefix = 0;
    while (prefix < shorter && previous[prefix] === next[prefix]) prefix++;
    let suffix = 0;
    while (suffix < shorter - prefix && previous[previous.length - 1 - suffix] === next[next.length - 1 - suffix]) suffix++;
    const editEnd = previous.length - suffix;
    const shift = next.length - previous.length;

    const kept: UpmadeChatBoxMention[] = [];
    const removed: UpmadeChatBoxMention[] = [];
    for (const mention of mentions) {
      const moved = mention.end <= prefix ? mention : mention.start >= editEnd ? { ...mention, start: mention.start + shift, end: mention.end + shift } : null;
      if (moved && next.slice(moved.start, moved.end) === moved.text && standsAlone(next, moved.start, moved.end)) {
        kept.push(moved);
      } else {
        removed.push(mention);
      }
    }
    if (removed.length === 0 && kept.every((mention, index) => mention === mentions[index])) {
      return;
    }
    this.mentions = kept;
    if (!report) {
      return;
    }
    const reported = new Set<string>();
    for (const { item } of removed) {
      if (item && !reported.has(item.id) && !kept.some(mention => mention.item?.id === item.id)) {
        reported.add(item.id);
        this.mentionItemRemove.emit(item);
      }
    }
  }

  private handleCopy = (event: ClipboardEvent): void => {
    this.copyWithMentions(event, false);
  };

  private handleCut = (event: ClipboardEvent): void => {
    this.copyWithMentions(event, true);
  };

  /**
   * Copies (or cuts) the selected text with the mentions wholly inside it, so pasting it into a chat box brings them
   * back: on the clipboard as `UPMADE_CHAT_MENTIONS_TYPE` next to the plain text, and in memory for where the clipboard
   * drops that. Without mentions in the selection, the input copies as always.
   */
  private copyWithMentions(event: ClipboardEvent, cut: boolean): void {
    const textarea = this.textareaRef;
    if (!textarea || textarea.value !== this.mentionsText) {
      return;
    }
    const { selectionStart: start, selectionEnd: end } = textarea;
    const mentions = this.mentions
      .filter(mention => mention.start >= start && mention.end <= end)
      .map(mention => ({ ...mention, start: mention.start - start, end: mention.end - start }));
    if (start === end || mentions.length === 0) {
      return;
    }
    const copied: UpmadeChatBoxCopiedMentions = { text: textarea.value.slice(start, end), mentions };
    lastCopiedMentions = copied;
    const data = event.clipboardData;
    if (!data) {
      return;
    }
    event.preventDefault();
    data.setData('text/plain', copied.text);
    try {
      data.setData(UPMADE_CHAT_MENTIONS_TYPE, JSON.stringify(copied));
    } catch {
      // The in-memory copy stays.
    }
    if (cut && !this.disabled) {
      this.replaceSelection('');
    }
  }

  /**
   * Pastes text copied from a chat box with its mentions: they are highlighted again where they land, and
   * `mentionItemSelect` tells of their entries as if they were picked again (the editor brings back an object's chip).
   * Other text pastes as always.
   */
  private handlePaste = (event: ClipboardEvent): void => {
    const data = event.clipboardData;
    const textarea = this.textareaRef;
    if (!data || !textarea || this.disabled) {
      return;
    }
    const text = data.getData('text/plain');
    const copied = readCopiedMentions(data, text);
    if (!copied) {
      return;
    }
    event.preventDefault();
    const at = textarea.selectionStart;
    this.replaceSelection(text);
    const written = this.mentionsText;
    const pasted = copied.mentions
      .map(mention => ({ ...mention, start: mention.start + at, end: mention.end + at }))
      .filter(
        mention =>
          written.slice(mention.start, mention.end) === mention.text &&
          standsAlone(written, mention.start, mention.end) &&
          !this.mentions.some(other => other.start < mention.end && other.end > mention.start),
      );
    if (pasted.length > 0) {
      this.mentions = [...this.mentions, ...pasted].sort((a, b) => a.start - b.start);
      const told = new Set<string>();
      for (const { item } of pasted) {
        if (item && !told.has(item.id)) {
          told.add(item.id);
          this.mentionItemSelect.emit({ item, parent: null });
        }
      }
    }
    this.updateAgentMentionTrigger();
  };

  /** Focuses the input, e.g. once the user picked an agent to message elsewhere. */
  @Method()
  async setFocus(): Promise<void> {
    this.textareaRef?.focus();
  }

  /**
   * Starts a mention as if the user typed `@`: focuses the input and types `@` at the caret (in place of selected
   * text), after a space where the text before it does not end in one, since a mention starts only there. With `@`
   * mentions on (`agentMentionsEnabled`), that opens the `@` menu. Does nothing while disabled.
   */
  @Method()
  async startMention(): Promise<void> {
    const textarea = this.textareaRef;
    if (!textarea || this.disabled) {
      return;
    }
    textarea.focus();
    const value = textarea.value;
    const start = textarea.selectionStart ?? value.length;
    const end = textarea.selectionEnd ?? start;
    const before = value.slice(0, start);
    const typed = before.length === 0 || /\s$/.test(before) ? '@' : ' @';
    const next = before + typed + value.slice(end);
    textarea.value = next;
    this.value = next;
    const caret = start + typed.length;
    textarea.setSelectionRange(caret, caret);
    this.shouldRevealCaret = true;
    this.updateAgentMentionTrigger();
    this.expandIfOverflowing();
    this.scheduleCaretUpdate();
  }

  private handleButtonClick = (): void => {
    if (this.loading) {
      this.chatStop.emit();
      return;
    }

    this.submit();
  };

  // ─── "@" mentions ───────────────────────────────────────────────────────────

  /** Finds the mention the caret is typing, unless the box is unfocused, has a selection or offers no mentions. */
  private updateAgentMentionTrigger(): void {
    const textarea = this.textareaRef;
    let trigger: UpmadeAgentMentionTrigger | null = null;
    if (this.agentMentionsEnabled && !this.disabled && textarea && this.isFocused && textarea.selectionStart === textarea.selectionEnd) {
      trigger = findAgentMentionTrigger(textarea.value, textarea.selectionStart);
    }
    // A mention written from the menu is no mention being typed, also when the caret comes back to it later.
    if (trigger && textarea?.value === this.mentionsText && this.mentions.some(mention => mention.start === trigger.start)) {
      trigger = null;
    }
    if (trigger?.start !== this.dismissedAgentMentionStart) {
      this.dismissedAgentMentionStart = null;
    } else {
      trigger = null;
    }

    const previous = this.agentMentionTrigger;
    if (previous?.start === trigger?.start && previous?.query === trigger?.query) {
      return;
    }
    if (trigger && previous?.start !== trigger.start) {
      this.agentMentionMenuCount++;
    }
    this.agentMentionTrigger = trigger;
    this.watchAgentMentionRoom(!!trigger);
    if (!trigger) {
      this.agentMentionClipElement = undefined;
    }
    if ((previous?.query ?? null) !== (trigger?.query ?? null)) {
      this.agentMentionQueryChange.emit(trigger ? trigger.query : null);
    }
  }

  /** The items the `@` menu shows for what is typed; empty while it is closed. */
  private getVisibleAgentMentionItems(): UpmadeChatBoxAgentMentionItem[] {
    const query = this.agentMentionTrigger?.query;
    return query === undefined ? [] : this.filterAgentMentionMenuItems(this.mentionItems ?? [], query);
  }

  /** The entries a query leaves, level by level, as many on each as the menu lists. */
  private filterAgentMentionMenuItems(items: UpmadeChatBoxAgentMentionItem[], query: string): UpmadeChatBoxAgentMentionItem[] {
    const cache = this.agentMentionMenuCache;
    if (cache?.items === items && cache.query === query) {
      return cache.result;
    }
    const result = filterAgentMentionMenu(items, query).slice(0, UpmadeChatBox.MAX_AGENT_MENTION_MENU_ITEMS);
    this.agentMentionMenuCache = { items, query, result };
    return result;
  }

  /** The shown items as the drill-down's menu items, with their icons in their colours. */
  private getAgentMentionDrilldownItems(): IUpmadeMenuItem[] {
    const items = this.getVisibleAgentMentionItems();
    const cache = this.agentMentionDrilldownCache;
    if (cache?.items === items) {
      return cache.menuItems;
    }
    const sources = new Map<IUpmadeMenuItem, UpmadeChatBoxAgentMentionItem>();
    const convert = (level: UpmadeChatBoxAgentMentionItem[]): IUpmadeMenuItem[] =>
      level.map(item => {
        // An agent with a body shows its face, as in the agents row; other entries their icon.
        const face = item.shape ? this.getAgentFaceSrc(item.shape, item.color) : undefined;
        const menuItem: IUpmadeMenuItem = {
          id: item.id,
          label: item.label,
          icon: face ? undefined : item.icon,
          iconSrc: face,
          iconColor: item.color,
          children: item.children?.length ? convert(item.children) : undefined,
        };
        sources.set(menuItem, item);
        return menuItem;
      });
    const menuItems = convert(items);
    this.agentMentionDrilldownCache = { items, menuItems, sources };
    return menuItems;
  }

  /** An agent's face as an image source, as `agentFaceMarkup` draws it (with hands, without cheeks), once per look. */
  private getAgentFaceSrc(shape: UpmadeAgentShape, color: string | undefined): string {
    const key = `${shape}\u0000${color ?? ''}`;
    let src = this.agentFaceSrcs.get(key);
    if (!src) {
      src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(agentFaceMarkup(shape, color ?? '#FF6AB5'))}`;
      this.agentFaceSrcs.set(key, src);
    }
    return src;
  }

  private readonly agentFaceSrcs = new Map<string, string>();

  /** An entry picked in the drill-down: what was typed for it leaves the text, then `mentionItemSelect` tells which. */
  private handleAgentMentionDrilldownSelect = (event: CustomEvent<IUpmadeMenuItemSelectEvent>): void => {
    event.stopPropagation();
    const sources = this.agentMentionDrilldownCache?.sources;
    const item = sources?.get(event.detail.item);
    if (!item) {
      return;
    }
    const parent = event.detail.parent ? sources.get(event.detail.parent) ?? null : null;
    this.pickAgentMention(item);
    this.mentionItemSelect.emit({ item, parent });
  };

  /** Keys the drill-down handles while the `@` menu is open; the input keeps focus and forwards them. */
  private static readonly AGENT_MENTION_MENU_KEYS = new Set(['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Enter', 'Tab']);

  /** Handles the keys of the open `@` menu. Returns whether the key was used. */
  private handleAgentMentionKeyDown(event: KeyboardEvent): boolean {
    if (isComposingKey(event) || event.altKey || event.ctrlKey || event.metaKey) {
      return false;
    }
    const menu = this.agentMentionMenuRef;
    const hasItems = this.getVisibleAgentMentionItems().length > 0;
    if ((hasItems || this.isMentionNoticeShown()) && menu?.isConnected) {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        this.dismissedAgentMentionStart = this.agentMentionTrigger?.start ?? null;
        this.updateAgentMentionTrigger();
        return true;
      }
      // The notice alone takes no keys: Enter still sends, the arrows still move the caret.
      if (hasItems && UpmadeChatBox.AGENT_MENTION_MENU_KEYS.has(event.key)) {
        // Dispatched synchronously: the drill-down marks a key it used, which then does nothing in the input.
        const forwarded = new KeyboardEvent('keydown', { key: event.key, shiftKey: event.shiftKey, cancelable: true });
        menu.dispatchEvent(forwarded);
        if (forwarded.defaultPrevented) {
          event.preventDefault();
          return true;
        }
      }
    }
    return false;
  }

  /**
   * Writes an entry picked in the `@` menu into the text in place of what was typed for it (the `@` and what follows it
   * up to the caret): `@` and its name (`mentionLabel` or `label`), then a space unless one follows. The mention is drawn
   * highlighted from then on, in the entry's `color` when it has one. It is one edit, which a single undo takes back.
   */
  private pickAgentMention(item: UpmadeChatBoxAgentMentionItem): void {
    const textarea = this.textareaRef;
    const trigger = this.agentMentionTrigger;
    if (!textarea || !trigger || !item) {
      return;
    }
    const mention = `@${item.mentionLabel ?? item.label}`;
    const end = textarea.selectionStart;
    const next = textarea.value[end] ?? '';
    textarea.setSelectionRange(trigger.start, end);
    // What was written is no mention being typed: the menu stays closed for it, as after Escape.
    this.dismissedAgentMentionStart = trigger.start;
    this.replaceSelection(/\s/.test(next) ? mention : `${mention} `);
    // The edit is in (the input followed it): the mention stands where it was written.
    const start = trigger.start;
    if (this.mentionsText.slice(start, start + mention.length) === mention) {
      const written: UpmadeChatBoxMention = { start, end: start + mention.length, text: mention, color: item.color, item };
      this.mentions = [...this.mentions, written].sort((a, b) => a.start - b.start);
    }
    this.updateAgentMentionTrigger();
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
   * Whether the `@` menu shows its notice: a mention is being typed, but there is nothing to mention, or nothing matches
   * what was typed.
   */
  private isMentionNoticeShown(): boolean {
    return this.agentMentionsEnabled && !!this.agentMentionTrigger && this.getVisibleAgentMentionItems().length === 0;
  }

  /** The `@` menu's notice as its only, disabled, row. */
  private getMentionNoticeItems(): IUpmadeMenuItem[] {
    const isEmpty = (this.mentionItems ?? []).length === 0;
    const label = isEmpty
      ? this.terms['chatBox.mention.empty'] ?? 'Nothing on the board to mention'
      : this.terms['chatBox.mention.noMatch'] ?? 'No matches';
    const cache = this.mentionNoticeCache;
    if (cache?.label === label) {
      return cache.items;
    }
    const items: IUpmadeMenuItem[] = [{ id: 'upmade-chat-box-mention-notice', label, isDisabled: true }];
    this.mentionNoticeCache = { label, items };
    return items;
  }

  private mentionNoticeCache: { label: string; items: IUpmadeMenuItem[] } | null = null;

  private renderAgentMentionMenu() {
    let items = this.getAgentMentionDrilldownItems();
    const isNotice = items.length === 0 && this.isMentionNoticeShown();
    if (isNotice) {
      items = this.getMentionNoticeItems();
    }
    if (items.length === 0) {
      return null;
    }
    const trigger = this.agentMentionTrigger;
    return (
      <div
        key={`agent-mention-menu-${this.agentMentionMenuCount}`}
        class={{ 'chat-agent-mention-menu': true, 'is-notice': isNotice }}
        onMouseDown={this.preventFocusChange}
      >
        {/* Rows as short as the "+" menu's. */}
        <upmade-drilldown-menu
          ref={this.setAgentMentionMenuRef}
          virtualFocus={true}
          items={items}
          style={UpmadeChatBox.getMenuStyle()}
          // A new mention or query highlights its best match; new items keep the highlighted agent.
          highlightKey={trigger ? `${trigger.start}\u0000${trigger.query}` : undefined}
          backLabel={this.terms['chatBox.menu.back'] ?? 'Back'}
          aria-label={this.terms['chatBox.agentMentions'] ?? 'Agents to mention'}
          onItemSelect={this.handleAgentMentionDrilldownSelect}
        ></upmade-drilldown-menu>
      </div>
    );
  }

  // ─── Agent menu ───────────────────────────────────────────────────────────

  private agentMenuButtonRef?: HTMLButtonElement;

  private addAgentPillRef?: HTMLButtonElement;

  /**
   * The card (with the chips in a row at its top, above the input): the "+" and "@" menus open above it, where the
   * agents row (and its "Add agent") is, so their bottom lines up with the row's.
   */
  private boxRef?: HTMLDivElement;

  /** Whether agents can be added from a menu: with "Add agent" shown, `@` mentions on and agents to add. */
  private get hasAgentMenu(): boolean {
    return this.isAddAgentVisible && this.agentMentionsEnabled && this.agentMentionItems?.length > 0;
  }

  /** The small "+" after the agents, which opens the agent menu to add another one. */
  private renderAddAgent() {
    if (!this.hasAgentMenu) {
      return null;
    }
    const label = this.terms['chatBox.addAgent'] ?? 'Add agent';
    const isOpen = !!this.agentMenuAnchor && !this.isAgentMenuClosing;
    return (
      <button
        ref={el => (this.agentMenuButtonRef = el)}
        class={{ 'chat-add-agent': true, 'is-open': isOpen }}
        type="button"
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-keyshortcuts="AltGraph+Plus"
        aria-expanded={String(isOpen)}
        disabled={this.disabled}
        onMouseDown={this.preventFocusChange}
        onClick={event => this.toggleAgentMenu(event, this.agentMenuButtonRef)}
      >
        <upmade-icon name="plus" size={14} aria-hidden="true"></upmade-icon>
      </button>
    );
  }

  /**
   * The "Add agent" button in the agents' row, while there are no agents yet; it opens the agent menu. Its icon is the
   * menu's first agent as the picker shows it (by default the pink squircle), which smiles, hops up and lifts its left
   * hand while the button is hovered.
   */
  private renderAddAgentPill() {
    if (!this.hasAgentMenu) {
      return null;
    }
    const label = this.terms['chatBox.addAgent'] ?? 'Add agent';
    const isOpen = !!this.agentMenuAnchor && !this.isAgentMenuClosing;
    const first = this.getAgentMenuEntries()[0]?.item;
    return (
      <button
        ref={el => (this.addAgentPillRef = el)}
        class={{ 'chat-add-agent-pill': true, 'is-open': isOpen }}
        type="button"
        aria-haspopup="menu"
        aria-keyshortcuts="AltGraph+Plus"
        aria-expanded={String(isOpen)}
        disabled={this.disabled}
        onMouseDown={this.preventFocusChange}
        onClick={event => this.toggleAgentMenu(event, this.addAgentPillRef)}
      >
        <span class="chat-add-agent-icon" aria-hidden="true">
          {renderAgentFace(first?.shape ?? 'squircle', first?.color ?? '#FF6AB5', 'add-agent', { hands: true, cheeks: false })}
        </span>
        <span>{label}</span>
      </button>
    );
  }

  /** The agents of the picker: those of `agentMentionItems`, with the agents of a group in its place. */
  private getAgentMenuEntries(): { item: UpmadeChatBoxAgentMentionItem; parent: UpmadeChatBoxAgentMentionItem | null }[] {
    const entries: { item: UpmadeChatBoxAgentMentionItem; parent: UpmadeChatBoxAgentMentionItem | null }[] = [];
    const add = (level: UpmadeChatBoxAgentMentionItem[], parent: UpmadeChatBoxAgentMentionItem | null) =>
      level.forEach(item => (item.children?.length ? add(item.children, item) : entries.push({ item, parent })));
    add(this.agentMentionItems ?? [], null);
    return entries;
  }

  private agentMenuRef?: HTMLElement;

  /** Where focus was when the picker opened from the keyboard; it goes back there when the picker closes. */
  private agentMenuReturnFocus: HTMLElement | null = null;

  /** The focused element, inside this chat box or on the page. */
  private getFocusedElement(): HTMLElement | null {
    const inside = this.host?.shadowRoot?.activeElement;
    const focused = inside ?? document.activeElement;
    return focused instanceof HTMLElement ? focused : null;
  }

  private agentMenuCloseTimer?: ReturnType<typeof setTimeout>;

  private static readonly AGENT_MENU_CLOSE_DURATION = 180;

  private toggleAgentMenu = (event: Event, anchor: HTMLElement | undefined = this.agentMenuButtonRef): void => {
    event.stopPropagation();
    if (this.agentMenuAnchor && !this.isAgentMenuClosing) {
      this.closeAgentMenu();
      return;
    }
    // Other open menus of the editor close, as with the "+" menu.
    window.dispatchEvent(new CustomEvent('upmade-dismiss-menus'));
    this.closeMenu();
    clearTimeout(this.agentMenuCloseTimer);
    this.isAgentMenuClosing = false;
    this.agentMenuAnchor = anchor ?? null;
    // Opened from the keyboard (the shortcut, or Enter or Space on its button), the first agent takes focus, so the
    // arrow keys and Enter pick one right away; a pointer leaves focus where it is.
    const isFromKeyboard = !(event instanceof MouseEvent) || event.detail === 0;
    this.agentMenuReturnFocus = isFromKeyboard ? this.getFocusedElement() : null;
    if (isFromKeyboard) {
      requestAnimationFrame(() => this.agentMenuRef?.querySelector<HTMLButtonElement>('.chat-agent-pick')?.focus({ preventScroll: true }));
    }
  };

  /**
   * Closes the picker after its closing animation. Focus inside it goes back to where it was before the picker opened
   * from the keyboard, e.g. the input or nowhere after the shortcut, or the button the picker was opened with; never
   * to the "+" or "Add agent" button otherwise, which would show its focus ring.
   */
  private closeAgentMenu = (): void => {
    if (!this.agentMenuAnchor || this.isAgentMenuClosing) {
      return;
    }
    const focused = this.host?.shadowRoot?.activeElement ?? null;
    const hadFocus = !!this.agentMenuRef && !!focused && this.agentMenuRef.contains(focused);
    const returnTo = this.agentMenuReturnFocus;
    this.agentMenuReturnFocus = null;
    this.isAgentMenuClosing = true;
    if (hadFocus) {
      if (returnTo?.isConnected && returnTo !== document.body) {
        returnTo.focus({ preventScroll: true });
      } else {
        (focused as HTMLElement).blur();
      }
    }
    clearTimeout(this.agentMenuCloseTimer);
    this.agentMenuCloseTimer = setTimeout(() => {
      this.agentMenuAnchor = null;
      this.isAgentMenuClosing = false;
    }, UpmadeChatBox.AGENT_MENU_CLOSE_DURATION);
  };

  /** An agent picked in the picker: emitted as if it was mentioned with `@`, without touching the text. */
  private pickAgent(item: UpmadeChatBoxAgentMentionItem, parent: UpmadeChatBoxAgentMentionItem | null): void {
    this.closeAgentMenu();
    this.agentMentionItemSelect.emit({ item, parent });
    this.textareaRef?.focus();
  }

  /** Left and right (and Home and End) move between the agents; Escape is handled for the whole page (`handleWindowKeyDownCapture`). */
  private handleAgentMenuKeyDown = (event: KeyboardEvent): void => {
    const buttons = Array.from(this.agentMenuRef?.querySelectorAll<HTMLButtonElement>('.chat-agent-pick') ?? []);
    const index = buttons.indexOf(this.host.shadowRoot?.activeElement as HTMLButtonElement);
    const target =
      event.key === 'ArrowRight' ? buttons[(index + 1) % buttons.length]
      : event.key === 'ArrowLeft' ? buttons[(index - 1 + buttons.length) % buttons.length]
      : event.key === 'Home' ? buttons[0]
      : event.key === 'End' ? buttons[buttons.length - 1]
      : null;
    if (target) {
      event.preventDefault();
      target.focus();
    }
  };

  /** The horizontal agent picker, opened by "Add agent", the "+" after the agents or the right Alt key with "+". */
  private renderAgentMenu() {
    const anchor = this.agentMenuAnchor;
    if (!this.hasAgentMenu || !anchor) {
      return null;
    }
    // It slides in from the button that opened it to the middle of the row.
    const row = anchor.closest?.('.chat-agents-row') ?? anchor.parentElement;
    const rowRect = row?.getBoundingClientRect();
    const anchorRect = anchor.getBoundingClientRect?.();
    const fromX = rowRect && anchorRect ? anchorRect.left + anchorRect.width / 2 - (rowRect.left + rowRect.width / 2) : 0;
    const label = this.terms['chatBox.menu.agent'] ?? 'Agents';
    const closeLabel = this.terms['chatBox.agentMenu.close'] ?? 'Close';
    return (
      <div
        ref={el => (this.agentMenuRef = el)}
        class={{ 'chat-agent-menu': true, 'is-closing': this.isAgentMenuClosing }}
        style={{ '--chat-agent-menu-from-x': `${Math.round(fromX)}px` }}
        role="menu"
        aria-label={label}
        aria-orientation="horizontal"
        onKeyDown={this.handleAgentMenuKeyDown}
        onMouseDown={this.preventFocusChange}
      >
        {this.getAgentMenuEntries().map(({ item, parent }, index) => (
          <button
            key={item.id}
            class="chat-agent-pick"
            type="button"
            role="menuitem"
            aria-label={item.label}
            style={{ '--chat-agent-pick-index': String(index) }}
            onClick={() => this.pickAgent(item, parent)}
          >
            {renderAgentFace(item.shape ?? 'squircle', item.color ?? '#FF6AB5', `${item.id}-${index}`, { hands: true, cheeks: false })}
            <span class="chat-agent-pick-label" aria-hidden="true">
              {item.label}
            </span>
          </button>
        ))}
        <span class="chat-agent-menu-divider" aria-hidden="true"></span>
        <button class="chat-agent-menu-close" type="button" aria-label={closeLabel} title={closeLabel} onClick={() => this.closeAgentMenu()}>
          <upmade-icon name="x" size={14} aria-hidden="true"></upmade-icon>
        </button>
      </div>
    );
  }

  // ─── "+" menu ───────────────────────────────────────────────────────────────

  /**
   * Row size of the "+" and "@" menus: 32px rows, themable with `--upmade-chat-box-menu-item-height`. On touch screens
   * the rows are at least 44px, so a finger hits the right one. Set inline, since the portal moves the "+" menu out of
   * the chat box, where its styles do not reach.
   */
  private static getMenuStyle(): Record<string, string> {
    const isTouch = UpmadeChatBox.isTouchScreen();
    const height = isTouch ? 'max(var(--upmade-chat-box-menu-item-height, 32px), 44px)' : 'var(--upmade-chat-box-menu-item-height, 32px)';
    return {
      '--upmade-menu-item-height': height,
      '--upmade-menu-item-min-height': height,
      '--upmade-menu-item-padding': isTouch ? '0 12px' : '0 8px',
      '--upmade-menu-item-border-radius': isTouch ? '10px' : '8px',
    };
  }

  /** Whether the main pointer is a finger, as the styles' `(pointer: coarse)`. */
  private static isTouchScreen(): boolean {
    return typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;
  }

  private toggleMenu = async (event: MouseEvent) => {
    event.stopPropagation();
    if (this.menuAnchor) {
      this.closeMenu();
      return;
    }
    // Taken before the items resolve, while the focus is surely still where the press left it.
    const keepsInputFocus = UpmadeChatBox.isTouchScreen() && !!this.textareaRef && this.host.shadowRoot?.activeElement === this.textareaRef;
    // Other open menus of the editor close, as with the "⋮" menu.
    window.dispatchEvent(new CustomEvent('upmade-dismiss-menus'));
    this.closeAgentMenu();
    const button = this.menuButtonRef;
    this.visibleMenuItems = await this.resolveMenuItems();
    if (this.visibleMenuItems.length > 0) {
      this.isMenuKeepingInputFocus = keepsInputFocus;
      this.menuAnchor = button ?? null;
    }
  };

  /** Keys the "+" menu handles while it leaves the focus in the input, which forwards them. */
  private static readonly MENU_KEYS = new Set(['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Enter', 'Tab']);

  /** Handles the keys of the open "+" menu while the input keeps the focus. Returns whether the key was used. */
  private handleMenuKeyDown(event: KeyboardEvent): boolean {
    const menu = this.plusMenuRef;
    if (!this.menuAnchor || !this.isMenuKeepingInputFocus || !menu?.isConnected || isComposingKey(event) || event.altKey || event.ctrlKey || event.metaKey) {
      return false;
    }
    if (event.key === 'Escape') {
      // Closes the menu only; the portal would move the focus to the "+", closing the keyboard.
      event.preventDefault();
      event.stopPropagation();
      this.closeMenu();
      return true;
    }
    if (!UpmadeChatBox.MENU_KEYS.has(event.key)) {
      return false;
    }
    // Dispatched synchronously: the drill-down marks a key it used, which then does nothing in the input.
    const forwarded = new KeyboardEvent('keydown', { key: event.key, shiftKey: event.shiftKey, cancelable: true });
    menu.dispatchEvent(forwarded);
    if (forwarded.defaultPrevented) {
      event.preventDefault();
      return true;
    }
    return false;
  }

  private closeMenu = () => {
    this.menuAnchor = null;
    // Where focus goes from the menu (back to the input, e.g. for "Mention") settles first.
    requestAnimationFrame(this.collapseIfFocusLeft);
  };

  /** Pressing the "+" keeps the input focused (and the box expanded); its menu opens all the same. */
  private keepInputFocus = (event: MouseEvent): void => {
    if (this.host.shadowRoot?.activeElement === this.textareaRef) {
      event.preventDefault();
    }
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
    // Back to the input, before the menu closes: a picked item never collapses the box, and typing goes on.
    this.textareaRef?.focus({ preventScroll: true });
    this.closeMenu();
    if (!item.isDisabled) {
      try {
        item.action?.(item, parent);
      } catch (error) {
        console.error('[Upmade] A chat box menu action failed:', error);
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
        onMouseDown={this.keepInputFocus}
        onClick={this.toggleMenu}
        onBlur={this.collapseIfFocusLeft}
      >
        <upmade-icon name="plus" size={16} aria-hidden="true"></upmade-icon>
      </button>,
      // Opens where the agents row (and its "Add agent") is, at the box's left edge, rather than over the box: right
      // above it. Where it does not fit there, it goes below the box. Closes on Escape and outside clicks.
      <upmade-portal
        anchor={this.menuAnchor}
        positionTarget={this.boxRef}
        position="above-start"
        offsetX={0}
        offsetY={8}
        animated={true}
        autoFocus={!this.isMenuKeepingInputFocus}
        onClose={this.closeMenu}
      >
        {/* Shorter rows than the editor's other menus; the portal moves the menu out of the chat box, so they are set here. */}
        <upmade-drilldown-menu
          ref={el => (this.plusMenuRef = el)}
          items={this.visibleMenuItems}
          virtualFocus={this.isMenuKeepingInputFocus}
          backLabel={this.terms['chatBox.menu.back'] ?? 'Back'}
          onItemSelect={this.handleMenuItemSelect}
          style={UpmadeChatBox.getMenuStyle()}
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
    const isAgentMentionMenuOpen = this.getVisibleAgentMentionItems().length > 0;
    // While the agent works, an empty box shows a shimmering label in place of the placeholder.
    const showThinking = this.loading && !this.value;
    const thinkingLabel = this.terms['chatBox.thinking'] ?? 'Thinking...';
    // The text with its mentions highlighted, drawn behind the input, whose own text then turns transparent; nothing
    // while no mention is in the text, or while the collapsed box previews its first line.
    const highlights = showPreview ? null : this.getHighlightedParts();

    return (
      <Host>
        {this.renderAgents()}
        <div class="chat-box" aria-busy={this.loading ? 'true' : 'false'} ref={el => (this.boxRef = el)}>
          {this.renderAgentMentionMenu()}
          {this.renderChips()}
          <div key="input-container" class={{ 'chat-input-container': true, collapsed: this.mode === 'collapsed', 'has-preview': showPreview, 'is-thinking': showThinking, 'has-menu': this.menuItems?.length > 0 }}>
            {this.renderMenu()}
            {/*
              Always rendered, hidden while there is nothing to highlight: adding it before the input on a render would
              move the input in the DOM, which blurs it, e.g. as a click focuses a collapsed box with mentions.
            */}
            <div key="highlights" class="chat-input-highlights" hidden={!highlights} ref={el => (this.highlightsRef = el)} aria-hidden="true">
              {highlights && (
                <div class="chat-input-highlights-text" ref={el => (this.highlightsTextRef = el)}>
                  {highlights.map(part =>
                    part.mark ? (
                      <mark
                        class={{ 'chat-mention': true, 'has-color': !!part.mark.color }}
                        style={part.mark.color ? { '--chat-mention-color': part.mark.color } : undefined}
                      >
                        {part.text}
                      </mark>
                    ) : (
                      part.text
                    ),
                  )}
                  {/* Keeps a trailing line break's empty line, as in the input. */}
                  {'\u200b'}
                </div>
              )}
            </div>
            <textarea
              key="input"
              ref={el => (this.textareaRef = el)}
              class={{ 'chat-input': true, scrollable: this.isScrollable, 'has-highlights': !!highlights }}
              value={this.value}
              placeholder={showThinking ? '' : this.resolvedPlaceholder}
              aria-label={this.resolvedPlaceholder}
              aria-autocomplete={this.agentMentionsEnabled ? 'list' : undefined}
              aria-expanded={this.agentMentionsEnabled ? String(isAgentMentionMenuOpen) : undefined}
              disabled={this.disabled}
              rows={this.mode === 'collapsed' ? 1 : 2}
              onInput={this.handleInput}
              onKeyDown={this.handleKeyDown}
              onFocus={this.handleFocus}
              onBlur={this.handleBlur}
              onScroll={this.handleInputScroll}
              onSelect={this.handleSelect}
              onPointerDown={this.handlePointerDown}
              onCopy={this.handleCopy}
              onCut={this.handleCut}
              onPaste={this.handlePaste}
              onPointerUp={this.scheduleCaretUpdate}
              onTransitionEnd={this.scheduleCaretUpdate}
            ></textarea>
            {showThinking && (
              <div class="chat-thinking" role="status">
                {thinkingLabel}
              </div>
            )}
            {showPreview && (
              <div class="chat-preview" aria-hidden="true">
                {lines[0]}…
              </div>
            )}
            {/* With an agent addressed, the caret blinks in the agent's colour. */}
            <div
              class="chat-caret"
              ref={el => (this.caretRef = el)}
              aria-hidden="true"
              style={this.agent?.color ? { '--chat-caret-agent-color': this.agent.color } : undefined}
            ></div>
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

/** A mention written into the chat box's text from an entry of the `@` menu, where it stands. */
interface UpmadeChatBoxMention {
  /** Where it starts and ends in the text. */
  start: number;
  end: number;
  /** The mention as written, e.g. `@Pink`. */
  text: string;
  /** Its colour, e.g. an agent's; without one, it is highlighted like an object. */
  color?: string;
  /** The entry of the `@` menu it was written from. */
  item?: UpmadeChatBoxAgentMentionItem;
}

/** The clipboard type that carries the mentions of text copied from a chat box. */
const UPMADE_CHAT_MENTIONS_TYPE = 'application/x-upmade-chat-mentions';

/** Text copied from a chat box, with the mentions in it (positions relative to the text). */
interface UpmadeChatBoxCopiedMentions {
  text: string;
  mentions: UpmadeChatBoxMention[];
}

/** What was last copied from a chat box with mentions, for a paste whose clipboard dropped `UPMADE_CHAT_MENTIONS_TYPE`. */
let lastCopiedMentions: UpmadeChatBoxCopiedMentions | null = null;

/** The mentions of pasted `text`, when it was copied from a chat box (and not changed since); otherwise `null`. */
function readCopiedMentions(data: DataTransfer, text: string): UpmadeChatBoxCopiedMentions | null {
  if (!text) {
    return null;
  }
  let copied: UpmadeChatBoxCopiedMentions | null = null;
  try {
    const raw = data.getData(UPMADE_CHAT_MENTIONS_TYPE);
    copied = raw ? (JSON.parse(raw) as UpmadeChatBoxCopiedMentions) : null;
  } catch {
    copied = null;
  }
  copied ??= lastCopiedMentions;
  if (!copied || copied.text !== text || !Array.isArray(copied.mentions)) {
    return null;
  }
  const mentions = copied.mentions.filter(
    mention =>
      mention &&
      typeof mention.text === 'string' &&
      Number.isInteger(mention.start) &&
      Number.isInteger(mention.end) &&
      text.slice(mention.start, mention.end) === mention.text &&
      (!mention.item || typeof mention.item.id === 'string'),
  );
  return mentions.length > 0 ? { text, mentions } : null;
}

/** Whether `text` from `start` to `end` stands on its own: at the start or after a space, and followed by the end, a space or punctuation. */
function standsAlone(text: string, start: number, end: number): boolean {
  return (start === 0 || /\s/.test(text[start - 1])) && (end === text.length || !/[\p{L}\p{N}_]/u.test(text[end]));
}
