import type { IUpmadeMenuItem, UpmadeBaseObject, UpmadeChatBoxChip, UpmadeChatChipSource, UpmadeIconName, UpmadeObjectElementInfo, UpmadeTermKey } from '@upmade/core';

/** What `UpmadeChatContextConfig.chip` is called with for every chip the editor creates for an object. */
export interface UpmadeChatChipContext {
  /** The object the chip refers to. */
  object: UpmadeBaseObject;
  /** The picked element, for `source: 'element'`. */
  element?: UpmadeObjectElementInfo;
  /** Why the chip is created. */
  source: UpmadeChatChipSource;
  /** The object's title: the titlebar's `title` resolver, its name, or its localized type label. */
  title: string;
  /** Whether the object is picking elements, see the editor's `setObjectElementPicking`. */
  isPicking: boolean;
}

/** The parts of a chip that `UpmadeChatContextConfig.chip` can change. */
export type UpmadeChatChipAppearance = Partial<Pick<UpmadeChatBoxChip, 'label' | 'detail' | 'hint' | 'icon'>>;

/**
 * Configures the references of the next prompt and the chips the editor shows for them above its chat box. Every
 * option has a default. Whether the selection is referenced is the editor's `isSelectionReferenced`; which objects
 * can be referenced at all is decided by `objectConfig.isReferenceable`.
 */
export interface UpmadeChatContextConfig {
  /**
   * Whether elements picked inside a selected object become references, one per element, in place of the
   * object's, while the selection is referenced (`isSelectionReferenced`). A plain pick replaces the picked elements;
   * with Cmd, Ctrl or Shift held, a pick adds the element or removes it again. Picks are forgotten when the object is
   * deselected. Defaults to `true`.
   */
  fromElementPicks?: boolean;
  /**
   * Changes how a chip looks; the returned parts replace the defaults. Return `null` to leave the object or
   * element out. Called whenever the chips are rebuilt, so it must be synchronous and cheap.
   * The defaults are the object's title as `label`, its type icon, and for an element its `data-upmade-id`
   * or tag name as `detail`.
   */
  chip?: (context: UpmadeChatChipContext) => UpmadeChatChipAppearance | null | undefined;
  /**
   * Sources whose chips are removed after a prompt is sent, e.g. `['selection', 'element']`. Defaults to `[]`.
   */
  clearOnSubmit?: UpmadeChatChipSource[];
  /**
   * Whether typing `@` in the chat box opens a menu of what is on the board: the agents of this editor first, then the
   * objects that can become chips. Picking writes `@` and its name into the text in place of what was typed, drawn
   * highlighted (an agent's in its colour); an object also gets a chip (`source: 'mention'`). Mentioning an agent does
   * not address the prompts to it. With nothing on the board, or nothing matching what was typed, the menu says so.
   * Defaults to `true`.
   */
  agentMentions?: boolean;
}

/** The body shapes of the agents, as drawn in the chat box's agent picker. */
export type UpmadeAgentShape = 'squircle' | 'circle' | 'triangle' | 'bullet' | 'pill';

/**
 * The shapes of the default agents (Pink, Green and Yellow), by their ids. Kept for compatibility; the editor does not
 * read it. It uses the `shape` of the items of its `chatBoxAgentItems`.
 * @deprecated Use the `shape` of the items in `UPMADE_DEFAULT_CHAT_BOX_AGENT_ITEMS`.
 */
export const UPMADE_CHAT_BOX_AGENT_SHAPES: Readonly<Record<string, UpmadeAgentShape>> = Object.freeze({
  pink: 'squircle',
  green: 'circle',
  yellow: 'triangle',
});

/**
 * An agent the chat box offers to add, with "Add agent" above it and in its `@` menu (see the editor's
 * `chatBoxAgentItems`). Each pick adds a new agent of the item to the board.
 */
