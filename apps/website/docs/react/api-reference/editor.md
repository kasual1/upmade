---
sidebar_label: Editor
displayed_sidebar: tutorialSidebar
title: "Editor API Reference | Upmade for React"
description: "Complete API reference for the Upmade editor component: props, methods, and events available in React."
toc_max_heading_level: 2
---

# Editor

The `<UpmadeEditor>` is the high-level, full-featured whiteboard component. It wraps `<UpmadeEngine>` and adds a toolbar, utility panel, context menus, dialogs, and workspace management.

## General

### Props

| Property | Type | Description |
|----------|------|-------------|
| assetStorageConfig | UpmadeAssetStorageConfig | Asset storage provider configuration for uploaded/rendered assets. |
| debugInfo | UpmadeDebugInfo | Debug overlay configuration options. |
| editorId | string | Optional editor identifier for namespacing storage keys across instances. |
| lockDrawingScale | boolean | Draws new objects at the same size on the canvas at every zoom level. With `false`, their size follows the zoom, so they look the same size on screen while drawing. Defaults to `true`. |

### Events

| Event | Payload Type | Description |
|-------|--------------|-------------|
| isReady | EditorIsReadyEvent | Emitted when the editor is fully initialized and ready. |

### Methods

#### beginSceneBootstrap

Starts a scene bootstrap phase by hiding the scene immediately.

```ts
beginSceneBootstrap(): Promise<void>
```

#### endSceneBootstrap

Ends the scene bootstrap phase.

```ts
endSceneBootstrap(): Promise<void>
```

---

## UI Elements

### Props

