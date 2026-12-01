import type { IUpmadeMenuItem } from './menu-item.interface';
import { UpmadeIconName } from '../classes/registries/icon-registry.class';
import type { UpmadeBaseObject } from '../classes/objects/base-object.class';
import type { UpmadeObjectElementInfo } from './object-element.interface';

/**
 * Where a chat box chip came from.
 * - `selection`: a selected object. Rebuilt whenever the selection changes.
 * - `element`: an element picked inside a selected object. Replaces the object's `selection` chip.
 * - `api`: added with the editor's `addChatChips()`. Stays until it is closed or removed.
 * - `mention`: an object on the board the user mentioned with `@` in the chat box. Stays until it is closed or removed.
 */
export type UpmadeChatChipSource = 'selection' | 'element' | 'api' | 'mention';

/**
 * A chip shown above the chat box, naming what the next prompt refers to, such as the selected object
 * or an element picked inside it.
 *
 * The editor manages its chips: it adds them for the selection and for picked elements, and removes them
 * when they are closed. The `upmade-chat-box` component itself renders the array it is given and never
 * changes it. All texts are shown verbatim, they are not translated.
 */
export interface UpmadeChatBoxChip {
  /** Unique, stable identifier, e.g. the id of the referenced object. Used as render key. */
  id: string;
  /** Main text, shown bold, e.g. the referenced object's name. Shortened with an ellipsis first when space runs out, keeping its first letters. */
  label: string;
  /** A narrower part of the label, shown after `›`, e.g. the element picked inside the object. */
  detail?: string;
  /** Muted text shown after the label and detail, e.g. what the user can do next. */
  hint?: string;
  /** Registered icon shown before the label, e.g. `'cursor'`. No icon when omitted. */
  icon?: UpmadeIconName;
  /** The object the chip refers to. A chat session tells the model about it. Not shown. */
  objectId?: string;
  /** CSS selector of the element inside the object the chip refers to. A chat session tells the model about it. Not shown. */
  selector?: string;
  /** Where the chip came from. Set by the editor. */
  source?: UpmadeChatChipSource;
  /**
   * Makes this an agent chip: the ID of the agent the prompt is addressed to. The chat box does not interpret it; a chat
   * session leaves agent chips out of what the prompt refers to. The editor shows its own agent chip when an agent is
   * picked above the chat box or with `@`, and sending a prompt with it adds that agent to the board and runs the prompt
   * as it.
   */
  agentId?: string;
  /** Colour of the chip's icon, any CSS colour, e.g. an agent's colour. The theme's icon colour when omitted. */
  color?: string;
}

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
 * Configures the chips the editor shows above its chat box. Every option has a default. Which objects can become
 * chips at all is decided by `objectConfig.isReferenceable`.
 */
export interface UpmadeChatContextConfig {
  /**
   * Whether selected objects become chips when the editor starts, or when this value changes. The user turns this on
   * and off with "Objects" in the chat box's "+" menu (`UPMADE_CHAT_BOX_MENU_SELECTION_ITEM`). Defaults
   * to `false`.
   */
  fromSelection?: boolean;
  /**
   * Whether elements picked inside a selected object become chips, one per element, in place of the
   * object's chip, while selected objects become chips (`fromSelection`). A plain pick replaces the picked elements;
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

/** The shapes of the default agents (`UPMADE_CHAT_BOX_MENU_AGENT_ITEMS`), by their ids. */
export const UPMADE_CHAT_BOX_AGENT_SHAPES: Readonly<Record<string, UpmadeAgentShape>> = Object.freeze({
  pink: 'squircle',
  green: 'circle',
  yellow: 'triangle',
});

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

/** Emitted by the editor whenever its chat box chips change. */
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
 * Item of the chat box's "+" menu that turns chips for the selected objects on or off: while it is checked, every
 * selected object gets a chip (see `UpmadeChatContextConfig.fromSelection`, which sets whether it starts checked).
 * Shown by default; the editor shows it checked while the mode is on and emits `chatBoxMenuItemSelect` with this item
 * after switching the mode.
 */
export const UPMADE_CHAT_BOX_MENU_SELECTION_ITEM: Readonly<IUpmadeMenuItem> = Object.freeze({
  id: 'selection',
  label: 'chatBox.menu.selection',
  icon: 'mousePointer',
});

/**
 * The editor's default agents: one per agent, in the agent's colour (`value`), named by its `label` term. The chat box
 * offers them in its agent picker and its `@` menu; picking one makes the editor show an agent for it above the chat box
 * (ID `upmade-chat-box-agent-<color>`, named after the item), and sending a prompt to it adds that agent to the board
 * and, with a `chatSession`, runs the prompt as it.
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

/** The default items of the chat box's "+" menu. Agents are added from the agents row above the chat box and its `@` menu. */
export const UPMADE_DEFAULT_CHAT_BOX_MENU_ITEMS: readonly Readonly<IUpmadeMenuItem>[] = Object.freeze([
  UPMADE_CHAT_BOX_MENU_SELECTION_ITEM,
  UPMADE_CHAT_BOX_MENU_FILE_ITEM,
  UPMADE_CHAT_BOX_MENU_MENTION_ITEM,
]);