export interface UpmadeChatBoxAgentItem {
  /** E.g. `'designer'`. Picked agents get the ID `upmade-chat-box-agent-<id>`, then `-2`, `-3` and so on while it is taken. */
  id: string;
  /** A term key, translated in the current locale, or plain text shown as written. */
  label: UpmadeTermKey | (string & NonNullable<unknown>);
  /** Any CSS colour: the agent's cursor, its dot and its face. */
  color: string;
  /** The agent's face in the picker and above the chat box. Defaults to `'squircle'`. */
  shape?: UpmadeAgentShape;
}

/**
 * The agents the chat box offers by default (the editor's `chatBoxAgentItems`): pink, green and yellow, named by their
 * `label` terms.
 */
export const UPMADE_DEFAULT_CHAT_BOX_AGENT_ITEMS: readonly Readonly<UpmadeChatBoxAgentItem>[] = Object.freeze([
  Object.freeze<UpmadeChatBoxAgentItem>({ id: 'pink', label: 'chatBox.menu.agent.pink', color: '#FF6AB5', shape: 'squircle' }),
  Object.freeze<UpmadeChatBoxAgentItem>({ id: 'green', label: 'chatBox.menu.agent.green', color: '#4ADE80', shape: 'circle' }),
  Object.freeze<UpmadeChatBoxAgentItem>({ id: 'yellow', label: 'chatBox.menu.agent.yellow', color: '#FFD60A', shape: 'triangle' }),
]);

/**
 * An agent the chat box shows above itself, as a circle with a dot in its colour (or its face, with `shape`) that opens
 * up into a pill with its name.
 */
export interface UpmadeChatBoxAgent {
  /** The agent's ID. */
  id: string;
  /** The agent's name. */
  label: string;
  /** The agent's colour, any CSS colour, for its dot and the border of the selected agent. */
  color?: string;
  /** The agent's body: with it, the agent shows its face in its colour instead of the dot. */
  shape?: UpmadeAgentShape;
  /**
   * The agent is on its way out: its chip stays as it is but can't be picked or removed, until the agent is gone (in the
   * editor: once its cursor has flown back behind the chip).
   */
  isLeaving?: boolean;
}

/** Emitted by the editor (`chatReferencesChange`) whenever the references of the next prompt, shown as chips, change. */
export interface UpmadeChatChipsChangeEvent {
  /** All chips, in the order they are shown. */
  chips: UpmadeChatBoxChip[];
  /** Chips that were not there before. */
  added: UpmadeChatBoxChip[];
  /** Chips that are gone. */
  removed: UpmadeChatBoxChip[];
}

/**
 * An entry of the chat box's `@` menu: an agent the user can mention, or, with `children`, an entry that opens a level
 * of further entries, such as a group of agents.
 */
export interface UpmadeChatBoxAgentMentionItem {
  /** Unique, stable identifier, e.g. the agent's ID. */
  id: string;
  /** Text shown in the menu, e.g. the agent's name. */
  label: string;
  /**
   * The name of the agent the item stands for, where it differs from `label`: e.g. `'Pink 2'` for a new agent the menu
   * shows as "Pink", since an agent named "Pink" is on the board already.
   */
  mentionLabel?: string;
  /** Registered icon shown before the label, e.g. `'bot'`. */
  icon?: UpmadeIconName;
  /** Colour of the icon, any CSS colour. The theme's icon colour when omitted. */
  color?: string;
  /** The agent's body in the chat box's agent picker, as on the website's agents; `squircle` when omitted. */
  shape?: UpmadeAgentShape;
  /** Further words the query matches, not shown, e.g. a localized kind (`'Agent'`). */
  keywords?: string[];
  /**
   * The ID of the chip (`UpmadeChatBoxChip.id`) that stands for what the item mentions, e.g. an object's: closing that
   * chip in the chat box removes the item's mentions from the text too.
   */
  chipId?: string;
  /** Entries the item opens in place, sliding in as the next level of the menu; the item itself is not mentioned. */
  children?: UpmadeChatBoxAgentMentionItem[];
}

