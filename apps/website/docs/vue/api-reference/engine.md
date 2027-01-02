---

sidebar_label: Engine
displayed_sidebar: tutorialSidebar
title: "Engine API Reference | Upmade for Vue"
description: "Complete API reference for the headless Upmade engine: rendering, viewport, pointer events, and workspace management."
toc_max_heading_level: 2
---

# Engine

The `<UpmadeEngine>` is the low-level headless canvas primitive. It handles rendering, viewport management, pointer events, undo/redo, and workspace management with no built-in controls.

All methods are async and return Promises. The `<UpmadeEditor>` exposes all the same methods.

**Common props**

| Property | Type | Default | Description |
|----------|------|---------|-------------|
| cursorTarget | HTMLElement | document.body | Element to apply cursor styles to |
| globalContextMenuItems | ContextMenuItem[] | undefined | Context menu items for canvas background |
| objectContextMenuItems | ContextMenuItem[] | undefined | Context menu items for selected objects |
| lockDrawingScale | boolean | true | Fixed visual size for drawn objects regardless of zoom |
| scaleMax | number | ABSOLUTE_SCALE_MAX | Maximum zoom scale |
| scaleMin | number | ABSOLUTE_SCALE_MIN | Minimum zoom scale |
| syncConfig | UpmadeSyncConfig | undefined | Sync provider configuration |
| theme | 'light' \| 'dark' | 'light' | Active theme |
| viewportBoundaryLeft | number | -Infinity | Left pan boundary |
| viewportBoundaryRight | number | Infinity | Right pan boundary |
| viewportBoundaryTop | number | -Infinity | Top pan boundary |
| viewportBoundaryBottom | number | Infinity | Bottom pan boundary |
| workspaces | UpmadeWorkspace[] | undefined | Optional authoritative workspace catalog for this engine instance. Provider-only workspaces are hidden but not deleted. |

**Common events**

