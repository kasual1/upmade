/** A button after the name or status on a cursor label, e.g. the "X" that removes an agent. */
export interface UpmadeCursorLabelAction {
  /** Identifies the button in `cursorLabelAction` events. */
  id: string;
  /** A registered icon name (e.g. `'x'`), SVG markup or an image URL. */
  icon: string;
  /** Tooltip and accessible name. */
  label?: string;
  /**
   * Called when the button is clicked, before the engine emits `cursorLabelAction`. Without it, the built-in
   * `'remove'` action of an agent sends the agent back behind its chip in the editor's chat box (removing it there
   * takes the chip's remove button), or removes it when the engine has no `agentHome`.
   */
  onClick?: (event: UpmadeCursorLabelActionEvent) => void;
}

/** Detail of the `cursorLabelAction` event: a button on a cursor label was clicked. */
export interface UpmadeCursorLabelActionEvent {
  /** `id` of the clicked action. */
  actionId: string;
  /** Whose cursor it is. */
  cursorKind: 'agent' | 'user';
  /** The agent's ID, for an agent's cursor. */
  agentId?: string;
  /** The user's ID, for a collaborator's cursor. */
  userId?: string;
  /** Awareness client ID of the collaborator, for a collaborator's cursor. */
  clientId?: number;
  /** Client rect of the clicked button, e.g. for anchoring a popover. */
  anchorRect: DOMRect;
}

/** Detail of the `cursorLabelClick` event: the label of an agent's cursor was clicked (not one of its buttons). */
export interface UpmadeCursorLabelClickEvent {
  /** Whose cursor it is. */
  cursorKind: 'agent';
  /** The agent's ID. */
  agentId: string;
}

/**
 * The built-in action of agents: an "X" that sends the agent back behind its chip in the editor's chat box, where it
 * stops working and waits for its next prompt, or removes it when the engine has no `agentHome`. Agents show it by default.
 */
export const UPMADE_REMOVE_AGENT_CURSOR_ACTION: Readonly<UpmadeCursorLabelAction> = Object.freeze({
  id: 'remove',
  icon: 'x',
  label: 'Send agent back',
});