/** Emitted by the chat box when an entry of its `@` menu is picked: the entry, and the entry it was opened from. */
export interface UpmadeChatBoxAgentMentionSelectEvent {
  item: UpmadeChatBoxAgentMentionItem;
  /** The entry whose level showed `item`, e.g. a group of agents; `null` on the menu's first level. */
  parent: UpmadeChatBoxAgentMentionItem | null;
}

/**
 * Item of the chat box's "+" menu that switches the editor's `isSelectionReferenced`: while it is checked, every
 * selected object is a reference of the next prompt and gets a chip. Shown by default; the editor shows it checked
 * while `isSelectionReferenced` is on, and after switching it emits `isSelectionReferencedChange`, then
 * `chatBoxMenuItemSelect` with this item.
 */
export const UPMADE_CHAT_BOX_MENU_SELECTION_ITEM: Readonly<IUpmadeMenuItem> = Object.freeze({
  id: 'selection',
  label: 'chatBox.menu.selection',
  icon: 'mousePointer',
});

/**
 * The default agents (Pink, Green and Yellow) in their old menu-item form: the colour is `value`, the name the `label`
 * term. Kept for compatibility; the editor does not read it. It offers the items of its `chatBoxAgentItems`, by default
 * `UPMADE_DEFAULT_CHAT_BOX_AGENT_ITEMS`.
 * @deprecated Use `UPMADE_DEFAULT_CHAT_BOX_AGENT_ITEMS`, and the editor's `chatBoxAgentItems` to change the agents.
 */
export const UPMADE_CHAT_BOX_MENU_AGENT_ITEMS: readonly Readonly<IUpmadeMenuItem<string>>[] = Object.freeze([
  Object.freeze({ id: 'pink', label: 'chatBox.menu.agent.pink', icon: 'bot', iconColor: '#FF6AB5', value: '#FF6AB5' }),
  Object.freeze({ id: 'green', label: 'chatBox.menu.agent.green', icon: 'bot', iconColor: '#4ADE80', value: '#4ADE80' }),
  Object.freeze({ id: 'yellow', label: 'chatBox.menu.agent.yellow', icon: 'bot', iconColor: '#FFD60A', value: '#FFD60A' }),
]);

/**
 * Item of the chat box's "+" menu for a file. Shown by default after "Objects"; the editor does nothing of its own when
 * it is picked: it emits `chatBoxMenuItemSelect` with it, so the app can, e.g., let the user choose a file.
 */
export const UPMADE_CHAT_BOX_MENU_FILE_ITEM: Readonly<IUpmadeMenuItem> = Object.freeze({
  id: 'file',
  label: 'chatBox.menu.file',
  icon: 'file',
});

/**
 * Item of the chat box's "+" menu that mentions an agent. Shown by default after "File" while `@` mentions are on
 * (`chatContext.agentMentions`): picking it types `@` into the chat box, as if the user had, which opens its `@` menu.
 */
export const UPMADE_CHAT_BOX_MENU_MENTION_ITEM: Readonly<IUpmadeMenuItem> = Object.freeze({
  id: 'mention',
  label: 'chatBox.menu.mention',
  icon: 'atSign',
});

/**
 * Item of the chat box's "+" menu that adds a widget to the middle of the board and selects it. Shown by default after
 * "Mention": with one widget that can be inserted it is that widget, with several it opens their list, without any it
 * is hidden.
 */
export const UPMADE_CHAT_BOX_MENU_WIDGETS_ITEM: Readonly<IUpmadeMenuItem> = Object.freeze({
  id: 'widgets',
  label: 'toolbar.widgets',
  icon: 'layoutTemplate',
});

/** The default items of the chat box's "+" menu. Agents are added from the agents row above the chat box and its `@` menu. */
export const UPMADE_DEFAULT_CHAT_BOX_MENU_ITEMS: readonly Readonly<IUpmadeMenuItem>[] = Object.freeze([
  UPMADE_CHAT_BOX_MENU_SELECTION_ITEM,
  UPMADE_CHAT_BOX_MENU_FILE_ITEM,
  UPMADE_CHAT_BOX_MENU_MENTION_ITEM,
  UPMADE_CHAT_BOX_MENU_WIDGETS_ITEM,
]);
