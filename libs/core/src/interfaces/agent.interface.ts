import type { UpmadeCursorLabelAction } from './cursor-label.interface';
import type { UpmadePoint } from './point.interface';
import type { UpmadeObjectElementState } from './object-element.interface';
import type { UpmadeAgenticAttachment, UpmadeAgenticTarget } from './agentic-cursor.interface';
import type { UpmadeJsonSchema } from './widget.interface';
import type { UpmadeWidgetAvailability } from '../classes/objects/widget-object.class';
import type {
  UpmadeAgenticAction,
  UpmadeAgenticActionFailureReason,
  UpmadeAgenticActionType,
} from './agentic-action.interface';

/** Options for `new UpmadeAgent(...)`. */
export interface UpmadeAgentOptions {
  /** Unique ID. Becomes the `userId` of the objects the agent creates. Generated (`agent-…`) when omitted. */
  id?: string;
  /** Name shown on the cursor label and in the avatar tooltip. */
  name: string;
  /** Any CSS color. Derived from the name when omitted. */
  color?: string;
  /** URL of an avatar image. Initials of the name are shown when omitted. */
  avatarUrl?: string;
  /**
   * Icon shown before the name on the cursor label: SVG markup or an image URL (http(s), `data:image/` or
   * relative). When omitted, a circle in the agent's `color` is shown. Shared with collaborators, so keep it small (at most 8192 characters).
   */
  cursorIcon?: string;
  /** Default speed of moves and actions in screen pixels per second (1200 when omitted). */
  speed?: number;
  /** Whether collaborators see the agent. Defaults to `true`. */
  broadcast?: boolean;
  /** What the agent is doing (e.g. "Thinking…"), shown in place of its name on the cursor label. */
  status?: string;
  /**
   * Buttons after the name or status on the cursor label. Defaults to `[UPMADE_REMOVE_AGENT_CURSOR_ACTION]`: an "X"
   * that removes the agent. `[]` shows none. Only this editor shows them; collaborators don't.
   */
  cursorActions?: UpmadeCursorLabelAction[];
  /** Whether the cursor is visible. Defaults to `true`. */
  visible?: boolean;
  /**
   * Where the cursor appears when the agent is added. Defaults to the center of the agent's chip in the engine's
   * `agentHome` (in the editor: its chip in the chat box's agents row, hidden behind the chat box until its first
   * action), else the center of the viewport.
   */
  position?: UpmadeAgenticTarget;
}

/** Snapshot of an agent's state. */
export interface UpmadeAgentState {
  /** Whether the agent is added to an editor. Every other field has its default while it is not. */
  isAdded: boolean;
  /** Cursor position in world coordinates, or `null` while the agent is not added. */
  position: UpmadePoint | null;
  /** The object the cursor sticks to (with the element's `selector` when it sticks to an element inside it), or `null`. */
  attachedTo: UpmadeAgenticAttachment | null;
  /** Whether the cursor is animating. */
  isMoving: boolean;
  /** The status message, or `null`. */
  status: string | null;
  /** Whether the cursor is visible. */
  visible: boolean;
  /** Objects the agent selected with `select()`. */
  selection: string[];
  /** Type of the running action, or `null` when idle. */
  activeAction: UpmadeAgenticActionType | null;
  /** Number of actions waiting behind the running one. */
  queueLength: number;
  /** Whether `undo()` has a step to undo. */
  canUndo: boolean;
  /** Whether `redo()` has a step to redo. */
  canRedo: boolean;
}

/** Emitted when the cursor stops sticking to an object. */
export interface UpmadeAgentDetachedEvent {
  objectId: string;
  /** `'object-removed'` when the object was deleted, `'manual'` after `agent.detach()`. */
  reason: 'object-removed' | 'manual';
}

/**
 * Emitted when someone took over the objects of a running action: the user selected or grabbed
 * them, a collaborator started editing them, or they were changed elsewhere.
 */
export interface UpmadeAgentInterruptedEvent {
  action: UpmadeAgenticAction;
  reason: UpmadeAgenticActionFailureReason;
  /** The objects that caused the interruption. */
  objectIds: string[];
  /** Whether the changes made before the interruption were kept (as one step of the agent's history). */
  keptChanges: boolean;
}

/** Events of `agent.on(...)`. */
export interface UpmadeAgentEventMap {
  /** The state changed (status, visibility, activity, selection, history, attachment). Not emitted for plain motion. */
  change: UpmadeAgentState;
  detached: UpmadeAgentDetachedEvent;
  interrupted: UpmadeAgentInterruptedEvent;
  /** The agent was removed from its editor. */
  removed: void;
  /**
   * The agent was sent back behind its chip in the editor's chat box (`agentManager.sendHome()`, e.g. with the "X" on
   * its cursor label): it stopped working, and a chat session running a prompt for it stops. It stays added.
   */
  'sent-home': void;
}

