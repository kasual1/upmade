---
sidebar_label: LLM Tools
displayed_sidebar: tutorialSidebar
title: "LLM Tools API Reference | Upmade for Angular"
description: "API reference for the LLM tools of UpmadeAgent: provider-neutral tool definitions, the canvas snapshot, helpers, and related types."
toc_max_heading_level: 2
---

# LLM Tools

Provider-neutral tool definitions and a canvas snapshot for LLMs. To connect the chat box to an LLM without writing the tool loop, use a [chat session](../advanced/ai-integration.md#connecting-the-chat-box). `tools()` and `observe()` are methods of an [`UpmadeAgent`](./agent.md).


## tools

Returns tool definitions for any LLM provider: `observe_canvas`, `inspect_elements`, and one tool per action. Hand `name`, `description`, and `inputSchema` to the model, and call `run(input, { signal })` with the model's input. Every call returns new tool objects. A tool keeps working when it is copied, as some tool runners do, and while the agent is not added, `run()` resolves with `reason: 'agent-removed'`.

```ts
tools(options?: UpmadeAgentToolsOptions): UpmadeAgentTool[]
```

| Option | Type | Description |
|--------|------|-------------|
| only | string[] | Only these tools, by name without `prefix`. Defaults to all tools. |
| prefix | string | Put in front of every tool name, for example `'upmade_'`, to avoid clashes with other tools. Defaults to `''`. |
| maxTextLength | number | Longest `text` that `create_shape`, `create_text`, or `type_text` may type. Longer input is rejected with `'invalid-input'`. Defaults to `2000`. |
| instant | boolean | Skips all animation in the actions of these tools: the changes appear at once. Placed objects still play the theme's appear animation. Defaults to `false`. |
| images | `boolean \| { urls?: boolean }` | Offers `create_image`, which places images drawn as SVG markup by the model. `{ urls: true }` also loads images from URLs that the model chooses, fetched by the user's browser. Defaults to `true`. |
| iframes | boolean | Offers `create_iframe`, `read_iframe`, and `update_iframe`, which place, read, and change widgets of model-written code. Defaults to `false`. |
| viewport | boolean | Offers `set_viewport` and `fit_viewport`, which pan and zoom the local user's view. Defaults to `true`. |

| Tool | Input | Runs |
|------|-------|------|
| observe_canvas | `scope?` (`'all'` or `'viewport'`), `objectIds?` | [`observe()`](#observe) |
| inspect_elements | `objectId`, `selector?`, `limit?` | `queryElements()` of the object |
| click | `target`, `count?` | [`click()`](./agent.md#click) |
| interact_with_element | `target` (`{ objectId, selector }`), `interaction` | [`interactWithElement()`](./agent.md#interactwithelement) |
| select | `objectIds`, `additive?` | [`select()`](./agent.md#select) |
| clear_selection | — | [`clearSelection()`](./agent.md#clearselection) |
| move_object | `objectId`, `to`, `align?` | [`moveObject()`](./agent.md#moveobject) |
| resize_object | `objectId`, `width?`, `height?`, `keepAspectRatio?`, `handle?` | [`resizeObject()`](./agent.md#resizeobject) |
| rotate_object | `objectId`, `angle`, `relative?` | [`rotateObject()`](./agent.md#rotateobject) |
| copy_objects | `objectIds`, `to?` | [`copyObjects()`](./agent.md#copyobjects) |
| group_objects | `objectIds` | [`groupObjects()`](./agent.md#groupobjects) |
| ungroup_objects | `objectIds` | [`ungroupObjects()`](./agent.md#ungroupobjects) |
| order_objects | `objectIds`, `order` | [`orderObjects()`](./agent.md#orderobjects) |
| create_shape | `x`, `y`, `width`, `height`, `shapeType?`, `text?`, `style?` | [`createShape()`](./agent.md#createshape) |
| create_text | `x`, `y`, `text`, `style?` | [`createText()`](./agent.md#createtext) |
| type_text | `objectId`, `text`, `mode?` | [`typeText()`](./agent.md#typetext) |
| draw_path | `points`, `style?` | [`drawPath()`](./agent.md#drawpath) |
| connect | `from`, `to`, `style?` | [`connect()`](./agent.md#connect) |
| set_style | `objectIds`, `style` | [`setStyle()`](./agent.md#setstyle) |
| delete_objects | `objectIds` | [`deleteObjects()`](./agent.md#deleteobjects) |
| undo | — | [`undo()`](./agent.md#undo) |
| redo | — | [`redo()`](./agent.md#redo) |
| create_image | `name?`, `x`, `y`, `width?`, `height?` (together; the image's own size, fitted into 300×300, when left out), `svg` (with `urls`, exactly one of `svg?` and `url?`) | [`addObject()`](./agent.md#addobject) with an `UpmadeImage` of the SVG markup or, with `images: { urls: true }`, of the URL |
| create_iframe | `name`, `x`, `y`, `width`, `height`, `html`, `css?`, `script?` | [`addObject()`](./agent.md#addobject) with an `UpmadeIframeObject` sandboxed to scripts only, with `MODEL_IFRAME_CONTENT_SECURITY_POLICY`, which blocks network access |
| read_iframe | `objectId` | — |
| update_iframe | `objectId`, `name?`, `html?`, `css?`, `script?`, `edits?` | [`updateIframe()`](./agent.md#updateiframe) |
| set_viewport | `x?`, `y?` (together), `zoom?` or `zoomBy?` | The engine's viewport |
| fit_viewport | `objectIds?` (all objects when left out), `maxZoom?` (default `1`) | The engine's viewport |

`addObject()` has no tool of its own, because it needs an object that the app builds; `create_image` and `create_iframe` place the objects they build with it. A target (`target`, `to`) is one object in the schema: a point `{ x, y }` or a point on an object `{ objectId, anchor?, offset? }`, where `objectId` wins. The `click` tool clicks on the canvas only; models use widgets with `interact_with_element`, whose `interaction` is one object in the schema with a `type` and the fields of that type. Colors are CSS color strings.

`inspect_elements` lists the elements inside a widget (an object whose content has elements, such as an iframe object), so the model can find the selectors to use with `interact_with_element`. Without a `selector`, it lists the elements a user can interact with: buttons, links, form fields, elements with an interactive ARIA role, and elements that show a pointer cursor. It resolves with the `elements` as [`UpmadeCanvasElement`](#upmadecanvaselement) objects, at most `limit` (default 50, at most 200), and `truncated: true` when more matched. Both tools are offered to agents and to chat sessions that work as the user.

`run()` works as follows:

- It accepts the input as an object or as a JSON string, as some providers send it. `null` counts as a missing field. Unknown fields, missing required fields, and invalid values resolve with `reason: 'invalid-input'` and a `message` that names the field.
- An action tool runs [`perform()`](./agent.md#perform) with the `signal` of the context. Calls that run in parallel queue up in call order, and `observe_canvas` waits until the queued actions of the agent are done, so its snapshot shows their result.
- An action tool resolves with a [`UpmadeAgentToolResult`](#upmadeagenttoolresult) as JSON. On success, it has the `objectIds` of the action and, except for `click`, `select`, `clear_selection`, and `delete_objects`, the `objects` that were created or changed (up to 10). On failure, it has the `reason`, the `objectIds` that caused it, and a `hint` from [`AGENT_TOOL_REASON_HINTS`](#agent_tool_reason_hints). Inside [`task()`](./agent.md#task), refusals are reported the same way instead of being thrown.
- `read_iframe` and `update_iframe` only work on widgets that `create_iframe` placed: iframes sandboxed to scripts only, with the content security policy of model-written code. Other iframes of your app resolve with `'not-allowed'`, so a model never puts code into an iframe that runs with more rights. `read_iframe` resolves with the widget's `name`, `html`, `css`, and `script`. `edits` of `update_iframe` are find-and-replace changes `{ part, find, replace }`, applied in order; each `find` must occur exactly once in its part, otherwise the call resolves with `'invalid-input'` and a `message` that says why.
- `set_viewport` and `fit_viewport` move only the view of the local user, never objects, and never the view of collaborators. They wait until the queued actions of the agent are done, so they can show what the same reply created, and resolve with `{ completed: true, viewport }`, the visible area as `observe_canvas` reports it. The zoom is clamped to the allowed range.
- `observe_canvas` resolves with a [`UpmadeCanvasSnapshot`](#upmadecanvassnapshot) as JSON. It uses the defaults of `observe()`; `maxTextLength` of `tools()` does not change them.
- It never rejects for mistakes of the model, only for unexpected errors.

`create_iframe` and `create_image` also have [`begin()`](#upmadeagenttool), which a runner that streams tool calls, such as a [chat session](../advanced/ai-integration.md#streaming), calls while the model writes a call. They place a loading placeholder as soon as the position and size are written, `create_image` only with a `width` and `height`, and fill it in when the call finishes. Their schemas list the position and size before the content, because models write the fields in the order of the schema. Runners that don't stream tool calls only call `run()`.

## observe

Returns what the agent sees of the canvas: the visible area, the user's selection, the agent's cursor and selection, and the objects, back to front, with their geometry, text, connections, style, and creator. Coordinates are world units, rounded to one decimal. Image data, iframe content, the points of strokes, and hidden objects are left out. Rejects while the agent is not added and while no workspace is loaded.

```ts
observe(options?: UpmadeObserveOptions): Promise<UpmadeCanvasSnapshot>
```

| Option | Type | Description |
|--------|------|-------------|
| scope | `'all'` \| `'viewport'` | `'viewport'` keeps only the objects in the visible area. Defaults to `'all'`. |
| objectIds | string[] | Only these objects and the children of these groups. |
| maxObjects | number | At most this many objects. Selected objects are kept first, then visible ones, then the ones nearest to the center of the viewport, and children only with their group. `truncated` is `true` when objects were left out. Defaults to `100`. |
| maxTextLength | number | Longer texts are cut and end with "…". Defaults to `300`. |

`busy` marks the objects whose actions would be refused: `'user'` when the user has the object selected or is editing it, `'collaborator'` when a collaborator is working on it, and `'agent'` when another agent, also one of a collaborator, has it selected or is working on it.

```ts
const snapshot = await agent.observe({ scope: 'viewport', maxObjects: 50 });

for (const object of snapshot.objects) {
  console.log(object.id, object.type, object.text ?? '', object.busy ?? 'free');
}
```

## formatAgentToolResult

Formats a result as the JSON string that the tools return. Use it in your own tools to answer the same way as the tools of the agent.

```ts
formatAgentToolResult(result: UpmadeAgentToolResult): string
```

## parsePartialJson

Reads JSON text that may stop anywhere, such as the input of a tool call while the model writes it. Open objects and arrays are closed, and values that the text has not finished are left out: a string without its closing quote, a number that may go on, a half-written literal, and a key without its value. Returns `undefined` when the text holds no value yet or is not the start of valid JSON. Use it in the `update()` of a [begun tool call](#upmadeagenttool).

```ts
parsePartialJson(text: string): unknown
```

```ts
import { parsePartialJson } from '@upmade/angular-editor';

parsePartialJson('{"x":10,"y":2'); // { x: 10 }
parsePartialJson('{"x":10,"y":2,'); // { x: 10, y: 2 }
```

## AGENT_TOOL_REASON_HINTS

What a model should do about each failure reason, as used for the `hint` of tool results.

```ts
const AGENT_TOOL_REASON_HINTS: Record<UpmadeAgenticActionFailureReason | 'invalid-input', string>;
```

```ts
import { AGENT_TOOL_REASON_HINTS, formatAgentToolResult } from '@upmade/angular-editor';

const result = await agent.addObject(page);
const json = formatAgentToolResult(result.reason ? { ...result, hint: AGENT_TOOL_REASON_HINTS[result.reason] } : result);
```

---

## Related Types

### UpmadeAgentTool

A tool definition returned by [`tools()`](#tools). Anthropic calls the schema `input_schema`, OpenAI calls it `parameters`.

```ts
interface UpmadeAgentTool {
  name: string;
  description: string;
  inputSchema: UpmadeAgentToolSchema;
  /** Runs the tool with the model's input (an object or a JSON string) and resolves with a JSON result. */
  run: (input: unknown, context?: UpmadeAgentToolContext) => Promise<string>;
  /** Optional: begins a call while the model is still writing its input. */
  begin?: (context: UpmadeAgentToolContext) => UpmadeAgentToolCall;
}

interface UpmadeAgentToolContext {
  /** Stops the action like the `signal` of an action. */
  signal?: AbortSignal | null;
  /** The ID of the tool call being run, when the runner has one. A chat session always passes it. */
  toolCallId?: string;
}

interface UpmadeAgentToolCall {
  /** More input arrived: the input's JSON text written so far. */
  update(inputText: string): void;
  /** The input is complete: finishes the call and resolves with its result, exactly like `run()`. */
  finish(input: unknown): Promise<string>;
  /** The call won't run: undoes whatever the call began. A promise makes the runner wait until that is done. */
  cancel(): void | Promise<void>;
}
```

`begin()` is optional. A runner that streams tool calls, such as a [chat session](../advanced/ai-integration.md#streaming), calls it when the model starts a call and gets an `UpmadeAgentToolCall`. It passes the input written so far to `update()` as the input streams, then either calls `finish()` with the complete input instead of `run()`, or `cancel()` when the call won't run, for example because it was dropped or the prompt was stopped. A begun call is finished or cancelled exactly once. Runners that don't stream tool calls only call `run()`. `create_iframe` and `create_image` use `begin()` to show a loading placeholder while the model writes, and [`parsePartialJson()`](#parsepartialjson) reads the input written so far.

### UpmadeAgentToolSchema

The JSON Schema of a tool's input. It uses only keywords that the major LLM providers accept: no `anyOf`, `const`, `$ref`, or minimum and maximum values. It is a type alias, not an interface, so that it fits SDK types that index schemas by string. The schemas are made for standard tool use, not for strict modes, so send the tools without strict mode: leave `strict` off with Anthropic and in OpenAI's Chat Completions API, and set `strict: false` in OpenAI's Responses API and Agents SDK.

```ts
type UpmadeAgentToolSchema = {
  type: 'object';
  description?: string;
  properties: Record<string, object>;
  required?: string[];
  additionalProperties?: false;
};
```

### UpmadeAgentToolsOptions

Options of [`tools()`](#tools).

```ts
interface UpmadeAgentToolsOptions {
  /** Only these tools (names without prefix), e.g. ['observe_canvas', 'create_shape']. */
  only?: string[];
  /** Prefix for every tool name, e.g. 'upmade_'. */
  prefix?: string;
  /** Longest text an action may type. Defaults to 2000 characters. */
  maxTextLength?: number;
}
```

### UpmadeAgentToolResult

What the `run()` of an action tool resolves with, as JSON. `formatAgentToolResult()` formats it.

```ts
interface UpmadeAgentToolResult {
  completed: boolean;
  /** Why the action did not complete; 'invalid-input' when the input was rejected. */
  reason?: UpmadeAgenticActionFailureReason | 'invalid-input';
  objectIds?: string[];
  /** What was wrong with the input, or why an element refused an interaction. */
  message?: string;
  /** What to do about the failure. */
  hint?: string;
  /** Snapshots of the objects the action created or changed. */
  objects?: UpmadeCanvasObject[];
  /** The element an interaction acted on, as it is afterwards (interact_with_element). */
  element?: UpmadeCanvasElement;
  /** The elements inside an object (inspect_elements). */
  elements?: UpmadeCanvasElement[];
  /** Whether more elements matched than were returned. */
  truncated?: boolean;
}
```

### UpmadeCanvasElement

An element inside an object's content as `inspect_elements` and `interact_with_element` describe it to models. Its strings come from the content, which may be untrusted.

```ts
interface UpmadeCanvasElement {
  /** CSS selector of the element; pass it to interact_with_element. */
  selector: string;
  tagName: string;
  /** The element's text, truncated to 200 characters. */
  text?: string;
  classList?: string[];
  /** Descriptive attributes such as role, aria-*, type, placeholder, or title. */
  attributes?: Record<string, string>;
  /** State such as disabled, checked, or focused. */
  state?: UpmadeObjectElementState;
  /** The value of a form field; never of password fields. */
  value?: string;
  /** Whether part of the element can be seen. */
  visible?: boolean;
}
```

### UpmadeObserveOptions

Options of [`observe()`](#observe).

```ts
interface UpmadeObserveOptions {
  /** 'all' (default) or only objects in the viewport. */
  scope?: 'all' | 'viewport';
  /** Only these objects (and their group children). */
  objectIds?: string[];
  /** At most this many objects (default 100); selected and visible objects are kept first. */
  maxObjects?: number;
  /** Longer texts are cut with "…" (default 300 characters). */
  maxTextLength?: number;
}
```

### UpmadeCanvasSnapshot

Returned by [`observe()`](#observe) and by the `observe_canvas` tool.

```ts
interface UpmadeCanvasSnapshot {
  /** The visible part of the canvas in world coordinates. */
  viewport: { x: number; y: number; width: number; height: number; scale: number };
  theme: string;
  /** Objects the user has selected. */
  userSelection: string[];
  agent: { id: string; position: UpmadePoint | null; selection: string[] };
  /** Back to front. */
  objects: UpmadeCanvasObject[];
  /** Number of objects that matched, before `maxObjects`. */
  totalObjects: number;
  /** true when objects were left out because of `maxObjects`. */
  truncated?: true;
}
```

### UpmadeCanvasObject

One object of a snapshot. Coordinates are world units, and the box is the box of the unrotated object. Colors are resolved for the current theme.

```ts
interface UpmadeCanvasObject {
  id: string;
  type: 'shape' | 'text' | 'path' | 'line' | 'image' | 'iframe' | 'group' | 'custom' | 'object';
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
  /** Someone else is working on the object; actions on it will be refused. */
  busy?: 'user' | 'collaborator' | 'agent';
  /** Who created it: an agent ID, a user ID, or omitted. */
  createdBy?: string;
}
```