| Property | Type | Description |
|----------|------|-------------|
| cursorTarget | HTMLElement | Element the cursor styles are applied to. Defaults to `document.body`. |
| customSvgIcons | Record&lt;string, string&gt; | Custom icons: a map from icon names to SVG markup. |
| globalContextMenuItems | ContextMenuItem[] | Context menu items shown on canvas background. |
| isMoreMenuVisible | boolean | Controls visibility of the More menu. |
| isToolbarVisible | boolean | Controls toolbar visibility. |
| isUtilityPanelVisible | boolean | Controls utility panel visibility. |
| isWatermarkVisible | boolean | Show or hide the upmade.io watermark (default `true`). Keeping it visible helps support the project. |
| isWorkspaceManagerVisible | boolean | Controls workspace manager visibility. |
| isZoomPanelVisible | boolean | Controls zoom panel visibility. |
| moreMenuItems | IUpmadeMenuItem[] | Custom entries for the More dropdown menu. |
| objectContextMenuItems | ContextMenuItem[] | Context menu items shown for selected objects. The default items include the exports of a selected [widget](../advanced/widgets.md) and "Reload". Your own list replaces them, see [Context Menu](../fundamentals/controls.md#context-menu). |

### Methods

#### openContextMenu

Opens a context menu programmatically at the given world coordinates. Convert a pointer position with [screenToWorld](#screentoworld).

```ts
openContextMenu(options: { x: number; y: number; objectId?: string }): Promise<void>
```

#### openWorkspaceManagerMenu

Opens the built-in workspace manager menu programmatically.

```ts
openWorkspaceManagerMenu(): Promise<void>
```

#### openMoreMenu

Opens the built-in More menu programmatically.

```ts
openMoreMenu(): Promise<void>
```

#### hideContextMenu

Hides the active context menu.

```ts
hideContextMenu(): Promise<void>
```

#### getDisplayableShortcuts

Returns all registered keyboard shortcuts (without action/condition) for display in a help UI.

```ts
getDisplayableShortcuts(): Promise<Omit<UpmadeShortcut, "action" | "condition">[]>
```

#### triggerNotification

Triggers a UI notification programmatically.

```ts
triggerNotification(notification: Omit<UpmadeNotification, "id"> & Partial<Pick<UpmadeNotification, "id" | "timestamp">>): Promise<void>
```

---

## Object

### Props

| Property | Type | Description |
|----------|------|-------------|
| objectConfig | UpmadeObjectConfig | Configures how objects behave, in one place for all objects: which objects get a titlebar, which can be rotated or resized, and which can be referenced in the chat (`isReferenceable`), for example as a chip above the chat box. Each option is a boolean or a function of the object. Widgets have a titlebar and can't be rotated unless you set `hasTitlebar` or `isRotatable`. See [Configuring Objects](../fundamentals/objects.md#configuring-objects). |

### Events

| Event | Payload Type | Description |
|-------|--------------|-------------|
| objectsAdded | ObjectsAddedEvent | Emitted when one or more objects are added to the canvas. `source` is set when an agent made the change. |
| objectsChange | UpmadeBaseObject[] | Emitted when objects on the canvas are added, removed, or modified. |
| objectsRemoved | ObjectsRemovedEvent | Emitted when one or more objects are removed from the canvas. `source` is set when an agent made the change. |
| objectsUpdated | ObjectsUpdatedEvent | Emitted when one or more objects are updated on the canvas. `objects` lists them as `{ object, changedProperties }`. `source` is set when an agent made the change. Changed data of a [widget](./objects.md#widget-object) has `'data'` in `changedProperties`. |

### Methods

#### addObject

Adds a new object to the canvas. The object is automatically assigned an ID, core reference, and z-index. It plays the theme's appear animation, see [Object Appear](./theming.md#object-appear).

```ts
addObject<T extends UpmadeBaseObject>(object: T): Promise<T | null>
```

#### addObjects

Adds multiple objects to the canvas in a single batch operation within one undo step and render cycle. The objects appear one after another, in their order.

```ts
addObjects<T extends UpmadeBaseObject>(objects: T[]): Promise<T[]>
```

#### removeObject

Removes an object from the canvas.

```ts
removeObject<T extends UpmadeBaseObject>(object: T): Promise<T | null>
```

#### removeObjects

Removes multiple objects from the canvas in a single batch operation.

```ts
removeObjects<T extends UpmadeBaseObject>(objects: T[]): Promise<T[]>
```

#### updateObject

Updates properties of an existing canvas object. The `data` of a [widget](./objects.md#widget-object) is merged like with [updateWidget](#updatewidget), and the promise rejects with an [`UpmadeWidgetError`](#upmadewidgeterror) if it doesn't fit the widget.

```ts
updateObject<T extends UpmadeBaseObject>(object: T, updatedProperties: Partial<T>): Promise<T | null>
```

#### getObjectById

Retrieves a canvas object by its unique ID.

```ts
getObjectById<T extends UpmadeBaseObject>(id: string): Promise<T | null>
```

#### getAllObjects

Returns all objects on the canvas across all layers.

```ts
getAllObjects<T extends UpmadeBaseObject>(): Promise<T[]>
```

#### findObjects

Returns all objects matching the given predicate. Excludes internal selection-related objects.

```ts
findObjects<T extends UpmadeBaseObject>(predicate: (obj: UpmadeBaseObject<Element>) => boolean): Promise<T[]>
```

#### getObjectsTotalCount

Returns the total number of objects on the canvas.

```ts
getObjectsTotalCount(): Promise<number>
```

#### getObjectsInViewport

Returns all objects currently visible within the viewport bounds.

```ts
getObjectsInViewport(): Promise<UpmadeBaseObject[]>
```

---

## Selection

### Props

No selection-specific props.

### Events

| Event | Payload Type | Description |
|-------|--------------|-------------|
| objectsSelectionChange | UpmadeBaseObject[] | Emitted when the selected objects change. |

### Methods

#### getSelectedObjects

Returns the currently selected objects. Returns an empty array if nothing is selected.

```ts
getSelectedObjects(): Promise<UpmadeBaseObject[]>
```

#### selectObjects

Programmatically selects the given objects. Switches to the selection tool automatically.

```ts
selectObjects(objects: UpmadeBaseObject[]): Promise<void>
```

#### selectAllObjectsInViewport

Selects all objects currently visible in the viewport. Switches to the selection tool automatically.

```ts
selectAllObjectsInViewport(): Promise<void>
```

#### clearSelection

Deselects all currently selected objects.

```ts
clearSelection(): Promise<void>
```

#### triggerSelectionChange

Manually triggers the `objectsSelectionChange` event.

```ts
triggerSelectionChange(): Promise<void>
```

---

## Viewport & Navigation

### Props

| Property | Type | Description |
|----------|------|-------------|
| isPanningEnabled | boolean | Enable or disable viewport panning via regular wheel input. |
| isZoomingEnabled | boolean | Enable or disable viewport zooming via Ctrl+wheel. |
| scaleMax | number | Maximum zoom scale allowed. |
| scaleMin | number | Minimum zoom scale allowed. |
| viewportBoundaryBottom | number | Bottom pan boundary in world coordinates. |
| viewportBoundaryLeft | number | Left pan boundary in world coordinates. |
| viewportBoundaryRight | number | Right pan boundary in world coordinates. |
| viewportBoundaryTop | number | Top pan boundary in world coordinates. |

### Events

| Event | Payload Type | Description |
|-------|--------------|-------------|
| viewportChange | UpmadeViewportState | Emitted on viewport pan, zoom, or resize. |

### Methods

#### getViewport

Returns the current viewport state including position, scale, and dimensions.

```ts
getViewport(): Promise<UpmadeViewportState>
```

#### setViewport

Sets the viewport to center on the given world coordinates at the specified scale.

```ts
setViewport(x: number, y: number, scale: number): Promise<void>
```

#### panTo

Pans the viewport to center on the given world coordinates without changing the scale.

```ts
panTo(x: number, y: number): Promise<void>
```

#### panToObject

Pans the viewport to center on the specified object without changing the scale.

```ts
panToObject(object: UpmadeBaseObject): Promise<void>
```

#### zoomTo

Zooms the viewport to the given scale. Optionally centers on a world point; if omitted, zooms around the viewport center.

```ts
zoomTo(scale: number, worldX?: number, worldY?: number): Promise<void>
```

#### zoomIn

Zooms into the viewport by a specified factor over an optional duration.

```ts
zoomIn(factor?: number, duration?: number): Promise<void>
```

#### zoomOut

Zooms out of the viewport by a specified factor over an optional duration.

```ts
zoomOut(factor?: number, duration?: number): Promise<void>
```

#### centerObjectInViewport

Moves the given object to the center of the current viewport and returns the updated object. Use `panToObject` or `centerObjects` when you want to move the camera instead.

```ts
centerObjectInViewport(object: UpmadeBaseObject): Promise<UpmadeBaseObject<HTMLElement | SVGElement>>
```

#### centerObjects

Pans and zooms the viewport to fit the provided objects.

```ts
centerObjects(objects: UpmadeBaseObject[], animate?: boolean): Promise<boolean>
```

#### centerAllObjects

Pans and zooms the viewport to fit all objects on the canvas, including those not currently rendered.

```ts
centerAllObjects(animate?: boolean): Promise<boolean>
```

#### backToContent

Pans and zooms the viewport to fit the nearest content, with padding. Useful when the user has panned away from all objects.

```ts
backToContent(): Promise<boolean>
```

#### screenToWorld

Converts screen-relative pixel coordinates to world coordinates.

```ts
screenToWorld(x: number, y: number): Promise<{ x: number; y: number }>
```

#### worldToScreen

Converts world coordinates to screen-relative pixel coordinates.

```ts
worldToScreen(x: number, y: number): Promise<{ x: number; y: number }>
```

---

## Workspace

### Props

| Property | Type | Description |
|----------|------|-------------|
| activeWorkspaceId | string | Optional workspace ID to set as active. If provided, the editor auto-activates that workspace. |
| workspaces | UpmadeWorkspace[] | Optional authoritative workspace catalog for this editor instance. Provider-only workspaces are hidden but not deleted. |

### Events

| Event | Payload Type | Description |
|-------|--------------|-------------|
| activeWorkspaceChange | ActiveWorkspaceChangeEvent | Emitted when the active workspace changes. |
| isPublicChange | IUpmadeIsPublicChangeEvent | Emitted when workspace public sharing status toggles. |

### Methods

#### setActiveWorkspace

Switches the active workspace shown in the editor by ID.

```ts
setActiveWorkspace(id: string): Promise<void>
```

#### createWorkspace

Creates a new workspace. Accepts an `UpmadeWorkspace` instance.

```ts
createWorkspace(workspace: UpmadeWorkspace): Promise<UpmadeWorkspace | null>
```

#### updateWorkspace

Applies a workspace as declared. Metadata and viewport are always applied. When `workspace.objects` is set it is treated as the complete desired object set: objects are matched by ID, unknown IDs are added, known IDs are updated, and objects missing from the list are removed. Leave `objects` `undefined` to keep the current objects, or pass `[]` to remove them all. Updating the objects of a workspace that is not currently active requires a configured sync provider. Widgets that stay on the board keep running: only what differs in their data is written.

```ts
updateWorkspace(workspace: UpmadeWorkspace): Promise<void>
```

#### deleteWorkspace

Deletes a workspace.

```ts
deleteWorkspace(workspace: UpmadeWorkspace): Promise<void>
```

#### getWorkspaces

Returns all available workspaces.

```ts
getWorkspaces(): Promise<UpmadeWorkspace[]>
```

#### getActiveWorkspace

Returns the currently active workspace.

```ts
getActiveWorkspace(): Promise<UpmadeWorkspace>
```

#### loadSharedWorkspace

Loads a workspace shared externally using a secure access token.

```ts
loadSharedWorkspace(token: string): Promise<void>
```

---

## Tool Management

### Props

| Property | Type | Description |
|----------|------|-------------|
| toolbarItems | UpmadeToolbarItem[] | Toolbar items and tool configuration. An item shows its `icon`, or the image at the URL `iconSrc`. `label` is its tooltip and accessible name: a term key or plain text. Without it, the name is made from `name`. The default items include `createWidgetToolbarItem()`, which shows the registered [widgets](../advanced/widgets.md#toolbar-and-chat-menu) and is hidden without any. |

### Events

No tool-management-specific events.

### Methods

#### registerTool

Registers a new drawing tool with the engine.

```ts
registerTool(
  toolName: string,
  toolClass: any,
  toolConfig?: UpmadeTextToolConfig | UpmadeBrushToolConfig | UpmadeLineToolConfig | UpmadeShapeToolConfig | UpmadeWidgetToolConfig
): Promise<UpmadeBaseTool | null>
```

#### setActiveTool

Switches the active drawing tool by its registered name.

```ts
setActiveTool(toolName: string): Promise<void>
```

#### disable

Disables all user interaction with the engine (pointer, keyboard, etc.).

```ts
disable(): Promise<void>
```

#### enable

Re-enables user interaction after a call to `disable`.

```ts
enable(): Promise<void>
```

---

## Clipboard & Editing

### Props

No clipboard/editing-specific props.

### Events

No clipboard/editing-specific events.

### Methods

#### copy

Copies the currently selected objects to the internal clipboard.

```ts
copy(): Promise<void>
```

#### cut

Cuts the currently selected objects to the internal clipboard.

```ts
cut(): Promise<void>
```

#### paste

Pastes previously copied objects at the specified world coordinates.

```ts
paste(x: number, y: number): Promise<void>
```

#### delete

Deletes the currently selected objects from the canvas.

```ts
delete(): Promise<void>
```

---

## Ordering

### Props

No ordering-specific props.

### Events

No ordering-specific events.

### Methods

#### bringForward

Moves an object one layer forward in the z-order, past the next layer above it. If omitted, applies to the current selection and moves each selected layer. A group is one layer, so all of its children move together; a grouped object moves within its group.

```ts
bringForward(object?: UpmadeBaseObject<any>): Promise<void>
```

#### sendBackward

Moves an object one layer backward in the z-order, past the next layer below it. If omitted, applies to the current selection and moves each selected layer. A group is one layer, so all of its children move together; a grouped object moves within its group.

```ts
sendBackward(object?: UpmadeBaseObject<any>): Promise<void>
```

#### bringToFront

Moves an object to the very front of the z-order. If omitted, applies to the current selection, keeping the relative order of the selected layers. A group moves together with all of its children; a grouped object moves to the front of its group.

```ts
bringToFront(object?: UpmadeBaseObject<any>): Promise<void>
```

#### sendToBack

Moves an object to the very back of the z-order. If omitted, applies to the current selection, keeping the relative order of the selected layers. A group moves together with all of its children; a grouped object moves to the back of its group.

```ts
sendToBack(object?: UpmadeBaseObject<any>): Promise<void>
```

---

## Alignment

### Props

No alignment-specific props.

### Events

No alignment-specific events.

### Methods

#### alignObjects

Aligns the currently selected objects according to the specified alignment.

```ts
alignObjects(alignment: UpmadeAlignment): Promise<void>
```

Alignment values: `StartHorizontal`, `CenterHorizontal`, `EndHorizontal`, `StartVertical`, `CenterVertical`, `EndVertical`.

---

## Grouping

### Props

No grouping-specific props.

### Events

No grouping-specific events.

### Methods

#### group

Creates a group (`UpmadeGroup`) from the given objects. Requires at least two objects. They become one layer at the position of the topmost object, in a single undoable step. Resolves to the created group, or `null` when fewer than two objects could be grouped. To group the current selection, pass `await getSelectedObjects()`. See the engine's `group` for details.

```ts
group(objects: UpmadeBaseObject[]): Promise<UpmadeGroup | null>
```

#### ungroup

Ungroups the given groups. Their children become individual objects again and keep their stacking order, in a single undoable step. Resolves to the extracted children. To ungroup the current selection, pass the `UpmadeGroup` objects from `await getSelectedObjects()`. See the engine's `ungroup` for details.

```ts
ungroup(groups: UpmadeGroup[]): Promise<UpmadeBaseObject[]>
```

---

## Undo & Redo

### Props

No undo/redo-specific props.

### Events

| Event | Payload Type | Description |
|-------|--------------|-------------|
| undoStateChange | UpmadeUndoState | Emitted when undo/redo availability changes. |

### Methods

#### undo

Undoes the last action.

```ts
undo(): Promise<void>
```

#### redo

Redoes the last undone action.

```ts
redo(): Promise<void>
```

---

## Export & Import

### Props

No export/import-specific props.

### Events

No export/import-specific events.

### Methods

#### getScreenshot

Captures a screenshot of the current viewport as a data URL. In this and all other pictures, a [widget](../advanced/widgets.md) is a card with its icon and title.

```ts
getScreenshot(format?: "png" | "svg"): Promise<string | null>
```

#### exportViewportAsPng

Exports the current viewport as a PNG file and triggers a browser download.

```ts
exportViewportAsPng(): Promise<void>
```

#### exportViewportAsSvg

Exports the current viewport as an SVG file and triggers a browser download.

```ts
exportViewportAsSvg(): Promise<void>
```

#### canExportSelectedObjectAs

Checks whether the currently selected object supports a specific export format ("png" | "svg").

```ts
canExportSelectedObjectAs(format: UpmadeObjectExportFormat): Promise<boolean>
```

#### exportSelectedObject

Exports the currently selected object in the specified format ("png" | "svg").

```ts
exportSelectedObject(format: UpmadeObjectExportFormat): Promise<void>
```

#### getSelectedObjectSupportedExportFormats

Retrieves the array of export formats supported by the currently selected object.

```ts
getSelectedObjectSupportedExportFormats(): Promise<UpmadeObjectExportFormat[]>
```

#### exportAsJson

```ts
exportAsJson(): Promise<string>
```

#### importFromJson

```ts
importFromJson(json: string): Promise<void>
```

#### downloadAsJson

Downloads the canvas state as a JSON file. Pass `filename` without the extension; it defaults to the workspace name and a timestamp.

```ts
downloadAsJson(filename?: string): Promise<void>
```

#### importFromFile

Opens a file picker and imports the chosen JSON file as a new workspace, which becomes active. To add objects to the current workspace, use [loadObjectsFromJson](#loadobjectsfromjson).

```ts
importFromFile(): Promise<void>
```

#### loadObjectsFromJson

Hydrates the canvas with a serialized JSON string containing objects. Widgets are loaded with their data, also those that aren't registered.

```ts
loadObjectsFromJson(json: string): Promise<number>
```

---

## Theming

### Props

| Property | Type | Description |
|----------|------|-------------|
| customFonts | UpmadeFontMap | Registers fonts for runtime rendering and text-tool usage. |
| theme | ThemeName | Current active theme. |
| themes | UpmadeTheme[] | Available theme definitions. |

### Events

| Event | Payload Type | Description |
|-------|--------------|-------------|
| themeChange | ThemeName | Emitted when the active theme changes. |

### Methods

#### registerFonts

Registers custom fonts for runtime rendering and text-tool usage.

```ts
registerFonts(fonts: UpmadeFontMap): Promise<void>
```

---

## Localization

### Props

| Property | Type | Description |
|----------|------|-------------|
| fallbackLocale | LocaleCode | Locale used to resolve terms missing from the active locale. |
| locale | LocaleCode | Current locale code used by the editor. |
| locales | UpmadeLocale[] | Available locale definitions with optional term overrides. |

### Events

| Event | Payload Type | Description |
|----------|--------------|-------------|
| localeChange | LocaleCode | Emitted when the active locale changes. |

### Methods

#### registerLocales

Registers additional locale definitions (with optional partial term overrides).

```ts
registerLocales(locales: UpmadeLocale[]): Promise<void>
```

#### getAvailableLocales

Gets the list of available locale codes (built-in and registered).

```ts
getAvailableLocales(): Promise<LocaleCode[]>
```

#### getLocale

Gets the currently active locale code.

```ts
getLocale(): Promise<LocaleCode>
```

#### setLocale

Sets the active locale (language) and re-renders the UI.

```ts
setLocale(code: LocaleCode): Promise<void>
```

#### t

Resolves a term key to its translated string for the active locale.

```ts
t(key: UpmadeTermKey, vars?: UpmadeTermVars): Promise<string>
```

---

## User Management

### Props

| Property | Type | Description |
|----------|------|-------------|
| user | IUpmadeUser | Current authenticated user for awareness/collaboration state. Collaborators see its `displayName` and `color` on the user's cursor, and its `cursorIcon` (SVG markup or an image URL; a dot in its `color` when omitted) before the name on the cursor label. |
| userStatus | string | What the current user is doing, e.g. `'typing…'` or a message they typed. Collaborators see it in place of the user's name on the cursor label, like an agent's status (cut to 200 characters); unset or `''` shows the name. |
| userCursorActions | UpmadeCursorLabelAction[] | Buttons after the name or status on collaborators' cursor labels, e.g. to follow a user. None by default. A click calls the action's `onClick` and emits [`cursorLabelAction`](#agents). |
| loginConfig | UpmadeLoginConfig | Login dialog provider configuration. |

### Events

| Event | Payload Type | Description |
|-------|--------------|-------------|
| login | LoginEvent | Emitted when login is triggered from the authentication dialog. |
| logout | void | Emitted when logout is triggered from the editor UI. |

### Methods

#### openLoginDialog

Opens the authentication/login modal with configured providers.

```ts
openLoginDialog(): Promise<void>
```

#### setLoginLoading

Indicates loading spinner state on a targeted provider during authentication.

```ts
setLoginLoading(provider: string | null): Promise<void>
```

---

## Collaboration

### Props

| Property | Type | Description |
|----------|------|-------------|
| activeUsers | IUpmadeUser[] | Other users currently in the session. |
| syncConfig | UpmadeSyncConfig | Real-time collaboration provider configuration. |

### Events

| Event | Payload Type | Description |
|----------|--------------|-------------|
| awarenessChange | Map&lt;number, Record&lt;string, any&gt;&gt; | Emitted when collaborative awareness state changes. |

### Methods

#### reinitSync

Reinitializes the active synchronization provider connection.

```ts
reinitSync(): Promise<void>
```

---

## AI Chatbox

The chat box is shown in place of the toolbar with `isChatBoxVisible`. These APIs configure it, the chips above it, and the agents it addresses. See [Controls: AI Chatbox](../fundamentals/controls.md#ai-chatbox) and [AI Chat](../advanced/ai-chat.md).

Above the chat box are this editor's agents on the board, in the order they came (from `agents`, `addAgent()`, a session's `agent` or "Add agent"), each with its face or a dot in its colour that pulses while it works on a prompt. The selected one opens into a pill with its name and a remove button, and the prompts go to it; with none selected, they go to `chatSession` itself. Alt+Q (Option+Q on macOS) selects the next agent from anywhere on the page but dialogs and other inputs, and Backspace in the empty input lets go of it.

### Props

| Property | Type | Description |
|----------|------|-------------|
| chatBoxAgentId | string | The agent the chat box's prompts start addressed to, selected [above the chat box](../advanced/ai-agents.md#adding-agents-from-the-chat-box). Either the `id` of an item of `chatBoxAgentItems`, e.g. `'pink'`: a new agent of that item joins the board as when it is picked with "Add agent", or the one there already is selected. Or the ID of an agent of this editor on the board, e.g. one of `agents`: it is selected. An ID that matches neither yet waits until it does. Applied once the editor is ready and the chat box shows, and when it changes; the user can pick another agent or let go of it. |
| chatBoxAgentItems | UpmadeChatBoxAgentItem[] | The agents ["Add agent"](../advanced/ai-agents.md#adding-agents-from-the-chat-box) offers, see [`UpmadeChatBoxAgentItem`](#upmadechatboxagentitem). Each pick adds a new agent of the item to the board at once, named after its `label` ("Pink 2" while "Pink" is taken), in its `color`, with its `shape` as its face and cursor icon. It waits behind its chip until its first action. Defaults to Pink, Green and Yellow (`UPMADE_DEFAULT_CHAT_BOX_AGENT_ITEMS`). `[]` hides "Add agent". Pass a new array to change it; changes inside the array are not seen. Agents already on the board keep their name, colour and face. See [Offering Your Own Agents](../advanced/ai-agents.md#offering-your-own-agents). |
| chatBoxMenuItems | IUpmadeMenuItem[] | Items of the chat box's "+" menu, left of the input. An item with `children` drills down: the menu stays open and slides in its children (any depth) with a back button. Defaults to "Objects", "File", "Mention" and "Widgets" (`UPMADE_DEFAULT_CHAT_BOX_MENU_ITEMS`, IDs `'selection'`, `'file'`, `'mention'` and `'widgets'`). "Objects" (`UPMADE_CHAT_BOX_MENU_SELECTION_ITEM`) switches `isSelectionReferenced` and shows a check mark while it is on. "File" (`UPMADE_CHAT_BOX_MENU_FILE_ITEM`) does nothing of its own: handle it in `chatBoxMenuItemSelect`, e.g. to let the user choose a file. "Mention" (`UPMADE_CHAT_BOX_MENU_MENTION_ITEM`) types `@` at the caret, after a space where the text before it does not end in one, as if the user typed it, which opens the [`@` menu](#upmadechatcontextconfig); it is shown only while `@` mentions are on (`chatContext.agentMentions`). "Widgets" (`UPMADE_CHAT_BOX_MENU_WIDGETS_ITEM`) lists the registered [widgets](../advanced/widgets.md#toolbar-and-chat-menu) and adds the picked one to the middle of the view. A single widget shows in its place, and without any it is hidden. Agents are added with ["Add agent"](../advanced/ai-agents.md#adding-agents-from-the-chat-box), not in this menu. A picked item's `action` runs first, with its parent; `isVisible` hides items at every level, and a parent whose children are all hidden; a label that is a term key is translated. `[]` hides the "+". |
| chatBoxMode | 'collapsed' \| 'expanded' | Initial chat box mode. A collapsed chat box expands automatically when its text overflows one row. |
| chatBoxValue | string | Text to put in the chat box, e.g. a suggested prompt. It is put there when the chat box appears and whenever this prop changes; the user can edit it, and sending a prompt clears it as usual. |
| chatContext | UpmadeChatContextConfig | Configures the [references](../advanced/ai-chat.md#referring-to-objects) of the next prompt and the chips that show them above the chat box, see [`UpmadeChatContextConfig`](#upmadechatcontextconfig). The agent the prompts are addressed to shows [above the chat box](../advanced/ai-agents.md#adding-agents-from-the-chat-box), not as a chip. |
| chatSession | UpmadeChatSession | A [chat session](./chat-session.md) the chat box sends its prompts to, with their references. A prompt to the addressed agent runs in `forAgent(agent)` instead. While the prompt of the addressed agent runs, or without one the session's own, the chat box shows its progress and its stop button stops it; other agents keep working. |
| isChatBoxAddAgentVisible | boolean | Shows ["Add agent"](../advanced/ai-agents.md#adding-agents-from-the-chat-box) above the chat box: a pill with the face of the first of `chatBoxAgentItems` while no agent is there, then a small "+" after the agents. Right Alt+"+" (AltGr+"+", right Option+"+" on macOS) opens or closes it from anywhere but dialogs, without typing the key. Default `false`. Hidden while `chatBoxAgentItems` is `[]` or `chatContext.agentMentions` is `false`. Agents on the board can still be picked above the chat box and by the labels of their cursors. |
| isChatBoxLoading | boolean | Shows the chat box progress ring and turns its send button into a stop button. A bound `chatSession` does this by itself while the agent the chat box addresses works (or, without one, while the session's own prompt runs). |
| isChatBoxVisible | boolean | Shows the chat box instead of the toolbar. Hiding it discards its text. When it shows again, `chatBoxValue` and `chatBoxAgentId` are applied again, so `chatBoxAgentId` replaces an agent the user picked. |
| isSelectionReferenced | boolean | Whether the selected objects are [references](../advanced/ai-chat.md#referring-to-objects) of the next prompt: each one gets a chip above the chat box, and the `chatSession` sends their names and IDs with the prompt. The user switches it with "Objects" in the chat box's "+" menu, which emits `isSelectionReferencedChange`; bind both to keep your own value in step. Which objects can be referenced is decided by `isReferenceable` of the [`objectConfig`](#object) prop. Default `false`. |

### Events

| Event | Payload Type | Description |
|-------|--------------|-------------|
| chatBoxAgentChipChange | UpmadeChatBoxChip \| null | Emitted with the editor's agent chip whenever the agent the chat box's prompts are addressed to changes: the user picked one with "Add agent", clicked one above the chat box or its cursor label, or pressed Alt+Q. Emitted with `null` when they let go of it by clicking it again or with Backspace in the empty input. When the agent leaves the board, e.g. with its remove button, the next agent above the chat box takes over (the one before it if it was last), or `null` with none left. The agent stays addressed across prompts. Its `agentId` is the agent the prompts are addressed to. Use it to route prompts yourself, without a `chatSession` or after `preventDefault()` on `chatSubmit`. |
| chatBoxMenuItemSelect | IUpmadeMenuItemSelectEvent | Emitted when an item of the chat box's "+" menu is picked, after its `action`. `detail.item` is the item as configured, e.g. `id: 'selection'` for "Objects" (once `isSelectionReferenced` was switched), `id: 'file'` for "File" or `id: 'mention'` for "Mention" (after `@` was typed), and `detail.parent` its configured parent (`null` on the top level). |
| chatReferenceRemove | UpmadeChatBoxChip | Emitted with the reference whose chip's remove button the user activated. The editor removes the reference unless a listener calls `preventDefault()`. A removed reference of the selection stays hidden until its object is selected again. Removing the last element reference of an object brings back the object's. |
| chatReferencesChange | UpmadeChatChipsChangeEvent | Emitted whenever the references of the next prompt change, with all of them (`chips`) and the ones that were `added` and `removed`. References of deleted objects are removed. |
| chatStop | void | Emitted when the user stops the current chat response. With a bound `chatSession`, the response of the agent the chat box addresses is stopped (its `forAgent()` session), or without one the session's own; other agents keep working. |
| chatSubmit | string | Emitted with the chat box text when the user submits it. With a `chatSession`, the prompt is sent to it unless a listener calls `preventDefault()`. With an addressed agent, the agent is added to the board unless it is there and the prompt runs as it (`chatSession.forAgent(agent)`); `preventDefault()` stops both. `chatBoxAgentChipChange` tells which agent chip a prompt is sent with; it stays for the next prompts. While a response runs, Enter keeps the text in the box. |
| isSelectionReferencedChange | boolean | Emitted with the new value when the user switches `isSelectionReferenced` with "Objects" in the chat box's "+" menu. Not emitted when the app sets the prop. |

### Methods

#### getChatReferences

Returns the references of the next prompt, in the order their chips are shown above the chat box.

```ts
getChatReferences(): Promise<UpmadeChatBoxChip[]>
```

#### addChatReferences

Adds references to the next prompt, given objects, object IDs or chips of your own, each shown as a chip. Objects that don't exist or can't be referenced are skipped. They stay until the user closes them, or they are removed or replaced.

```ts
addChatReferences(items: (string | UpmadeBaseObject | UpmadeChatBoxChip)[]): Promise<void>
```

#### setChatReferences

Replaces the references added with `addChatReferences()` or `setChatReferences()` by `items`, which take the same forms. References of the selection and of `@` mentions stay; `setChatReferences([])` removes the added ones.

```ts
setChatReferences(items: (string | UpmadeBaseObject | UpmadeChatBoxChip)[]): Promise<void>
```

#### removeChatReferences

Removes references by their IDs, as if the user closed their chips.

```ts
removeChatReferences(ids: string[]): Promise<void>
```

#### clearChatReferences

Removes every reference, as if the user closed each chip. Selected objects are referenced again when they are selected again.

```ts
clearChatReferences(): Promise<void>
```

### Types

#### UpmadeChatContextConfig

Configures the references of the next prompt and their chips above the chat box, set with the `chatContext` prop. Whether the selection is referenced is the `isSelectionReferenced` prop; which objects can be referenced at all is decided by `isReferenceable` of the [`objectConfig`](#object) prop.

| Property | Type | Description |
|----------|------|-------------|
| agentMentions | boolean (optional) | Whether typing `@` (or full-width `＠`) at the start of the text or after a space or line break opens a menu of this editor's agents on the board, then the objects that can become chips. Up and Down move the highlight, Enter or Tab picks, Escape closes the menu; two spaces in a row, a line break or more than 60 characters end the mention. Picking writes `@Name` into the text as one undoable edit. An agent is only mentioned: the prompts keep going to the agent they are addressed to. An object also gets a chip (`source: 'mention'`), which goes with its mention; closing the chip removes its mentions. `false` also hides "Add agent". Defaults to `true`. |
| chip | (context: UpmadeChatChipContext) => UpmadeChatChipAppearance \| null (optional) | Changes the `label`, `detail`, `hint` or `icon` of a chip of an object; the returned parts replace the defaults: the object's title (the titlebar's `title`, its name, or its localized type label) as `label`, its type icon as `icon`, and for a picked element its `data-upmade-id` or tag name as `detail`. Return `null` to leave the object or element out, or `undefined` to keep the defaults. Gets the `object`, the picked `element`, the chip's `source`, the object's resolved `title` and whether the object `isPicking`. Must be synchronous. |
| clearOnSubmit | UpmadeChatChipSource[] (optional) | Sources whose chips are removed after a prompt is sent, e.g. `['selection', 'element']`. Defaults to `[]`. |
| fromElementPicks | boolean (optional) | Whether elements picked inside a selected object (see [`setObjectElementPicking`](#setobjectelementpicking)) become references in place of the object's, while `isSelectionReferenced` is on. A plain pick replaces the picked elements; with Cmd, Ctrl or Shift held, a pick adds or removes one. Defaults to `true`. |

#### UpmadeChatBoxChip

One chip above the chat box. Its texts are shown verbatim and are not translated.

| Property | Type | Description |
|----------|------|-------------|
| agentId | string (optional) | Makes it an agent chip: the ID of the agent the prompt is addressed to. A chat session leaves agent chips out of what the prompt refers to. |
| color | string (optional) | Colour of the chip's icon, any CSS colour, e.g. an agent's colour. |
| detail | string (optional) | A narrower part of the label, shown after `›`, e.g. the element picked inside the object. |
| hint | string (optional) | Muted text after the label and detail, e.g. what the user can do next. |
| icon | UpmadeIconName (optional) | Registered icon shown before the label, e.g. `'cursor'`. |
| id | string | Unique, stable identifier, e.g. the ID of the referenced object. |
| label | string | Main text, shown bold, e.g. the referenced object's name. |
| objectId | string (optional) | The object the chip refers to. A chat session tells the model about it. Not shown. |
| selector | string (optional) | CSS selector of the element inside the object the chip refers to. A chat session tells the model about it. Not shown. |
| source | UpmadeChatChipSource (optional) | Where the chip came from: `'selection'`, `'element'`, `'mention'` or `'api'`. Set by the editor. |

#### UpmadeChatBoxAgentItem

An agent "Add agent" offers, set with the `chatBoxAgentItems` prop. The default, `UPMADE_DEFAULT_CHAT_BOX_AGENT_ITEMS`, is Pink (`#FF6AB5`, `'squircle'`), Green (`#4ADE80`, `'circle'`) and Yellow (`#FFD60A`, `'triangle'`). `UPMADE_CHAT_BOX_MENU_AGENT_ITEMS` is deprecated.

| Property | Type | Description |
|----------|------|-------------|
| color | string | Any CSS colour, for the agent's cursor, dot and face. |
| id | string | Identifies the item, e.g. `'designer'`. Its agents get the ID `upmade-chat-box-agent-<id>`, then `-2`, `-3` while that is taken. `chatBoxAgentId` can name it. Of items with the same `id`, only the first is used, with a console warning. |
| label | UpmadeTermKey \| string | The agent's name: a term key, translated in the current locale, or plain text. |
| shape | 'squircle' \| 'circle' \| 'triangle' \| 'bullet' \| 'pill' (optional) | The face of its agents, above the chat box and on their cursor labels. Other agents in its `color` show it above the chat box too. Defaults to `'squircle'`. |

---

## Agents

Agents are participants on the canvas that are driven by code, for example an AI assistant. Each agent is a [`UpmadeAgent`](./agent.md) with its own cursor, actions, and undo history. See [Agents](../advanced/ai-agents.md) for a guide. When the editor shares presence, collaborators see its agents, and it shows theirs; see [Presence](./agent.md#presence).

### Props

| Property | Type | Description |
|----------|------|-------------|
| agents | UpmadeAgent[] | Agents to put on the board. Each one that is not on the board is added once the editor is ready, as with `addAgent()`, so there is no need to wait for `isReady`. It is additive: when a new array leaves out an agent this prop added, that agent is removed, as with `removeAgent()`. Agents added with `addAgent()` or by the user in the chat box are never removed by it. Pass a new array to change it; changes inside the array are not seen. See [Offering Your Own Agents](../advanced/ai-agents.md#offering-your-own-agents). |

### Events

| Event | Payload Type | Description |
|-------|--------------|-------------|
| agentsChange | UpmadeAgentsChangeEvent | Emitted when agents are added or removed, or when their name, color, avatar, status, visibility, or activity changes, in this editor or in the editor of a collaborator. Lists the agents of this editor first, then the agents of collaborators (`isRemote: true`). Never emitted for plain cursor motion. |
| cursorLabelAction | UpmadeCursorLabelActionEvent | Emitted when a button on a cursor label is clicked, after the button's `onClick`: an agent's `cursorActions`, or `userCursorActions`. The default "X" (`actionId: 'remove'`) sends the agent back behind its chip while the chat box shows, and removes it otherwise. `detail` has `actionId`, `cursorKind` (`'agent'` or `'user'`), `agentId` or `userId` and `clientId`, and the button's `anchorRect`. |
| cursorLabelClick | UpmadeCursorLabelClickEvent | Emitted when the label of a local agent's cursor is clicked (not one of its buttons), with `cursorKind: 'agent'` and the `agentId`. While the chat box shows, the agent becomes the selected one above it, and the chat box's prompts go to it. |

### Methods

#### addAgent

Adds an agent and shows its cursor. Adding the same agent again does nothing. An agent belongs to one editor at a time; an agent of an editor that was removed from the page moves here. Call it after the editor emitted `isReady`. Rejects for a value that is not an `UpmadeAgent`, for a second agent with the same ID, and for an agent of another editor.

```ts
addAgent(agent: UpmadeAgent): Promise<UpmadeAgent>
```

#### removeAgent

Removes an agent, given the agent or its ID: its running action is rolled back, its queued actions resolve with `'agent-removed'`, and its cursor and history are dropped. The agent can be added again. While the chat box shows, the cursor first flies back behind the chat box and the agent is removed when it gets there; it accepts no actions on the way, and adding it again keeps it. The promise resolves once the agent is gone. `immediate: true` removes it at once. Resolves with `false` if the agent was not added.

```ts
removeAgent(agent: UpmadeAgent | string, options?: { immediate?: boolean }): Promise<boolean>
```

#### getAgent

Returns an agent added to this editor by its ID, or `null` if there is none. Agents of collaborators are never returned; see `getRemoteAgents`.

```ts
getAgent(id: string): Promise<UpmadeAgent | null>
```

#### getAgents

Returns the agents added to this editor.

```ts
getAgents(): Promise<UpmadeAgent[]>
```

#### getRemoteAgents

Returns the agents of collaborators, as they share them through presence. They are descriptions, not `UpmadeAgent` objects, and cannot be controlled from here. Empty without a sync provider that shares presence. See [`UpmadeRemoteAgentPresence`](./agent.md#upmaderemoteagentpresence).

```ts
getRemoteAgents(): Promise<UpmadeRemoteAgentPresence[]>
```

---

## Object Titlebar

### Props

| Property | Type | Description |
|----------|------|-------------|
| objectTitlebar | UpmadeObjectTitlebarConfig | Content of the titlebar rendered above every object for which `objectConfig.hasTitlebar` is true. The same configuration applies to all objects. If unset, only [widgets](../advanced/widgets.md#titlebar-and-rotation) have a titlebar. See [`UpmadeObjectTitlebarConfig`](#upmadeobjecttitlebarconfig) and [Object Titlebar](../fundamentals/controls.md#object-titlebar). |

### Events

| Event | Payload Type | Description |
|-------|--------------|-------------|
| objectTitlebarAction | UpmadeObjectTitlebarActionEvent | Emitted when a button in an object titlebar is clicked or a menu item of a titlebar menu is selected, in addition to calling the optional `action` callback of the button or menu item. See [`UpmadeObjectTitlebarActionEvent`](#upmadeobjecttitlebaractionevent). |

### Methods

No titlebar-specific methods. Titlebar menus are rendered by the editor itself. Use [updateObject](#updateobject) to change the `name` of an existing object.

### Types

#### UpmadeObjectTitlebarConfig

The content and behaviour of the titlebars, set with the `objectTitlebar` prop. `UPMADE_DEFAULT_OBJECT_TITLEBAR` shows the object's type icon followed by its title, and for a [widget](../advanced/widgets.md) its own icon, a title that users can edit, and its exports on the right. In a configuration of your own, spread `UPMADE_WIDGET_EXPORT_TITLEBAR_ELEMENTS` into a section to show the exports of widgets there. Nothing shows for other objects.

| Property | Type | Description |
|----------|------|-------------|
| center | UpmadeTitlebarElement[] (optional) | Elements of the center section. See [`UpmadeTitlebarElement`](#upmadetitlebarelement). |
| draggable | boolean (optional) | Whether dragging the titlebar moves its object. Defaults to `true`. |
| hideBelowWidth | number (optional) | Hides the titlebars of objects narrower than this many screen pixels. Defaults to `40`. |
| left | UpmadeTitlebarElement[] (optional) | Elements of the left section. Defaults to a single title element, which users can edit for widgets only. |
| right | UpmadeTitlebarElement[] (optional) | Elements of the right section. |
| rotation | 'follow' \| 'upright' (optional) | `'follow'` turns the titlebar with its object, `'upright'` keeps it level above the object's rotated bounding box. Defaults to `'follow'`. |
| title | (object: UpmadeBaseObject) => string \| undefined (optional) | Resolves the title of an object, shown by `title` elements and as the label of the object's chat box chip. An empty result falls back to the object's `name`, then to a localized type label such as `Shape`. |
| visibility | 'always' \| 'active' (optional) | `'active'` shows a titlebar only while its object, or an object in it, is selected, also by an agent or a collaborator. Defaults to `'always'`. |

#### UpmadeTitlebarElement

An element of a titlebar section, told apart by `type`: [`title`](#upmadetitlebartitle), [`text`](#upmadetitlebartext), [`icon`](#upmadetitlebaricon), [`button`](#upmadetitlebarbutton), [`menu`](#upmadetitlebarmenu), `spacer` (flexible empty space), or `separator` (a thin divider). Spacers and separators have only the options below. Options of type `UpmadeTitlebarValue<T>` take a value, or a function of the [`UpmadeObjectTitlebarContext`](#upmadeobjecttitlebarcontext) that returns one. The functions run on every render, so keep them pure and cheap. Promises are not supported: a function that returns one or throws counts as `false` for booleans and as the default otherwise, with a warning in the console.

| Property | Type | Description |
|----------|------|-------------|
| id | string | Stable identifier, reported as `elementId` in `objectTitlebarAction` and set as `data-element-id`. |
| isVisible | `UpmadeTitlebarValue<boolean>` (optional) | Whether the element shows. Defaults to `true`. |
| minBarWidth | number (optional) | Hides the element while the titlebar is narrower than this many screen pixels. |
| part | string (optional) | Another `part` name, for styling the element with `::part()`. Not set on spacers. |
| showWhen | 'always' \| 'active' \| 'inactive' (optional) | Shows the element only while the titlebar is active (its object, or an object in it, is part of the local user's selection; an agent's or a collaborator's selection does not count, see `isActive` of [`UpmadeObjectTitlebarContext`](#upmadeobjecttitlebarcontext)) or inactive. Defaults to `'always'`. |
| type | 'title' \| 'text' \| 'icon' \| 'button' \| 'menu' \| 'spacer' \| 'separator' | The kind of element. |

#### UpmadeTitlebarTitle

`type: 'title'`. Shows the title of the object: the result of the configuration's `title`, the object's `name`, or a localized type label.

| Property | Type | Description |
|----------|------|-------------|
| isEditable | `UpmadeTitlebarValue<boolean>` (optional) | Lets the user rename the object by clicking this title while the object is the only one selected. The trimmed new name is stored in the object's `name`; an empty name falls back to the default title. Defaults to `false`. |
| text | `UpmadeTitlebarValue<string>` (optional) | Shown in place of the title. A title with `text` cannot be edited. |

#### UpmadeTitlebarText

`type: 'text'`. Shows text, for example the object's width.

| Property | Type | Description |
|----------|------|-------------|
| text | `UpmadeTitlebarValue<string>` | The text. |
| tone | 'default' \| 'muted' \| 'strong' (optional) | Defaults to `'default'`. |

#### UpmadeTitlebarIcon

`type: 'icon'`. Shows an icon of the icon registry. It has no action of its own: pressing it selects and drags the object, like pressing the rest of the titlebar.

| Property | Type | Description |
|----------|------|-------------|
| icon | `UpmadeTitlebarValue<UpmadeIconName>` | The icon: a name of the registry, or a `data:image/` URL. Nothing shows while it resolves to `undefined`. |

#### UpmadeTitlebarButton

`type: 'button'`. Pressing it never starts a drag or changes the selection, so it also works on the titlebars of objects that are not selected. A click calls `action`, then emits `objectTitlebarAction`. A disabled button, and any button while the engine is disabled, ignores clicks.

| Property | Type | Description |
|----------|------|-------------|
| action | (context: UpmadeObjectTitlebarContext, event: MouseEvent) => void (optional) | Called on click. |
| icon | `UpmadeTitlebarValue<UpmadeIconName>` (optional) | Icon of the button. |
| isBusy | `UpmadeTitlebarValue<boolean>` (optional) | Shows that something is running in place of the icon. The button ignores clicks meanwhile. Defaults to `false`. |
| isDisabled | `UpmadeTitlebarValue<boolean>` (optional) | Disables the button. Defaults to `false`. |
| isPressed | `UpmadeTitlebarValue<boolean>` (optional) | Shows the button pressed, for example for a toggle, and sets `aria-pressed`. Defaults to `false`. |
| label | UpmadeTermKey \| string (optional) | Text of the button: a term key, translated in the active locale, or plain text. |
| tooltip | UpmadeTermKey \| string (optional) | Tooltip and accessible label, translated like `label`. Without it, the accessible label is `label`, then `id`. |
| variant | 'ghost' \| 'filled' \| 'outlined' (optional) | Defaults to `'ghost'`. |

#### UpmadeTitlebarMenu

`type: 'menu'`. A button that opens a menu of [`UpmadeTitlebarMenuItem`](#upmadetitlebarmenuitem)s, rendered by the editor; pressing it again closes the menu. Like a button, it never changes the selection, so menus also open on the titlebars of objects that are not selected. The menu closes when an item is picked, on Escape (the focus goes back to the button), on a press outside it, and when the camera moves, the object is selected or deselected, its titlebar or the menu element is hidden, or the user starts renaming the object.

| Property | Type | Description |
|----------|------|-------------|
| icon | `UpmadeTitlebarValue<UpmadeIconName>` (optional) | Icon of the menu button. |
| isBusy | `UpmadeTitlebarValue<boolean>` (optional) | Shows that something is running in place of the icon. The menu can't be opened meanwhile. Defaults to `false`. |
| isDisabled | `UpmadeTitlebarValue<boolean>` (optional) | Disables the menu button. Defaults to `false`. |
| items | `UpmadeTitlebarValue<UpmadeTitlebarMenuItem[]>` | The menu items, resolved when the menu opens. |
| label | UpmadeTermKey \| string (optional) | Text of the menu button, translated like a button's `label`. |
| tooltip | UpmadeTermKey \| string (optional) | Tooltip and accessible label, translated like `label`. |
| variant | 'ghost' \| 'filled' \| 'outlined' (optional) | Defaults to `'ghost'`. |

#### UpmadeTitlebarMenuItem

An item of a [titlebar menu](#upmadetitlebarmenu). Picking it closes the menu, calls its `action`, then emits `objectTitlebarAction` with the menu's `id` as `elementId` and the item's `id` as `menuItemId`.

| Property | Type | Description |
|----------|------|-------------|
| action | (context: UpmadeObjectTitlebarContext, menuItem: UpmadeTitlebarMenuItem) => void (optional) | Called when the item is picked. |
| icon | UpmadeIconName (optional) | Icon before the label. |
| id | string | Stable identifier, reported as `menuItemId`. |
| isDisabled | `UpmadeTitlebarValue<boolean>` (optional) | Disables the item. Evaluated when the menu opens and again when the item is picked. Defaults to `false`. |
| isVisible | `UpmadeTitlebarValue<boolean>` (optional) | Whether the item shows, evaluated when the menu opens. Defaults to `true`. |
| label | UpmadeTermKey \| string | Text of the item: a term key, translated in the active locale, or plain text. |

#### UpmadeObjectTitlebarContext

What the functions of titlebar options and the `action` of buttons and menu items get: the object a titlebar belongs to.

| Property | Type | Description |
|----------|------|-------------|
| barWidth | number | Width of the titlebar in screen pixels. |
| children | UpmadeBaseObject[] | The children of a group, otherwise `[]`. |
| contentSize | `{ width: number; height: number }` | The object's own `width` and `height`, for example the CSS pixel size of an iframe's page. |
| isActive | boolean | Whether the object, or an object in it, is part of the local user's selection. |
| object | UpmadeBaseObject | The object: a top-level object or group for which `objectConfig.hasTitlebar` is true. |
| objectType | string | The object's class name, for example `'UpmadeGroup'`. |
| size | `{ width: number; height: number }` | Unrotated size in world units, including padding. |
| t | (key: UpmadeTermKey \| string, vars?: UpmadeTermVars) => string | Translates a term key in the active locale; other strings are returned verbatim. |
| title | string | The object's title, as a `title` element shows it by default. |

#### UpmadeObjectTitlebarActionEvent

The payload of `objectTitlebarAction`, emitted when a titlebar button is clicked or a menu item is picked.

| Property | Type | Description |
|----------|------|-------------|
| anchorRect | DOMRect | Client rect of the clicked button, or of the menu button when the menu opened, for example to anchor a popover. |
| elementId | string | The `id` of the clicked button, or of the menu whose item was picked. |
| menuItemId | string (optional) | The `id` of the picked menu item. Not set for buttons. |
| objectId | string | ID of the object the titlebar belongs to. |
| objectType | string | The object's class name, for example `'UpmadeIframeObject'`. |
| section | 'left' \| 'center' \| 'right' | The section of the element. |
| workspaceId | string | ID of the object's workspace. |

---

## Object Elements

Elements inside the content of objects such as `UpmadeIframeObject`. See [Interacting with iFrame Content](../advanced/dynamic-objects.md#interacting-with-iframe-content).

### Props

No object-element-specific props.

### Events

| Event | Payload Type | Description |
|-------|--------------|-------------|
| objectElementHover | UpmadeObjectElementHoverEvent | Emitted when the mouse or pen pointer moves onto another element inside the content of a selected object, such as an iframe object, and with `element: null` when it leaves the content or the object is deselected. |
| objectElementClick | UpmadeObjectElementClickEvent | Emitted when the user clicks an element inside the content of a selected object. The click works as usual. |
| objectElementPick | UpmadeObjectElementPickEvent | Emitted when the user picks an element inside an object that is picking elements. The click doesn't reach the content. See [setObjectElementPicking](#setobjectelementpicking). |

### Methods

#### setObjectElementPicking

Turns element picking on or off for an object whose content has elements, such as an iframe object. While picking, the element under the pointer is highlighted, and a press or click emits `objectElementPick` instead of reaching the content. Picking works while the object is selected and stays on until it is turned off. `selector` limits picking to the closest matching ancestor of the element under the pointer, `color` sets the highlight color.

```ts
setObjectElementPicking(objectId: string, enabled: boolean, options?: UpmadeObjectElementPickingOptions): Promise<void>
```

#### highlightObjectElements

Highlights elements inside an object's content, replacing the object's previous highlights. Each entry is `{ selector, color?, label? }`, and every element that matches its selector is highlighted, up to 100 per selector. Highlights are local: they are neither saved nor shown to collaborators.

```ts
highlightObjectElements(objectId: string, highlights: UpmadeObjectElementHighlight[]): Promise<void>
```

#### clearObjectElementHighlights

Removes the element highlights of an object, or of all objects when `objectId` is omitted.

```ts
clearObjectElementHighlights(objectId?: string): Promise<void>
```

#### queryObjectElements

Describes the elements inside an object's content that match a CSS selector, in document order. Each result has a `selector` that can be used to highlight the element or point an agent's cursor at it (`agent.moveTo({ objectId, selector })`, see [UpmadeAgenticTarget](./agent.md#upmadeagentictarget)). `limit` defaults to 100 and can be at most 500. The object must be mounted, which an iframe object is until it is removed, also outside the viewport. Rejects when the content does not answer within 3 seconds, or within 15 seconds while it is still loading.

```ts
queryObjectElements(objectId: string, selector: string, limit?: number): Promise<UpmadeObjectElementInfo[]>
```

All object element methods reject for invalid selectors and for objects that don't exist or have no content elements.

---

## Widgets

Widgets are small apps on the board that come from npm packages. See [Widgets](../advanced/widgets.md).

### Props

| Property | Type | Description |
|----------|------|-------------|
| widgets | readonly UpmadeWidgetRegistration[] | The widgets that the board can show. Each item is a widget's definition, as its package exports it, or [`UpmadeWidgetOptions`](#upmadewidgetoptions) with more settings. If two items have the same ID, the first one counts. Pass a new array to change it. Widgets on the board only reload if their own registration is different: the definition, the approved servers, or the names of the services. |

### Events

No widget-specific events. [`objectsUpdated`](#object) also reports changed data.

### Methods

A widget is passed as the object or as its ID. All methods reject with an [`UpmadeWidgetError`](#upmadewidgeterror) if something goes wrong, and change nothing then.

#### addWidget

Adds a registered widget to the canvas, given as its definition or ID. `options` are `x`, `y`, `width`, `height`, `name`, and `data`, all optional. Sizes and positions are in pixels at a zoom of 100%. `data` is merged into the widget's initial data.

```ts
addWidget<T extends UpmadeWidgetTypes>(widget: UpmadeWidgetDefinition<T> | string, options?: UpmadeWidgetCreateOptions<T>): Promise<UpmadeWidgetObject<T> | null>
```

#### updateWidget

Changes the data of a widget as one undo step. `patch` is a JSON Merge Patch: objects are merged, other values are replaced, and `null` removes a key. See [Change the Data](../advanced/widgets.md#change-the-data).

```ts
updateWidget<T extends UpmadeWidgetTypes>(widget: UpmadeWidgetObject<T> | string, patch: UpmadeWidgetPatch<T['data']>): Promise<void>
```

#### callWidget

Runs one of a widget's actions and returns its result. What the action changes is one undo step. The widget doesn't have to be visible. Waits up to 30 seconds until the widget is ready. Abort `signal` to cancel the action. The promise then rejects with the signal's reason.

```ts
callWidget<T extends UpmadeWidgetTypes, K extends UpmadeWidgetCallableAction<T>>(
  widget: UpmadeWidgetObject<T> | string,
  action: K,
  input: UpmadeWidgetActionInput<T, K>,
  options?: { signal?: AbortSignal }
): Promise<UpmadeWidgetActionOutput<T, K>>
```

#### exportWidget

Runs one of a widget's exports, such as `'pdf'`, and returns the file, named after the widget. To download the file instead, call [`downloadExport()`](./objects.md#downloadexport) of the widget.

```ts
exportWidget<T extends UpmadeWidgetTypes>(widget: UpmadeWidgetObject<T> | string, format: UpmadeWidgetExportFormat<T>): Promise<File>
```

### Types

#### UpmadeWidgetOptions

A widget with what it may use and who may use it. See [App Services](../advanced/widgets.md#app-services) and [Servers](../advanced/widgets.md#servers).

| Property | Type | Description |
|----------|------|-------------|
| agents | boolean (optional) | Whether agents may use the widget. Defaults to `true`. |
| insertable | boolean (optional) | Whether the toolbar and the chat box's "+" menu offer the widget. Defaults to `true`. |
| network | readonly string[] (optional) | The servers the widget may reach: host names with an optional port, such as `'api.acme.com'`. Only hosts that the widget asks for are approved. |
| services | object (optional) | The functions that the widget may call, by the name of the service: `(input, context) => output`, or a promise of the output. See [`UpmadeWidgetServiceContext`](#upmadewidgetservicecontext). |
| widget | UpmadeWidgetDefinition | The definition, as the widget's package exports it. |

#### UpmadeWidgetServiceContext

The second argument of a service function.

| Property | Type | Description |
|----------|------|-------------|
| caller | 'user' \| 'agent' \| 'app' | `'agent'` and `'app'` during an action or export that they run, otherwise `'user'`. It doesn't prove that a person clicked. |
| objectId | string | ID of the widget on the canvas that calls the service. |
| signal | AbortSignal | Aborted when the widget cancels the call, when the action behind it is stopped, and when the widget is removed. |

#### UpmadeWidgetError

Why something that the app asked of a widget failed. Extends `Error`, and `message` says what is wrong.

| Property | Type | Description |
|----------|------|-------------|
| code | UpmadeWidgetErrorCode | The kind of error, see below. |
| path | string (optional) | Where the data is wrong, as a JSON Pointer such as `'/items/a/text'`. |

| Code | Meaning |
|------|---------|
| `'invalid'` | The data or the input doesn't fit the widget's schema. |
| `'gone'` | The widget isn't on the canvas, or was removed in the meantime. |
| `'too-large'` | The update or the data is over the [limits](../advanced/widgets.md#limits). |
| `'read-only'` | The data can't be changed now, for example because it has to be converted first, or the widget isn't registered. |
| `'not-found'` | The widget isn't registered, or has no such action or export. |
| `'not-allowed'` | The widget may not do this. |
| `'failed'` | The action or export failed or took too long, or the widget has stopped. |