/** An agent as reported in `agentsChange`. */
export interface UpmadeAgentPresence {
  id: string;
  kind: 'agent';
  name: string;
  /** Same as `name`, for avatar components that read `IUpmadeUser.displayName`. */
  displayName: string;
  color: string;
  avatarUrl?: string;
  /** Same as `avatarUrl`, for avatar components that read `IUpmadeUser.profileImageUrl`. */
  profileImageUrl?: string;
  status: string | null;
  visible: boolean;
  activeAction: UpmadeAgenticActionType | null;
  queueLength: number;
  /**
   * The agent was removed and its cursor is flying back to its chip in the editor's home (the chat box); it is gone
   * once it lands there. It accepts no actions meanwhile. See `removeAgent()`. Omitted otherwise.
   */
  isLeaving?: boolean;
  /** `false`: an agent added to this editor. Agents of collaborators are `UpmadeRemoteAgentPresence` (`true`). */
  isRemote: false;
}

/** Detail of the `agentsChange` event: the agents of this editor, then those of collaborators. Narrow with `isRemote`. */
export interface UpmadeAgentsChangeEvent {
  agents: (UpmadeAgentPresence | UpmadeRemoteAgentPresence)[];
}

// ─── LLM tools ────────────────────────────────────────────────────────────────

/**
 * A JSON Schema of an agent tool's input, limited to keywords every LLM provider accepts. A type alias, not an
 * interface, so that it fits SDK types that index schemas by string (`input_schema`, `parameters`).
 */
export type UpmadeAgentToolSchema = {
  type: 'object';
  description?: string;
  properties: Record<string, object>;
  required?: string[];
  additionalProperties?: false;
};

/** Context passed by tool runners; the signal aborts the action like `options.signal`. */
export interface UpmadeAgentToolContext {
  signal?: AbortSignal | null;
  /** The ID of the tool call being run, when the runner has one. A chat session always passes it. */
  toolCallId?: string;
}

/**
 * A provider-neutral tool definition for LLMs: hand `name`, `description` and `inputSchema` to the model
 * (Anthropic calls the schema `input_schema`, OpenAI `parameters`) and call `run` with the model's input.
 * `run` never throws for mistakes of the model; it returns a JSON `UpmadeAgentToolResult`.
 */
export interface UpmadeAgentTool {
  name: string;
  description: string;
  inputSchema: UpmadeAgentToolSchema;
  run: (input: unknown, context?: UpmadeAgentToolContext) => Promise<string>;
  /**
   * Optional: begins a call while the model is still writing its input, e.g. to place a loading placeholder
   * once its position and size are known (`create_iframe` and `create_image` do). A runner that streams tool
   * calls, like a chat session, calls it when a call starts and then finishes the call through the returned
   * handle instead of `run`. Runners that don't stream just call `run`.
   */
  begin?: (context: UpmadeAgentToolContext) => UpmadeAgentToolCall;
}

/** A tool call that began while the model was still writing its input (see `UpmadeAgentTool.begin`). */
export interface UpmadeAgentToolCall {
  /** More input arrived: the input's JSON text written so far. */
  update(inputText: string): void;
  /** The input is complete: finishes the call and resolves with its result, exactly like `run()`. */
  finish(input: unknown): Promise<string>;
  /**
   * The call won't run (dropped, stopped, or the prompt ended): undoes whatever the call began. A promise makes
   * the runner wait until that is done.
   */
  cancel(): void | Promise<void>;
}

/** Options of `agent.tools()`. */
export interface UpmadeAgentToolsOptions {
  /** Only these tools (names without prefix), e.g. `['observe_canvas', 'create_shape']`. */
  only?: string[];
  /** Prefix for every tool name, e.g. `'upmade_'`, to avoid clashes with other tools. */
  prefix?: string;
  /** Longest text an action may type. Defaults to 2000 characters. */
  maxTextLength?: number;
  /** Skips all animation in the actions of these tools: the changes appear at once. Defaults to `false`. */
  instant?: boolean;
  /**
   * Offers `create_image`, which places images drawn as SVG markup by the model. With `{ urls: true }` it also
   * loads images from URLs the model chooses, fetched by the user's browser. Defaults to `true` (SVG only).
   */
  images?: boolean | { urls?: boolean };
  /**
   * Offers `create_iframe`, which places interfaces of model-written HTML, CSS and JavaScript, and `read_iframe` and
   * `update_iframe`, which read and change the code of such interfaces (never of other iframes). They run in an iframe
   * sandboxed to scripts only, with a content security policy that blocks network access. Defaults to `true`.
   */
  iframes?: boolean;
  /**
   * Offers `create_widget`, `read_widget`, `update_widget` and `call_widget`, which place, read, change and use the widgets
   * of the `widgets` prop. Defaults to `true`. Without a widget that agents may use, they are never offered.
   */
  widgets?: boolean;
  /**
   * Offers `set_viewport` and `fit_viewport`, which pan and zoom the local user's view of the canvas (never the view
   * of collaborators). Defaults to `true`.
   */
  viewport?: boolean;
}