| Event | Payload Type | Description |
|-------|-------------|-------------|
| isEngineReady | UpmadeEngineState | Emitted when the engine is fully initialized |
| activeToolChange | UpmadeBaseTool | Emitted when the active tool changes |
| longpress | PointerEvent | Emitted on long-press (useful for mobile context menus) |
| objectsChange | UpmadeBaseObject[] | Emitted when objects are added, removed, or modified |
| objectsAdded | ObjectsAddedEvent | Emitted when objects are added. `source` is set when an agent made the change. |
| objectsRemoved | ObjectsRemovedEvent | Emitted when objects are removed. `source` is set when an agent made the change. |
| objectsUpdated | ObjectsUpdatedEvent | Emitted when objects are updated. `objects` lists them as `{ object, changedProperties }`. `source` is set when an agent made the change. Changed data of a [widget](./objects.md#widget-object) has `'data'` in `changedProperties`. |
| objectsInViewportChange | UpmadeBaseObject[] | Emitted when visible objects change (after pan/zoom) |
| objectsSelectionChange | void | Emitted when selected objects change |
| undoStateChange | UpmadeUndoState | Emitted when undo/redo availability changes |
| viewportChange | UpmadeViewportState | Emitted on pan, zoom, or resize |
| workspacesChange | UpmadeWorkspace[] | Emitted when workspaces are created, updated, or deleted |

---

## Object

### Props

| Property | Type | Description |
|----------|------|-------------|
| objectConfig | UpmadeObjectConfig | Configures how objects behave, in one place for all objects: which objects get a titlebar, and which can be rotated or resized. Each option is a boolean or a function of the object. Widgets have a titlebar and can't be rotated unless you set `hasTitlebar` or `isRotatable`. See [Configuring Objects](../fundamentals/objects.md#configuring-objects). |

### Methods

#### addObject

Adds a new object to the canvas. The object is automatically assigned an ID, core reference, and z-index.

```ts
addObject<T extends UpmadeBaseObject>(object: T): Promise<T | null>
```

#### addObjects

Adds multiple objects in one undo step and render cycle.

```ts
addObjects<T extends UpmadeBaseObject>(objects: T[]): Promise<T[]>
```

#### removeObject

Removes an object from the canvas.

```ts
removeObject<T extends UpmadeBaseObject>(object: T): Promise<T | null>
```

#### removeObjects

Removes multiple objects in one batch operation.

```ts
removeObjects<T extends UpmadeBaseObject>(objects: T[]): Promise<T[]>
```

#### updateObject

Updates properties of an existing canvas object. The `data` of a [widget](./objects.md#widget-object) is merged like with [updateWidget](#updatewidget), and the promise rejects with an [`UpmadeWidgetError`](./editor.md#upmadewidgeterror) if it doesn't fit the widget.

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
getAllObjects<T extends UpmadeBaseObject>: Promise<T[]>
```

#### findObjects

Returns all objects matching the given predicate. Excludes internal selection-related objects.

```ts
findObjects<T extends UpmadeBaseObject>(predicate: (obj: UpmadeBaseObject) => boolean): Promise<T[]>
```

#### getObjectsTotalCount

Returns the total number of objects on the canvas.

```ts
getObjectsTotalCount: Promise<number>
```

#### getObjectsInViewport

Returns all objects currently visible within the viewport bounds.

```ts
getObjectsInViewport: Promise<UpmadeBaseObject[]>
```

---

## Selection

### Methods

#### getSelectedObjects

Returns the currently selected objects. Returns an empty array if nothing is selected.

```ts
getSelectedObjects: Promise<UpmadeBaseObject[]>
```

#### selectObjects

Programmatically selects the given objects. Switches to the selection tool automatically.

```ts
selectObjects(objects: UpmadeBaseObject[]): Promise<void>
```

#### selectAllObjectsInViewport

Selects all objects currently visible in the viewport. Switches to the selection tool automatically.

```ts
selectAllObjectsInViewport: Promise<void>
```

#### clearSelection

Deselects all currently selected objects.

```ts
clearSelection: Promise<void>
```

#### triggerSelectionChange

Manually triggers the `objectsSelectionChange` event.

```ts
triggerSelectionChange: Promise<void>
```

---

## Viewport & Navigation

### Methods

#### getViewport

Returns the current viewport state including position, scale, and dimensions.

```ts
getViewport: Promise<UpmadeViewportState>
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

Pans to an object without changing scale.

```ts
panToObject(object: UpmadeBaseObject): Promise<void>
```

#### zoomTo

Zooms the viewport to the given scale. Optionally centers on a world point; if omitted, zooms around the viewport center.

```ts
zoomTo(scale: number, worldX?: number, worldY?: number): Promise<void>
```

#### zoomIn

Zooms in by one configured step: `zoomIn(): Promise<void>`.

#### zoomOut

Zooms out by one configured step: `zoomOut(): Promise<void>`.

#### centerObjectInViewport

Pans and zooms the viewport to center on the given object.

```ts
centerObjectInViewport(object: UpmadeBaseObject): Promise<UpmadeBaseObject>
```

#### centerObjects

Centers the combined bounds of supplied objects: `centerObjects(objects: UpmadeBaseObject[]): Promise<void>`.

#### centerAllObjects

Centers the combined bounds of all objects: `centerAllObjects(): Promise<void>`.

#### backToContent

Pans and zooms the viewport to fit the nearest content, with padding. Useful when the user has panned away from all objects.

```ts
backToContent: Promise<boolean>
```

Returns `true` if content was found and the viewport was adjusted, `false` otherwise.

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

### Methods

#### setActiveWorkspace

Switches the active workspace shown in the engine by ID.

```ts
setActiveWorkspace(id: string): Promise<void>
```

#### createWorkspace

Creates a new workspace and emits a `workspacesChange` event. Accepts an `UpmadeWorkspace` instance.

```ts
createWorkspace(workspace: UpmadeWorkspace): Promise<UpmadeWorkspace | null>
```

#### updateWorkspace

Applies a workspace as declared and emits a `workspacesChange` event. Metadata and viewport are always applied. When `workspace.objects` is set it is treated as the complete desired object set: objects are matched by ID, unknown IDs are added, known IDs are updated, and objects missing from the list are removed. Leave `objects` `undefined` to keep the current objects, or pass `[]` to remove them all. Updating the objects of a workspace that is not currently active requires a configured sync provider. Widgets that stay on the board keep running: only what differs in their data is written.

```ts
updateWorkspace(workspace: UpmadeWorkspace): Promise<void>
```

#### deleteWorkspace

Deletes a workspace and emits a `workspacesChange` event.

```ts
deleteWorkspace(workspace: UpmadeWorkspace): Promise<void>
```

#### getWorkspaces

Returns all available workspaces.

```ts
getWorkspaces: Promise<UpmadeWorkspace[]>
```

#### getActiveWorkspace

Returns the currently active workspace.

```ts
getActiveWorkspace: Promise<UpmadeWorkspace>
```

#### getIsPublic

Returns whether the active workspace is public: `getIsPublic(): Promise<boolean>`.

#### loadSharedWorkspace

Loads a shared workspace: `loadSharedWorkspace(workspaceId: string): Promise<void>`.

#### reinitSync

Reinitializes the active synchronization provider: `reinitSync(): Promise<void>`.

---

## Tool Management

### Methods

#### registerTool

Registers a new drawing tool with the engine.

```ts
registerTool(
  toolName: string,
  toolClass: any,
  toolConfig?: UpmadeBrushToolConfig | UpmadeLineToolConfig | UpmadeTextToolConfig | UpmadeShapeToolConfig | UpmadeWidgetToolConfig
): Promise<UpmadeBaseTool | null>
```

#### setActiveTool

Switches the active drawing tool. Deactivates the current tool and clears any selection.

```ts
setActiveTool(toolName: string): Promise<void>
```

#### disable

Disables all user interaction with the engine (pointer, keyboard, etc.).

```ts
disable: Promise<void>
```

#### enable

Re-enables user interaction after a call to `disable`.

```ts
enable: Promise<void>
```

---

## Clipboard & Editing

### Methods

#### copy

Copies the currently selected objects to the internal clipboard.

```ts
copy: Promise<void>
```

#### cut

Cuts selected objects to the clipboard.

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
delete: Promise<void>
```

---

## Ordering

### Methods

#### bringForward

Moves an object one layer forward in the z-order, past the next layer above it. If omitted, applies to the current selection and moves each selected layer. A group is one layer, so all of its children move together; a grouped object moves within its group.

```ts
bringForward(object?: UpmadeBaseObject): Promise<void>
```

#### sendBackward

Moves an object one layer backward in the z-order, past the next layer below it. If omitted, applies to the current selection and moves each selected layer. A group is one layer, so all of its children move together; a grouped object moves within its group.

```ts
sendBackward(object?: UpmadeBaseObject): Promise<void>
```

#### bringToFront

Moves an object to the very front of the z-order. If omitted, applies to the current selection, keeping the relative order of the selected layers. A group moves together with all of its children; a grouped object moves to the front of its group.

```ts
bringToFront(object?: UpmadeBaseObject): Promise<void>
```

#### sendToBack

Moves an object to the very back of the z-order. If omitted, applies to the current selection, keeping the relative order of the selected layers. A group moves together with all of its children; a grouped object moves to the back of its group.

```ts
sendToBack(object?: UpmadeBaseObject): Promise<void>
```

---

## Alignment

### Methods

#### alignObjects

Aligns the currently selected objects according to the specified alignment.

```ts
alignObjects(alignment: UpmadeAlignment): Promise<void>
```

Alignment values: `StartHorizontal`, `CenterHorizontal`, `EndHorizontal`, `StartVertical`, `CenterVertical`, `EndVertical`.

---

## Grouping

### Methods

#### group

Creates a group (`UpmadeGroup`) from the given objects. Requires at least two objects. They become one layer at the position of the topmost object, in a single undoable step. Objects are resolved by id, so stale references work; objects that are not in the active workspace are skipped with a console warning. Objects inside a common group are grouped within it; objects from different groups are grouped at the level that contains all of them. Selected objects that end up in the group are replaced by the group in the selection. Resolves to the created group, or `null` (with a console warning) when fewer than two objects could be grouped. To group the current selection, pass `await getSelectedObjects()`.

```ts
group(objects: UpmadeBaseObject[]): Promise<UpmadeGroup | null>
```

#### ungroup

Ungroups the given groups. Their children become individual objects again and keep their stacking order; the children of a nested group stay in its parent group. All groups are dissolved in a single undoable step. Groups are resolved by id, so stale references work; entries that are not an `UpmadeGroup` or not in the active workspace are skipped with a console warning. Dissolved groups in the selection are replaced by their children. Resolves to the extracted children. To ungroup the current selection, pass the `UpmadeGroup` objects from `await getSelectedObjects()`.

```ts
ungroup(groups: UpmadeGroup[]): Promise<UpmadeBaseObject[]>
```

---

## Undo & Redo

### Methods

#### undo

Undoes the last action.

```ts
undo: Promise<void>
```

#### redo

Redoes the last undone action.

```ts
redo: Promise<void>
```

---

## Export & Import

### Methods

#### getScreenshot

Captures a screenshot of the current viewport as a data URL. In this and all other pictures, a [widget](../advanced/widgets.md) is a card with its icon and title.

```ts
getScreenshot(format?: 'png' | 'svg'): Promise<string>
```

#### exportViewportAsPng

Exports the current viewport as a PNG file and triggers a browser download.

```ts
exportViewportAsPng: Promise<void>
```

#### exportViewportAsSvg

Exports the current viewport as an SVG file and triggers a browser download.

```ts
exportViewportAsSvg: Promise<void>
```

#### canExportSelectedObjectAs

Checks whether the selected object supports a format: `canExportSelectedObjectAs(format: UpmadeExportFormat): Promise<boolean>`.

#### exportSelectedObject

Exports the selected object: `exportSelectedObject(format: UpmadeExportFormat): Promise<void>`.

#### getSelectedObjectSupportedExportFormats

Returns supported selected-object formats: `getSelectedObjectSupportedExportFormats(): Promise<UpmadeExportFormat[]>`.

#### exportAsJson

Serializes the current workspace, including the data of widgets: `exportAsJson(): Promise<string>`.

#### importFromJson

Imports a serialized workspace: `importFromJson(json: string): Promise<void>`.

#### loadObjectsFromJson

Loads serialized objects: `loadObjectsFromJson(json: string): Promise<number>`. Widgets are loaded with their data, also those that aren't registered.

#### downloadAsJson

Downloads the current workspace: `downloadAsJson(filename?: string): Promise<void>`.

#### importFromFile

Opens a file picker and imports a workspace: `importFromFile(): Promise<void>`.

---

## Localization & Settings

### Props

| Property | Type | Description |
|----------|------|-------------|
| fallbackLocale | LocaleCode | Locale used to resolve terms missing from the active locale. |
| locale | LocaleCode | Current locale code applied to the engine. |
| locales | UpmadeLocale[] | Available locale definitions with optional term overrides. |
| theme | ThemeName | Current theme applied to the engine. |
| themes | UpmadeTheme[] | Available themes for the engine. |

### Methods

#### registerLocales

Registers locale definitions: `registerLocales(locales: UpmadeLocale[]): Promise<void>`.

#### setLocale

Sets the active locale: `setLocale(code: LocaleCode): Promise<void>`.

#### getLocale

Returns the active locale: `getLocale(): Promise<LocaleCode>`.

#### getAvailableLocales

Returns available locale codes: `getAvailableLocales(): Promise<LocaleCode[]>`.

#### getAvailableLocaleOptions

Returns available code/label options: `getAvailableLocaleOptions(): Promise<{ code: LocaleCode; label: string }[]>`.

#### t

Resolves a localized term: `t(key: UpmadeTermKey, vars?: UpmadeTermVars): Promise<string>`.

#### getResolvedTerms

Returns all resolved terms: `getResolvedTerms(): Promise<Partial<Record<UpmadeTermKey, string>>>`.

#### saveSettings

Persists settings: `saveSettings(settings: UpmadeSettingsConfig): Promise<void>`.

#### loadSettings

Loads persisted settings: `loadSettings(): Promise<Partial<UpmadeSettingsConfig> | null>`.

## Context Menu & Lifecycle

### Props

| Property | Type | Description |
|----------|------|-------------|
| assetStorageConfig | UpmadeAssetStorageConfig | Configuration for binary asset storage providers. |
| cursorTarget | HTMLElement | Element to apply cursor styles to. |
| debugInfo | UpmadeDebugInfo | Controls visible debug overlays. |
| editorId | string | Identifier for namespacing storage keys across engine instances. |
| globalContextMenuItems | ContextMenuItem[] | Items shown on the canvas background context menu. |
| isWatermarkVisible | boolean | Show or hide the upmade.io watermark (default `true`). Keeping it visible helps support the project. |
| lockDrawingScale | boolean | Keeps drawn objects at a fixed visual size across zoom levels. |
| objectContextMenuItems | ContextMenuItem[] | Items shown for selected objects. Each item can build its submenu from the selected objects with `getChildren`. |

### Events

| Event | Payload Type | Description |
|-------|--------------|-------------|
| contextMenuStateChange | UpmadeContextMenuState | Emitted when context-menu state changes. |
| isEngineReady | UpmadeEngineState | Emitted when the engine is ready for interaction. |
| longpress | PointerEvent | Emitted on touch or pen long-press. |
| notificationsChange | UpmadeNotification | Emitted when notifications change. |

### Methods

#### openContextMenu

Opens a context menu: `openContextMenu(options: { x: number; y: number; objectId?: string }): Promise<void>`.

#### hideContextMenu

Hides the context menu: `hideContextMenu(): Promise<void>`.

#### getDisplayableShortcuts

Returns shortcuts without actions or conditions: `getDisplayableShortcuts(): Promise<Omit<UpmadeShortcut, "action" | "condition">[]>`.

#### beginSceneBootstrap

Starts scene bootstrap and hides the scene: `beginSceneBootstrap(): Promise<void>`.

#### endSceneBootstrap

Ends scene bootstrap: `endSceneBootstrap(): Promise<void>`.

## Agents

Agents are participants on the canvas that are driven by code, for example an AI assistant. Each agent is a [`UpmadeAgent`](./agent.md) with its own cursor, actions, and undo history. See [Agents](../advanced/ai-agents.md) for a guide. When the editor shares presence, collaborators see its agents, and it shows theirs; see [Presence](./agent.md#presence).

### Props

| Property | Type | Description |
|----------|------|-------------|
| chatSession | UpmadeChatSession | A [chat session](./chat-session.md) whose tools act on this canvas. Its agent, if any, is added here. A session that is replaced finishes its running prompt first. See [AI Chat](../advanced/ai-chat.md). |

### Events

| Event | Payload Type | Description |
|-------|--------------|-------------|
| agentsChange | UpmadeAgentsChangeEvent | Emitted when agents are added or removed, or when their name, color, avatar, status, visibility, or activity changes, in this editor or in the editor of a collaborator. Lists the agents of this editor first, then the agents of collaborators (`isRemote: true`). Never emitted for plain cursor motion. |

### Methods

#### addAgent

Adds an agent and shows its cursor. Adding the same agent again does nothing. An agent belongs to one editor at a time; an agent of an editor that was removed from the page moves here. Call it after the engine emitted `isEngineReady`. Rejects for a value that is not an `UpmadeAgent`, for a second agent with the same ID, and for an agent of another editor.

```ts
addAgent(agent: UpmadeAgent): Promise<UpmadeAgent>
```

#### removeAgent

Removes an agent, given the agent or its ID: its running action is rolled back, its queued actions resolve with `'agent-removed'`, and its cursor and history are dropped. The agent can be added again. While an `agentHome` is set, the cursor first flies back behind it and the agent is removed when it gets there; it accepts no actions on the way, and adding it again keeps it. The promise resolves once the agent is gone. `immediate: true` removes it at once. Resolves with `false` if the agent was not added.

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
| objectTitlebar | UpmadeObjectTitlebarConfig | Content of the titlebar rendered above every object for which `objectConfig.hasTitlebar` is true. The same configuration applies to all objects. If unset, only [widgets](../advanced/widgets.md#titlebar-and-rotation) have a titlebar. See [Object Titlebar](../fundamentals/controls.md#object-titlebar). |

### Events

| Event | Payload Type | Description |
|-------|--------------|-------------|
| cursorLabelAction | UpmadeCursorLabelActionEvent | Emitted when a button on a cursor label is clicked, after the button's `onClick`: the "X" that removes an agent (`actionId: 'remove'`), an agent's `cursorActions`, or `userCursorActions`. `detail` has `actionId`, `cursorKind` (`'agent'` or `'user'`), `agentId` or `userId` and `clientId`, and the button's `anchorRect`. |
| cursorLabelClick | UpmadeCursorLabelClickEvent | Emitted when the label of a local agent's cursor is clicked (not one of its buttons), with `cursorKind: 'agent'` and the `agentId`. Such labels take the pointer for it. |
| objectTitlebarAction | UpmadeObjectTitlebarActionEvent | Emitted when a button in an object titlebar is clicked or a menu item of a titlebar menu is selected, in addition to calling the optional `action` callback of the button or menu item. |
| objectTitlebarMenuStateChange | UpmadeObjectTitlebarMenuState | Emitted when a titlebar menu opens or closes. Contains the resolved menu items and the menu button as `anchor`, so that a host can render the menu. `<UpmadeEditor>` renders titlebar menus itself and does not re-emit this event. |

### Methods

#### closeObjectTitlebarMenu

Closes the open titlebar menu, if any.

```ts
closeObjectTitlebarMenu(): Promise<void>
```

#### selectObjectTitlebarMenuItem

Selects a menu item of the open titlebar menu. Closes the menu, calls the menu item's `action`, and emits `objectTitlebarAction` with the `id` of the menu as `elementId` and `menuItemId`. Does nothing if no menu is open or the menu item is hidden or disabled.

```ts
selectObjectTitlebarMenuItem(menuItemId: string): Promise<void>
```

Use [updateObject](#updateobject) to change the `name` of an existing object.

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
| widgets | readonly UpmadeWidgetRegistration[] | The widgets that the board can show. Each item is a widget's definition, as its package exports it, or [`UpmadeWidgetOptions`](./editor.md#upmadewidgetoptions) with more settings. If two items have the same ID, the first one counts. Pass a new array to change it. Widgets on the board only reload if their own registration is different: the definition, the approved servers, or the names of the services. |

### Events

No widget-specific events. [`objectsUpdated`](#object) also reports changed data.

### Methods

A widget is passed as the object or as its ID. All methods reject with an [`UpmadeWidgetError`](./editor.md#upmadewidgeterror) if something goes wrong, and change nothing then.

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

#### getRegisteredWidgets

Returns the registered widgets in the order of `widgets`, with texts in the current locale. Use it to build a menu of your own.

```ts
getRegisteredWidgets(): Promise<UpmadeWidgetInfo[]>
```

#### insertWidget

Inserts a registered widget by its ID, like the menus of the editor do: in the middle of the view, selected, and no larger than the visible part of the canvas if its minimum size allows that. Use it for a menu of your own. To choose the place, size, and data, call [addWidget](#addwidget) instead.

```ts
insertWidget(widget: string): Promise<UpmadeWidgetObject | null>
```

### Types

#### UpmadeWidgetInfo

A registered widget, as [getRegisteredWidgets](#getregisteredwidgets) returns it.

| Property | Type | Description |
|----------|------|-------------|
| description | string | What the widget is for. |
| icon | string | A `data:image/` URL, or the name of an [icon](./icons.md). |
| id | string | The ID of the definition. |
| isInsertable | boolean | Whether menus should offer the widget, see `insertable` of [`UpmadeWidgetOptions`](./editor.md#upmadewidgetoptions). |
| size | `{ width: number; height: number }` | The widget's own size, in pixels. |
| title | string | The name of the widget. |
