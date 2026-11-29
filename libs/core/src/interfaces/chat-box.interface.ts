import { UpmadeIconName } from '../classes/registries/icon-registry.class';
import type { UpmadeBaseObject } from '../classes/objects/base-object.class';
import type { UpmadeObjectElementInfo } from './object-element.interface';

/**
 * Where a chat box chip came from.
 * - `selection`: a selected object. Rebuilt whenever the selection changes.
 * - `element`: an element picked inside a selected object. Replaces the object's `selection` chip.
 * - `mention`: an object the user mentioned in the chat box. Cleared after the prompt is sent by default.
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
  /** Sources whose chips are removed after a prompt is sent. Defaults to `['mention']`. */
  clearOnSubmit?: UpmadeChatChipSource[];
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