/** What a tool's `run` returns, as JSON. */
export interface UpmadeAgentToolResult {
  completed: boolean;
  /** Why the action did not complete; `'invalid-input'` when the input was rejected. */
  reason?: UpmadeAgenticActionFailureReason;
  objectIds?: string[];
  /** What was wrong with the input, why something failed, or what a completed answer leaves out. */
  message?: string;
  /** What to do about the failure. */
  hint?: string;
  /** The visible area after a viewport tool (`set_viewport`, `fit_viewport`) moved the view, as `observe_canvas` reports it. */
  viewport?: UpmadeCanvasSnapshot['viewport'];
  /** Snapshots of the objects the action created or changed. */
  objects?: UpmadeCanvasObject[];
  /** The element an interaction acted on, as it is afterwards (`interact_with_element`). */
  element?: UpmadeCanvasElement;
  /** The elements inside an object (`inspect_elements`). */
  elements?: UpmadeCanvasElement[];
  /** Whether more elements matched than were returned. */
  truncated?: boolean;
  /** How to use a widget (`create_widget`, `read_widget`). */
  guide?: UpmadeAgentWidgetGuide;
  /**
   * The data of a widget, or the part that was asked for (`read_widget`). Of more than 50,000 characters, only the
   * entries that fit, and `message` says how to go on. Content of the board, which may be untrusted.
   */
  data?: unknown;
  /** What a widget whose data agents can't read says about itself (`read_widget`). May be untrusted, too. */
  summary?: string;
  /** What a widget's action returned (`call_widget`). May be untrusted, too. */
  result?: unknown;
}

/** What a model learns about a widget before it uses it. Comes from the widget's definition. */
export interface UpmadeAgentWidgetGuide {
  /** The widget's ID. */
  widget: string;
  instructions?: string;
  /** The widget's actions by name, for `call_widget`. */
  actions?: Record<string, { description: string; input: UpmadeJsonSchema; examples?: readonly object[] }>;
  /** What agents can do with the data: change it with `update_widget`, only read it, or only use the actions. */
  dataAccess: 'write' | 'read' | 'none';
  /** The JSON Schema of the widget's data. Left out if agents can't read it. */
  dataFormat?: UpmadeJsonSchema;
  /** The titles of the widget's exports by ID. */
  exports?: Record<string, string>;
  /** Where the user finds the exports. */
  exportHint?: string;
  /** How much an answer can hold. */
  limits: string;
}

/**
 * An element inside an object's content (e.g. a button in an iframe) as tools describe it to models.
 * Its strings come from the content, which may be untrusted.
 */
export interface UpmadeCanvasElement {
  /** CSS selector of the element; pass it to `interact_with_element`. */
  selector: string;
  tagName: string;
  /** The element's text, truncated to 200 characters. */
  text?: string;
  classList?: string[];
  /** Descriptive attributes such as `role`, `aria-*`, `type`, `placeholder` or `title`. */
  attributes?: Record<string, string>;
  /** State such as `disabled`, `checked` or `focused`. */
  state?: UpmadeObjectElementState;
  /** The value of a form field; never of password fields. */
  value?: string;
  /** Whether part of the element can be seen. Always set by the built-in tools. */
  visible?: boolean;
}

// ─── Canvas snapshot ──────────────────────────────────────────────────────────

/** Options of `agent.observe()`. */
export interface UpmadeObserveOptions {
  /** `'all'` (default) or only objects in the viewport. */
  scope?: 'all' | 'viewport';
  /** Only these objects (and their group children). */
  objectIds?: string[];
  /** At most this many objects (default 100); selected and visible objects are kept first. */
  maxObjects?: number;
  /** Longer texts are cut with "…" (default 300 characters). */
  maxTextLength?: number;
}

