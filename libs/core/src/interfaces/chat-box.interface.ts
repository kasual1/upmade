import type { UpmadeIconName } from '../classes/registries/icon-registry.class';

/**
 * Where a chat box chip came from.
 * - `selection`: a selected object. Rebuilt whenever the selection changes.
 * - `element`: an element picked inside a selected object. Replaces the object's `selection` chip.
 * - `api`: added with the editor's `addChatReferences()` or `setChatReferences()`. Stays until it is closed, removed or replaced.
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
