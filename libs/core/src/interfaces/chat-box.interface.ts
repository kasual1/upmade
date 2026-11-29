import type { IUpmadeMenuItem } from './menu-item.interface';
import { UpmadeIconName } from '../classes/registries/icon-registry.class';
import type { UpmadeBaseObject } from '../classes/objects/base-object.class';
import type { UpmadeObjectElementInfo } from './object-element.interface';

/**
 * Where a chat box chip came from.
 * - `selection`: a selected object. Rebuilt whenever the selection changes.
 * - `element`: an element picked inside a selected object. Replaces the object's `selection` chip.
 * - `mention`: an object the user mentioned in the chat box. Follows the text: editing or deleting the `@Title`
 *   removes the chip, closing the chip removes the `@Title`. Cleared after the prompt is sent by default.
 * - `api`: added with the editor's `addChatChips()`. Stays until it is closed or removed.
 */
export type UpmadeChatChipSource = 'selection' | 'element' | 'mention' | 'api';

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
   * session leaves agent chips out of what the prompt refers to. The editor shows its own agent chip when an agent of the
   * "+" menu is picked, and sending a prompt with it adds that agent to the board and runs the prompt as it.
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
 * Configures the chips the editor shows above its chat box. Every option has a default, so the editor
 * shows a chip for each selected object without any configuration. Which objects can become chips at all
 * is decided by `objectConfig.isReferenceable`.
 */
export interface UpmadeChatContextConfig {
  /** Whether selected objects become chips. Defaults to `true`. */
  fromSelection?: boolean;
  /**
   * Whether elements picked inside a selected object become chips, one per element, in place of the
   * object's chip. A plain pick replaces the picked elements; with Cmd, Ctrl or Shift held, a pick adds the
   * element or removes it again. Picks are forgotten when the object is deselected. Defaults to `true`.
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
   * Sources whose chips are removed after a prompt is sent. Defaults to `['mention']`. Mention chips kept this way
   * no longer follow the text, which was sent; they stay until they are closed or a later prompt clears them.
   */
  clearOnSubmit?: UpmadeChatChipSource[];
  /**
   * Whether typing `@` in the chat box opens a menu of the objects on the board to mention, and whether the "+" menu
   * shows "Mention object". A mentioned object gets a chip, like a selected one. Defaults to `true`.
   */
  mentions?: boolean;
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

/** An entry of the chat box's `@` menu: something the user can mention, usually an object on the board. */
export interface UpmadeChatBoxMentionItem {
  /** Unique, stable identifier, e.g. the object's id. Mentions refer to their item by it. */
  id: string;
  /** Text shown in the menu and inserted after `@` when the item is picked, e.g. the object's title. */
  label: string;
  /** Registered icon shown before the label, e.g. the object's type icon. */
  icon?: UpmadeIconName;
  /** Colour of the icon, any CSS colour. The theme's icon colour when omitted. */
  color?: string;
  /** Further words the query matches, not shown, e.g. the localized type label (`'Shape'`). */
  keywords?: string[];
}

/** A mention in the chat box text: `@` followed by the label of the item it was picked from. */
export interface UpmadeChatBoxMention {
  /** The id of the mentioned item. */
  id: string;
  /** The label inserted after `@`, as it was when the item was picked. */
  label: string;
  /** Index of the `@` in the text. */
  start: number;
  /** Index just after the label. */
  end: number;
}

/**
 * Item of the chat box's "+" menu that starts a mention: it inserts `@` where the caret was (at the end of the text
 * when the box is collapsed, as focusing it always resumes there), after a space where needed, and opens the `@`
 * menu. Shown by default while the chat box offers mentions.
 */
export const UPMADE_CHAT_BOX_MENU_MENTION_ITEM: Readonly<IUpmadeMenuItem> = Object.freeze({
  id: 'mention',
  label: 'chatBox.menu.mention',
  icon: 'atSign',
});

/** Item of the chat box's "+" menu that adds an image. Shown by default; what it does is up to the app (`chatBoxMenuItemSelect`). */
export const UPMADE_CHAT_BOX_MENU_IMAGE_ITEM: Readonly<IUpmadeMenuItem> = Object.freeze({
  id: 'image',
  label: 'chatBox.menu.image',
  icon: 'image',
});

/**
 * Children of the chat box's "agent" menu item: one per agent, in the agent's colour (`value`). Picking one makes the
 * editor show an agent chip for it (ID `upmade-chat-box-agent-<color>`, named after the item); sending a prompt with the
 * chip adds that agent to the board and, with a `chatSession`, runs the prompt as it.
 */
export const UPMADE_CHAT_BOX_MENU_AGENT_ITEMS: readonly Readonly<IUpmadeMenuItem<string>>[] = Object.freeze([
  Object.freeze({ id: 'pink', label: 'chatBox.menu.agent.pink', icon: 'bot', iconColor: '#FF6AB5', value: '#FF6AB5' }),
  Object.freeze({ id: 'green', label: 'chatBox.menu.agent.green', icon: 'bot', iconColor: '#4ADE80', value: '#4ADE80' }),
  Object.freeze({ id: 'yellow', label: 'chatBox.menu.agent.yellow', icon: 'bot', iconColor: '#FFD60A', value: '#FFD60A' }),
]);

/**
 * Item of the chat box's "+" menu that adds an agent. Shown by default; it opens its children, one per agent (pink,
 * green, yellow). Picking one makes the editor show an agent chip in that colour (replacing an earlier agent chip),
 * then emit `chatBoxMenuItemSelect` with this item as `parent`. The agent joins the board once a prompt is sent with
 * the chip.
 */
export const UPMADE_CHAT_BOX_MENU_AGENT_ITEM: Readonly<IUpmadeMenuItem> = Object.freeze({
  id: 'agent',
  label: 'chatBox.menu.agent',
  icon: 'bot',
  children: UPMADE_CHAT_BOX_MENU_AGENT_ITEMS as IUpmadeMenuItem[],
});

/** The default items of the chat box's "+" menu. */
export const UPMADE_DEFAULT_CHAT_BOX_MENU_ITEMS: readonly Readonly<IUpmadeMenuItem>[] = Object.freeze([
  UPMADE_CHAT_BOX_MENU_MENTION_ITEM,
  UPMADE_CHAT_BOX_MENU_IMAGE_ITEM,
  UPMADE_CHAT_BOX_MENU_AGENT_ITEM,
]);