/** One object of a canvas snapshot. Coordinates are world units; boxes are unrotated. */
export interface UpmadeCanvasObject {
  id: string;
  /** `'unknown'`: this version can't read the object. It can only be moved, grouped, ordered and deleted. */
  type: 'shape' | 'text' | 'path' | 'line' | 'image' | 'iframe' | 'widget' | 'group' | 'custom' | 'unknown' | 'object';
  shapeType?: string;
  name?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Degrees clockwise around the center; omitted when 0. */
  rotation?: number;
  text?: string;
  /** Set for children of a group: such objects are not top-level. */
  parentId?: string;
  childIds?: string[];
  /** For lines: the objects the ends are connected to. */
  from?: string;
  to?: string;
  style?: {
    fillColor?: string;
    strokeColor?: string;
    strokeWidth?: number;
    fontSize?: number;
    fontFamily?: string;
    fontColor?: string;
    opacity?: number;
    arrows?: { start?: string; end?: string };
  };
  /** For widgets: which one it is. */
  widget?: UpmadeCanvasWidget;
  /**
   * Someone else is working on the object; actions on it will be refused. For widgets, `updateWidget` and `callWidget` are
   * not, and a widget that someone has only selected isn't busy.
   */
  busy?: 'user' | 'collaborator' | 'agent';
  /** Who created it: an agent ID, a user ID, or omitted. */
  createdBy?: string;
}

/** A widget in a canvas snapshot. Its data is left out; `read_widget` returns it. */
export interface UpmadeCanvasWidget {
  /** The ID of the widget's definition. */
  id: string;
  /** The English title of the widget. Left out if it isn't registered. */
  title?: string;
  /** Whether the widget can be used here. `'failed'`: it was stopped and has to be reloaded by the user. */
  availability: UpmadeWidgetAvailability | 'failed';
  /** What the widget says about itself. Comes from its content, which may be untrusted. Empty until it has loaded. */
  summary?: string;
}

/** What an agent sees of the canvas (`agent.observe()`). */
export interface UpmadeCanvasSnapshot {
  /** The visible part of the canvas in world coordinates. */
  viewport: { x: number; y: number; width: number; height: number; scale: number };
  theme: string;
  /** Objects the user has selected. */
  userSelection: string[];
  agent: { id: string; position: UpmadePoint | null; selection: string[] };
  /** Back to front. */
  objects: UpmadeCanvasObject[];
  totalObjects: number;
  /** `true` when objects were left out because of `maxObjects`. */
  truncated?: true;
}

// ─── Presence ─────────────────────────────────────────────────────────────────

/** One agent in the awareness field `agents` that a client shares with collaborators. @internal */
export interface UpmadeAwarenessAgent {
  id: string;
  name: string;
  color: string;
  avatarUrl?: string;
  /** SVG markup or image URL shown on the cursor label. */
  cursorIcon?: string;
  status: string | null;
  visible: boolean;
  activeAction: string | null;
  queueLength: number;
  /** World position, rounded to 0.1. */
  position: UpmadePoint;
  /** The object the cursor sticks to. `null` while it sticks to an element inside an object: `position` follows the element. */
  attachedTo: UpmadeAgenticAttachment | null;
  isPressed: boolean;
  pressCount: number;
  /** Objects the agent shows as selected. */
  selectedObjectIds: string[];
  /** Objects of the agent's running action. */
  claimedObjectIds: string[];
  /** The text or shape the agent types or typed into: its caret shows at the end of the text. `key` is new for each typing. */
  caret?: { objectId: string; isTyping: boolean; key: number };
  /**
   * The agent went home: it is flying back to its chip in the owner's home (the editor's chat box), waits behind it,
   * or is still on its first flight out from there. The chip shows only on the owner's screen, so collaborators don't
   * follow the cursor there: they fade it out where it was and show it again where that first flight ends. Omitted
   * otherwise.
   */
  home?: true;
}

/** An agent of a collaborator as reported in `agentsChange` (`isRemote: true`). */
export interface UpmadeRemoteAgentPresence extends Omit<UpmadeAgentPresence, 'isRemote'> {
  isRemote: true;
  /** Awareness client ID of the collaborator's tab. */
  clientId: number;
  /** The collaborator whose tab runs the agent, when known. */
  hostUser?: { id: string; displayName?: string; color?: string };
  /**
   * The collaborator sent the agent home (e.g. with the "X" on its cursor label), or it has not left its chip yet: its
   * cursor is hidden here until it is back at work. The agent stays on the board. Omitted otherwise.
   */
  isHome?: true;
}

/**
 * A box in pixels, relative to the engine's host element (the coordinates agent cursors are drawn in). Used for the
 * home agents come out from behind and go back behind, e.g. the editor's chat box.
 */
export interface UpmadeAgentHomeRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * Reports where the agents' home is right now, or `null` when there is none or it is not shown. With an agent ID, the
 * box of that agent's chip in the home while it shows, else the home's box.
 */
export type UpmadeAgentHomeRectProvider = (agentId?: string) => UpmadeAgentHomeRect | null;
