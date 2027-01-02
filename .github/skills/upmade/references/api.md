# Upmade component API

Source version: @upmade/engine and @upmade/editor 0.7.3.

Generated from Stencil docs JSON. For framework bindings, use the matching setup and events references.

## <upmade-engine>

### Props

| Name | Type | Required | Description |
| --- | --- | --- | --- |
| activeAgentId | string |  | The ID of the agent the user works with, e.g. the one a chat box addresses: its cursor never fades out, and the cursor of the agent it replaces fades out at once (unless that one is at work). The cursors of other agents fade out once they have been idle for \`--upmade-agentic-cursor-fade-delay\` (3.5s by default). The editor sets it to the agent selected above its chat box. |
| activeWorkspaceId | string |  | Optional workspace ID to load. If provided, the engine will look up and load this workspace by ID. |
| agentHome | HTMLElement |  | An element on top of the engine that agents come out from behind when added and go back behind when removed, e.g. a chat box: added agents appear at its center and fly out to just above it, removed agents fly back there before they disappear, and cursors are hidden while behind it. The editor sets it to its chat box. Unset, agents appear at the viewport center and disappear where they are. |
| assetStorageConfig | UpmadeAssetStorageConfig |  | Configuration for binary asset storage (e.g., images). The Yjs document only persists asset ids; the actual bytes are stored by the providers listed here. Defaults to IndexedDB-only storage. To support cross-device image sync alongside a networked sync provider (Hocuspocus, WebSocket), configure at least one remote asset provider such as \`HttpAssetProvider\` or \`PresignedAssetProvider\`. |
| chatSession | UpmadeChatSession |  | A chat session bound to this engine: its tools act on this canvas. With an agent, the agent is added here. A session replaced by another one is unbound once its running prompt ends. |
| cursorTarget | HTMLElement |  | The HTML element to apply cursor styles to. Defaults to \`document.body\` if not set. |
| debugInfo | UpmadeDebugInfo |  | Debug info display options controlling which debug overlays are visible |
| editorId | string |  | Optional unique identifier for namespacing storage keys across multiple editor instances. |
| fallbackLocale | "de" \| "en" \| "fr" \| string & {} |  | The locale used to resolve terms missing from the active locale. |
| globalContextMenuItems | ContextMenuItem[] |  | Context menu items shown when right-clicking the canvas background. |
| isPanningEnabled | boolean |  | When false, non-modified wheel events do not pan the viewport. |
| isWatermarkVisible | boolean |  | Whether the Upmade watermark (the Upmade mark and "upmade.io") is shown. Keeping it visible helps support the project. |
| isZoomingEnabled | boolean |  | When false, Ctrl+wheel events do not zoom the viewport. |
| locale | "de" \| "en" \| "fr" \| string & {} |  | The current locale (language) code to apply to the editor, e.g. 'en', 'de', 'fr'. |
| locales | UpmadeLocale[] |  | An array of available locale definitions (with optional partial term overrides). Replaces the built-in locale set (en/de/fr) when provided, even if empty. |
| lockDrawingScale | boolean |  | When true, objects are drawn at a fixed visual size regardless of zoom level |
| objectConfig | UpmadeObjectConfig |  | Configures how objects behave, in one place for all objects: which objects get a titlebar, and which can be rotated or resized. Each option is a boolean or a function of the object. |
| objectContextMenuItems | ContextMenuItem[] |  | Context menu items shown when right-clicking a selected object. |
| objectTitlebar | UpmadeObjectTitlebarConfig |  | Content of the titlebar rendered above every object for which \`objectConfig.hasTitlebar\` is true. The same configuration applies to all objects. Leave unset to disable titlebars. |
| scaleMax | number |  | Maximum zoom scale allowed. Clamped to the absolute maximum defined by the engine. |
| scaleMin | number |  | Minimum zoom scale allowed. Clamped to the absolute minimum defined by the engine. |
| syncConfig | UpmadeSyncConfig |  | Configuration for real-time synchronization providers (e.g., IndexedDB, WebSocket). |
| theme | "dark" \| "light" \| string & {} |  | The current theme to apply to the editor |
| themes | UpmadeTheme[] |  | An array of available themes for the editor. |
| tools | UpmadeToolDefinition[] |  | Tool definitions to register with this engine instance. |
| user | IUpmadeUser |  | The current user for awareness broadcasting (name, id, cursor position). |
| userCursorActions | UpmadeCursorLabelAction[] |  | Buttons after the name or status on collaborators' cursor labels, e.g. to follow a user. None by default. Clicks call the action's \`onClick\` and emit \`cursorLabelAction\`. |
| userStatus | string |  | What the current user is doing, e.g. \`'typing…'\` or a message they typed. Collaborators see it in place of the user's name on the cursor label, like an agent's status; unset or \`''\` shows the name. |
| viewportBoundaryBottom | number |  | Bottom boundary of the viewport in world coordinates. Objects beyond this Y position cannot be panned to. |
| viewportBoundaryLeft | number |  | Left boundary of the viewport in world coordinates. Objects beyond this X position cannot be panned to. |
| viewportBoundaryRight | number |  | Right boundary of the viewport in world coordinates. Objects beyond this X position cannot be panned to. |
| viewportBoundaryTop | number |  | Top boundary of the viewport in world coordinates. Objects beyond this Y position cannot be panned to. |
| widgets | readonly UpmadeWidgetRegistration[] |  | The widgets that can be used on the board: packages built with \`@upmade/widget-kit\`, or \`{ widget, network, services }\` to approve the servers and services one asks for. Widgets on the board whose package is missing keep their data and show a placeholder. |
| workspaces | UpmadeWorkspace[] |  | Authoritative workspace catalog for this engine instance. When provided, provider-only workspaces are hidden but not deleted. |

### Methods

| Name | Signature | Description |
| --- | --- | --- |
| addAgent | addAgent(agent: UpmadeAgent) => Promise<UpmadeAgent> | Adds an agent and shows its cursor. Adding the same agent again does nothing. An agent belongs to one editor at a time; an agent of an editor that was removed from the page moves here. |
| addObject | addObject<T extends UpmadeBaseObject>(object: T) => Promise<T \| null> | Adds a new object to the canvas. The object will be assigned an ID, core reference, and z-index automatically. |
| addObjects | addObjects<T extends UpmadeBaseObject>(objects: T[]) => Promise<T[]> | Adds multiple objects to the canvas in a single batch operation. All objects are inserted within one Yjs transaction (single undo step), triggering only one rerender cycle. Intended for programmatic streaming scenarios where per-object overhead would cause stutter. |
| addWidget | addWidget<T extends UpmadeWidgetTypes>(widget: UpmadeWidgetDefinition<T> \| string, options?: UpmadeWidgetCreateOptions<T>) => Promise<UpmadeWidgetObject<T> \| null> | Adds a widget to the canvas. |
| alignObjects | alignObjects(alignment: UpmadeAlignment) => Promise<void> | Aligns the currently selected objects according to the specified alignment. |
| backToContent | backToContent() => Promise<boolean> | Pans and zooms the viewport to fit the nearest content, with padding. Useful when the user has panned away from all objects. |
| beginSceneBootstrap | beginSceneBootstrap() => Promise<void> | Starts a scene bootstrap phase by hiding the scene immediately. |
| bringForward | bringForward(object?: UpmadeBaseObject<any>) => Promise<void> | Moves an object, or each selected layer, one layer forward in the z-order, past the next layer above it. A group is one layer: all of its children move together. A grouped object moves within its group. |
| bringToFront | bringToFront(object?: UpmadeBaseObject<any>) => Promise<void> | Moves an object, or the selected layers, to the very front of the z-order, keeping the relative order of the moved layers. A group moves together with all of its children; a grouped object moves to the front of its group. |
| callWidget | callWidget<T extends UpmadeWidgetTypes, K extends UpmadeWidgetCallableAction<T>>(widget: UpmadeWidgetObject<T> \| string, action: K, input: UpmadeWidgetActionInput<T, K>, options?: { signal?: AbortSignal; }) => Promise<UpmadeWidgetActionOutput<T, K>> | Runs one of a widget's actions. What it changes is one undo step. The widget doesn't have to be visible. |
| canExportSelectedObjectAs | canExportSelectedObjectAs(format: UpmadeObjectExportFormat) => Promise<boolean> | Checks whether the currently selected object supports a specific export format. Returns false when none or multiple objects are selected. |
| cancelImportFromFile | cancelImportFromFile() => Promise<void> | Cancels an active file picker opened by importFromFile. |
| centerAllObjects | centerAllObjects(animate?: boolean) => Promise<boolean> | Pans and zooms the viewport to fit ALL objects on the canvas, including those not currently rendered. Calculates the combined bounding box of all objects and centers the viewport to show them. |
| centerObjectInViewport | centerObjectInViewport(object: UpmadeBaseObject) => Promise<UpmadeBaseObject<HTMLElement \| SVGElement>> | Pans and zooms the viewport to center on the given object. |
| centerObjects | centerObjects(objects: UpmadeBaseObject[], animate?: boolean) => Promise<boolean> | Pans and zooms the viewport to fit the provided objects. Calculates the combined bounding box of the given objects and centers the viewport to show them. |
| clearObjectElementHighlights | clearObjectElementHighlights(objectId?: string) => Promise<void> | Removes element highlights. |
| clearSelection | clearSelection() => Promise<void> | Deselects all currently selected objects. |
| closeObjectTitlebarMenu | closeObjectTitlebarMenu() => Promise<void> | Closes the open object titlebar menu, if any. |
| configureLocales | configureLocales(locales?: UpmadeLocale[]) => Promise<void> | Declaratively configures the full locale catalog, replacing the available locale set. Pass \`undefined\` to restore the built-in locales (en/de/fr). |
| copy | copy() => Promise<void> | Copies the currently selected objects to the internal clipboard. |
| createWorkspace | createWorkspace(workspace: UpmadeWorkspace) => Promise<UpmadeWorkspace \| null> | Creates a new workspace and emits a \`workspacesChange\` event. Emits \`activeWorkspaceChange\` if the created workspace is activated. |
| cut | cut() => Promise<void> | Cuts the currently selected objects to the internal clipboard (deletes them from the canvas). |
| delete | delete() => Promise<void> | Deletes the currently selected objects from the canvas. |
| deleteWorkspace | deleteWorkspace(workspace: UpmadeWorkspace) => Promise<void> | Deletes a workspace and emits a \`workspacesChange\` event. |
| disable | disable() => Promise<void> | Disables all user interaction with the engine (pointer, keyboard, etc.). |
| downloadAsJson | downloadAsJson(filename?: string) => Promise<void> | Exports the current workspace as a JSON file and triggers a browser download. |
| enable | enable() => Promise<void> | Re-enables user interaction after a call to \`disable()\`. |
| endSceneBootstrap | endSceneBootstrap() => Promise<void> | Ends a scene bootstrap phase by fading the scene back in. |
| exportAsJson | exportAsJson() => Promise<string> | Exports the current workspace and all its objects as a JSON string. The exported data includes workspace metadata (id, name, viewport) and all canvas objects. Unknown objects are exported as they are stored. A warning names them, as the export may lack some of their data. |
| exportSelectedObject | exportSelectedObject(format: UpmadeObjectExportFormat) => Promise<void> | Exports the currently selected object in the requested format and triggers a file download. Only supports single selection. |
| exportViewportAsPng | exportViewportAsPng() => Promise<void> | Exports the current viewport as a PNG file and triggers a browser download. |
| exportViewportAsSvg | exportViewportAsSvg() => Promise<void> | Exports the current viewport as an SVG file and triggers a browser download. |
| exportWidget | exportWidget<T extends UpmadeWidgetTypes>(widget: UpmadeWidgetObject<T> \| string, format: UpmadeWidgetExportFormat<T>) => Promise<File> | Runs one of a widget's exports. Doesn't download the file. |
| findObjects | findObjects<T extends UpmadeBaseObject>(predicate: (obj: UpmadeBaseObject<Element>) => boolean) => Promise<T[]> | Returns all objects that match the given predicate function. Excludes internal selection-related objects (selection groups and selection boxes). |
| getActiveWorkspace | getActiveWorkspace() => Promise<UpmadeWorkspace> | Returns the currently active workspace. |
| getAgent | getAgent(id: string) => Promise<UpmadeAgent \| null> | Returns an added agent by its ID. |
| getAgents | getAgents() => Promise<UpmadeAgent[]> | Returns the added agents. |
| getAllObjects | getAllObjects<T extends UpmadeBaseObject>() => Promise<T[]> | Returns all objects on the canvas across all layers. |
| getAvailableLocaleOptions | getAvailableLocaleOptions() => Promise<{ code: LocaleCode; label: string; }[]> | Gets the list of available locales as \`{ code, label }\` options for a selector. |
| getAvailableLocales | getAvailableLocales() => Promise<LocaleCode[]> | Gets the list of available locale codes (built-in and registered). |
| getDisplayableShortcuts | getDisplayableShortcuts() => Promise<Omit<UpmadeShortcut, "action" \| "condition">[]> | Returns all registered keyboard shortcuts (without action/condition) for display in a help UI. |
| getIsPublic | getIsPublic() => Promise<boolean> | Gets whether the active workspace is publicly accessible. |
| getLocale | getLocale() => Promise<LocaleCode> | Gets the currently active locale code. |
| getObjectById | getObjectById<T extends UpmadeBaseObject>(id: string) => Promise<T \| null> | Retrieves a canvas object by its unique ID. |
| getObjectsInViewport | getObjectsInViewport() => Promise<UpmadeBaseObject[]> | Returns all objects currently visible within the viewport bounds. |
| getObjectsTotalCount | getObjectsTotalCount() => Promise<number> | Returns the total number of objects on the canvas. |
| getRegisteredWidgets | getRegisteredWidgets() => Promise<UpmadeWidgetInfo[]> | The widgets of the \`widgets\` prop that can be used, with their texts in the active locale, e.g. for an own insert menu. |
| getRemoteAgents | getRemoteAgents() => Promise<UpmadeRemoteAgentPresence[]> | Returns the agents of collaborators, as shared through presence. |
| getResolvedTerms | getResolvedTerms() => Promise<Partial<Record<UpmadeTermKey, string>>> | Resolves every known term key for the active locale into a flat map. Useful for UI layers that need to localize many strings at once. |
| getScreenshot | getScreenshot(format?: "png" \| "svg") => Promise<string \| null> | Captures a screenshot of the current viewport as a data URL. |
| getSelectedObjectSupportedExportFormats | getSelectedObjectSupportedExportFormats() => Promise<UpmadeObjectExportFormat[]> | Returns export formats supported by the currently selected object. Only returns formats when exactly one object is selected. |
| getSelectedObjects | getSelectedObjects() => Promise<UpmadeBaseObject<any>[]> | Returns the currently selected objects. Returns an empty array if nothing is selected. |
| getTool | getTool(toolName: string) => Promise<UpmadeBaseTool \| null> | Returns a tool registered in this engine instance. |
| getViewport | getViewport() => Promise<UpmadeViewportState> | Returns the current viewport state including position, scale, and dimensions. |
| getWorkspaces | getWorkspaces() => Promise<UpmadeWorkspace[]> | Returns all available workspaces. |
| group | group(objects: UpmadeBaseObject<any>[]) => Promise<UpmadeGroup \| null> | Creates a group (\`UpmadeGroup\`) from the given objects. Requires at least two objects. The grouped objects become one layer at the position of the topmost object, as a single undoable step. Objects are resolved by id, so stale references work. Objects that are not in the active workspace are skipped with a console warning. Objects inside a common group are grouped within it; objects from different groups are grouped at the level that contains all of them. An object passed together with one of its ancestor groups is grouped as part of that ancestor. Selected objects that end up in the group are replaced by the group in the selection. To group the current selection, pass \`await getSelectedObjects()\`. |
| hasObjects | hasObjects() => Promise<boolean> | Returns whether the canvas holds any objects, not counting the selection UI (selection groups and boxes). Cheaper than \`getAllObjects()\` when only that matters: it stops at the first object. |
| hideContextMenu | hideContextMenu() => Promise<void> | Hides the context menu and resets any associated selection state. |
| highlightObjectElements | highlightObjectElements(objectId: string, highlights: UpmadeObjectElementHighlight[]) => Promise<void> | Highlights elements inside an object's content, replacing its previous highlights. Highlights are local: they are neither saved nor shown to collaborators. |
| importFromFile | importFromFile() => Promise<void> | Opens a file picker dialog and imports the selected JSON file into the workspace. This method creates a hidden file input, triggers the browser's file chooser, reads the selected JSON file, and imports it using importFromJson. |
| importFromJson | importFromJson(json: string) => Promise<void> | Imports a workspace from a JSON string into a new workspace. Creates a new workspace with the imported data and automatically switches to it. Objects this version can't read are skipped with a warning. |
| insertWidget | insertWidget(widget: string) => Promise<UpmadeWidgetObject \| null> | Inserts a widget as the editor's menus do: in the middle of the view, no larger than what is visible of the canvas if its minimum size allows that, and selected. Use \`addWidget()\` to choose its place, size and data. |
| loadObjectsFromJson | loadObjectsFromJson(json: string) => Promise<number> | Loads objects from a workspace JSON string into the current workspace. Unlike importFromJson, this does not create a new workspace - it adds objects to the existing one. Useful for initializing a workspace with pre-existing content after the editor is ready. Objects this version can't read are skipped with a warning. |
| loadSettings | loadSettings() => Promise<Partial<UpmadeSettingsConfig> \| null> | Loads the persisted settings object from localStorage. |
| loadSharedWorkspace | loadSharedWorkspace(token: string) => Promise<void> | Loads a shared workspace by token. If the workspace exists locally, it switches to it. If it doesn't exist, it adds it to the local workspaces list and then switches to it. |
| openContextMenu | openContextMenu(options: { x: number; y: number; objectId?: string; }) => Promise<void> | Programmatically opens the context menu at a specified world-coordinate position. If \`objectId\` is provided and found, the object context menu is shown for that object. If no \`objectId\` is provided but a selection group already exists, the object context menu is shown. Otherwise, the global context menu is shown. |
| panTo | panTo(x: number, y: number) => Promise<void> | Pans the viewport to center on the given world coordinates without changing the scale. |
| panToObject | panToObject(object: UpmadeBaseObject) => Promise<void> | Pans the viewport to center on the given object without changing the zoom level. Unlike \`centerObjectInViewport\`, this moves the camera — not the object. |
| paste | paste(x: number, y: number) => Promise<void> | Pastes previously copied objects at the specified world coordinates. |
| queryObjectElements | queryObjectElements(objectId: string, selector: string, limit?: number) => Promise<UpmadeObjectElementInfo[]> | Describes the elements inside an object's content that match a CSS selector, in document order. The object must be mounted, which an iframe object is until it is removed, also outside the viewport. |
| redo | redo() => Promise<void> | Redoes the last undone action. |
| registerLocales | registerLocales(locales: UpmadeLocale[]) => Promise<void> | Registers additional locale definitions (with optional partial term overrides). |
| registerTool | registerTool(toolName: string, toolClass: any, toolConfig?: UpmadeToolConfig) => Promise<UpmadeBaseTool \| null> | Registers a new drawing tool with the engine. |
| reinitSync | reinitSync() => Promise<void> | Reinitializes sync by performing a full teardown and re-initialization. Destroys the current Yjs documents and providers, then rebuilds everything from the current syncConfig. Data reloads from IndexedDB nearly instantly. Call this after updating the syncConfig prop (e.g. after authentication state changes). |
| removeAgent | removeAgent(agent: UpmadeAgent \| string, options?: { immediate?: boolean; }) => Promise<boolean> | Removes an agent: its running action is rolled back, its queued actions resolve with \`'agent-removed'\`, and its cursor and history are dropped. The agent can be added again. With an \`agentHome\` (in the editor: the chat box), the cursor first flies back behind it; the promise resolves once the agent is gone. \`immediate: true\` removes it at once. |
| removeObject | removeObject<T extends UpmadeBaseObject>(object: T) => Promise<T \| null> | Removes an object from the canvas. |
| removeObjects | removeObjects<T extends UpmadeBaseObject>(objects: T[]) => Promise<T[]> | Removes multiple objects from the canvas in a single batch operation. All removals happen within one Yjs transaction (single undo step), triggering only one rerender cycle. Intended for programmatic streaming scenarios where per-object overhead would cause stutter. |
| saveSettings | saveSettings(settings: UpmadeSettingsConfig) => Promise<void> | Persists the given settings object to localStorage using the namespaced storage key. |
| screenToWorld | screenToWorld(x: number, y: number) => Promise<{ x: number; y: number; }> | Converts screen-relative pixel coordinates to world coordinates. |
| selectAllObjectsInViewport | selectAllObjectsInViewport() => Promise<void> | Selects all objects currently visible in the viewport. Switches to the selection tool automatically. |
| selectObjectTitlebarMenuItem | selectObjectTitlebarMenuItem(menuItemId: string) => Promise<void> | Selects an item of the open object titlebar menu: closes the menu, runs the item's \`action\` and emits \`objectTitlebarAction\` with the item's id as \`menuItemId\`. |
| selectObjects | selectObjects(objects: UpmadeBaseObject[]) => Promise<void> | Programmatically selects the given objects. Switches to the selection tool automatically. |
| sendBackward | sendBackward(object?: UpmadeBaseObject<any>) => Promise<void> | Moves an object, or each selected layer, one layer backward in the z-order, past the next layer below it. A group is one layer: all of its children move together. A grouped object moves within its group. |
| sendToBack | sendToBack(object?: UpmadeBaseObject<any>) => Promise<void> | Moves an object, or the selected layers, to the very back of the z-order, keeping the relative order of the moved layers. A group moves together with all of its children; a grouped object moves to the back of its group. |
| setActiveTool | setActiveTool(toolName: string) => Promise<void> | Switches the active drawing tool by its registered name. |
| setActiveWorkspace | setActiveWorkspace(id: string) => Promise<void> | Switches the active workspace in the engine by ID. |
| setLocale | setLocale(code: LocaleCode) => Promise<void> | Sets the active locale (language) and re-renders the UI. |
| setObjectElementPicking | setObjectElementPicking(objectId: string, enabled: boolean, options?: UpmadeObjectElementPickingOptions) => Promise<void> | Turns element picking on or off for an object whose content has elements, such as an iframe object. While picking, the element under the pointer is highlighted, and a click emits \`objectElementPick\` instead of reaching the content. Picking works while the object is interactive, which it is while selected. |
| setViewport | setViewport(x: number, y: number, scale: number) => Promise<void> | Sets the viewport to center on the given world coordinates at the specified scale. |
| t | t(key: UpmadeTermKey, vars?: UpmadeTermVars) => Promise<string> | Resolves a term key to its translated string for the active locale. |
| triggerSelectionChange | triggerSelectionChange() => Promise<void> | Manually triggers the \`objectsSelectionChange\` event. |
| undo | undo() => Promise<void> | Undoes the last action. |
| ungroup | ungroup(groups: UpmadeGroup[]) => Promise<UpmadeBaseObject<any>[]> | Ungroups the given groups. Their children become individual objects again and keep their stacking order; the children of a nested group stay in its parent group. All groups are dissolved in a single undoable step. Groups are resolved by id, so stale references work. Entries that are not an \`UpmadeGroup\` or not in the active workspace are skipped with a console warning. Dissolved groups in the selection are replaced by their children. To ungroup the current selection, pass the \`UpmadeGroup\` objects from \`await getSelectedObjects()\`. |
| updateObject | updateObject<T extends UpmadeBaseObject>(object: T, updatedProperties: Partial<T>) => Promise<T \| null> | Updates properties of an existing canvas object. |
| updateWidget | updateWidget<T extends UpmadeWidgetTypes>(widget: UpmadeWidgetObject<T> \| string, patch: UpmadeWidgetPatch<T["data"]>) => Promise<void> | Changes the data of a widget, as one undo step. |
| updateWorkspace | updateWorkspace(workspace: UpmadeWorkspace) => Promise<void> | Applies a workspace as declared and emits a \`workspacesChange\` event. Metadata and viewport are always applied. When \`workspace.objects\` is set it is treated as the complete desired object set (\`undefined\` leaves objects untouched, \`[]\` removes them all); updating objects of a non-active workspace requires a configured sync provider. |
| worldToScreen | worldToScreen(x: number, y: number) => Promise<{ x: number; y: number; }> | Converts world coordinates to screen-relative pixel coordinates. |
| zoomIn | zoomIn(factor: number, duration: number) => Promise<void> | Zooms in by a fixed step, centered on the current viewport center, with a smooth animation. |
| zoomOut | zoomOut(factor: number, duration: number) => Promise<void> | Zooms out by a fixed step, centered on the current viewport center, with a smooth animation. |
| zoomTo | zoomTo(scale: number, worldX?: number, worldY?: number) => Promise<void> | Zooms the viewport to the given scale level. Optionally centers on a world point; if omitted, zooms around the viewport center. |

### Events

| Name | Detail | Description |
| --- | --- | --- |
| activeToolChange | UpmadeBaseTool | Emitted when the active drawing tool changes. |
| activeWorkspaceChange | UpmadeWorkspace | Emitted when the active workspace changes (e.g., after import). |
| agentsChange | UpmadeAgentsChangeEvent | Emitted when agents are added or removed, or when what is shown of them changes (name, color, avatar, status, visibility, activity). Lists the local agents first, then the agents of collaborators (\`isRemote: true\`). Never emitted for plain cursor motion. |
| awarenessChange | Map<number, Record<string, any>> | Emitted when the awareness state changes (remote user cursors, presence). |
| contextMenuStateChange | UpmadeContextMenuState | Emitted when context-menu visibility, items, or position changes. |
| cursorLabelAction | UpmadeCursorLabelActionEvent | Emitted when a button on a cursor label is clicked (after the button's own \`onClick\`), e.g. the "X" that sends an agent back behind its chip in the chat box. See \`UpmadeAgent.cursorActions\` and the \`userCursorActions\` prop. |
| cursorLabelClick | UpmadeCursorLabelClickEvent | Emitted when the label of a local agent's cursor is clicked (not one of its buttons). |
| isEngineReady | UpmadeEngineState | Emitted when the engine has fully initialized and is ready for interaction. |
| isLoadingChange | boolean | Emitted while the selected workspace's objects are being initialized and synchronized. |
| longpress | PointerEvent | Emitted on long-press (touch/pen). Useful for showing custom context menus on mobile. |
| notificationsChange | UpmadeNotification | Emitted when notifications change. |
| objectElementClick | UpmadeObjectElementClickEvent | Emitted when the user clicks an element inside the content of an interactive (selected) object. The click works as usual. |
| objectElementHover | UpmadeObjectElementHoverEvent | Emitted when the pointer moves onto another element inside the content of an interactive (selected) object, such as an iframe object, and with \`element: null\` when it leaves the content or the object stops being interactive. |
| objectElementPick | UpmadeObjectElementPickEvent | Emitted when the user picks an element inside an object that is picking elements, see \`setObjectElementPicking\`. |
| objectsAdded | ObjectsAddedEvent | Emitted when one or more objects are added to the canvas. \`source\` is set when an agent made the change. |
| objectsChange | UpmadeBaseObject<HTMLElement \| SVGElement>[] | Emitted when objects on the canvas are added, removed, or modified. |
| objectsInViewportChange | UpmadeBaseObject<Element>[] | Emitted when the set of objects visible in the current viewport changes (e.g., after pan or zoom), or the canvas gets its first or loses its last object. Reported shortly after a change, not on every frame. |
| objectsRemoved | ObjectsRemovedEvent | Emitted when one or more objects are removed from the canvas. \`source\` is set when an agent made the change. |
| objectsSelectionChange | UpmadeBaseObject<HTMLElement \| SVGElement>[] | Emitted when the set of selected objects changes. |
| objectsUpdated | ObjectsUpdatedEvent | Emitted when one or more objects are updated on the canvas. \`source\` is set when an agent made the change. |
| objectTitlebarAction | UpmadeObjectTitlebarActionEvent | Emitted when a button or a menu item in an object titlebar is clicked. |
| objectTitlebarMenuStateChange | UpmadeObjectTitlebarMenuState | Emitted when a titlebar menu opens or closes. The engine renders no menu itself; hosts render \`items\` anchored to \`anchor\` and report selections through \`selectObjectTitlebarMenuItem\`. |
| undoStateChange | UpmadeUndoState | Emitted when the undo/redo state changes, providing current undo availability. |
| viewportChange | UpmadeViewportState | Emitted when the viewport position, scale, or dimensions change (e.g., after pan, zoom, or resize). Not emitted for the initial viewport. |
| workspacesChange | UpmadeWorkspace[] | Emitted when workspaces are created, updated, or deleted. |

## <upmade-editor>

### Props

| Name | Type | Required | Description |
| --- | --- | --- | --- |
| activeUsers | IUpmadeUser[] |  |  |
| activeWorkspaceId | string |  | Optional workspace ID to set as active. If provided, the editor will automatically activate the workspace with this ID. |
| agents | UpmadeAgent[] |  | Agents to put on the board, e.g. \`[new UpmadeAgent({ id: 'helper', name: 'Helper' })]\`. Each one that is not on the board is added once the editor is ready, as with \`addAgent()\`. When a new array leaves out an agent this property added, that agent is removed, as with \`removeAgent()\`. Agents added otherwise, with \`addAgent()\` or by the user in the chat box, are never removed by it. Set a new array to change it: changes inside the array are not seen. |
| assetStorageConfig | UpmadeAssetStorageConfig |  |  |
| chatBoxAgentId | string |  | The agent the chat box's prompts start addressed to, selected above the chat box. Either the \`id\` of an item of \`chatBoxAgentItems\` (e.g. \`'pink'\`): a new agent of that item joins the board as when it is picked with "Add agent", or the one there already is selected. Or the ID of a local agent on the board, e.g. one of \`agents\`: it is selected. An ID that matches neither yet waits until it does, e.g. until an agent of \`agents\` is on the board. Applied once the editor is ready and the chat box shows, and whenever this prop changes; the user can pick another agent or let go of it. |
| chatBoxAgentItems | UpmadeChatBoxAgentItem[] |  | The agents the chat box offers to add, with "Add agent" above it (see \`isChatBoxAddAgentVisible\`). Each pick adds a new agent of the item to the board, named after its \`label\` (a term key or plain text), in its \`color\` and with its \`shape\` as its face. Its ID is \`upmade-chat-box-agent-<id>\`, with \`-2\`, \`-3\` and so on while that is taken. Defaults to pink, green and yellow (\`UPMADE_DEFAULT_CHAT_BOX_AGENT_ITEMS\`). \`[]\` offers none; agents on the board can still be addressed. Of items with the same \`id\`, only the first is used. Set a new array to change it: changes inside the array are not seen. Agents on the board keep their name, colour and face. |
| chatBoxMenuItems | IUpmadeMenuItem<any>[] |  | Items of the chat box's "+" menu, left of the input. An item with \`children\` drills down: the menu stays open and slides in its children (any depth) with a back button. Defaults to "Objects", "File", "Mention" and "Widgets" (\`UPMADE_DEFAULT_CHAT_BOX_MENU_ITEMS\`): "Objects" (\`UPMADE_CHAT_BOX_MENU_SELECTION_ITEM\`) turns chips for the selected objects on or off (\`isSelectionReferenced\`) and shows a check mark while they are on. "File" (\`UPMADE_CHAT_BOX_MENU_FILE_ITEM\`) does nothing of its own: handle it in \`chatBoxMenuItemSelect\`. "Mention" (\`UPMADE_CHAT_BOX_MENU_MENTION_ITEM\`) types \`@\` into the chat box, which opens its \`@\` menu; it shows only while \`@\` mentions are on (\`chatContext.agentMentions\`). "Widgets" (\`UPMADE_CHAT_BOX_MENU_WIDGETS_ITEM\`) adds a widget to the middle of the board; it is the widget itself if only one can be inserted, and hidden without any. Agents are not in this menu: they are added with "Add agent" above the chat box. An item's \`action\` runs with its parent when it is picked. \`[]\` hides the "+". |
| chatBoxMode | "collapsed" \| "expanded" |  | Initial chat box mode. A collapsed chat box expands automatically when its text overflows one row. |
| chatBoxValue | string |  | Text to put in the chat box, e.g. a suggested prompt. It is put there when the chat box appears and whenever this prop changes; the user can edit it, and sending a prompt clears it as usual. |
| chatContext | UpmadeChatContextConfig |  | Configures the references of the next prompt and the chips that show them above the chat box. With \`isSelectionReferenced\` on, elements picked inside a selected object replace its reference with one per element. The agent the prompts are addressed to shows above the chat box, not among these chips. |
| chatSession | UpmadeChatSession |  | A chat session the chat box sends its prompts to, with the chat box chips as what they refer to. A prompt to the addressed agent goes to \`forAgent(agent)\` instead. While the prompt of the addressed agent runs, or without one the session's own, the chat box shows its progress and its stop button stops it; other agents keep working. Call \`preventDefault()\` on \`chatSubmit\` to send a prompt yourself. |
| cursorTarget | HTMLElement |  | The element to use as the target for the cursor. Defaults to the editor container if not set. |
| customFonts | { [x: string]: UpmadeFontRegistration; } |  | Registers fonts for runtime usage (for example custom object rendering). Text-tool config tooltip options are controlled via toolbarItems[].config.availableFonts. |
| customSvgIcons | Partial<Record<"info" \| "type" \| "image" \| "download" \| "command" \| "cursor" \| "square" \| "x" \| "copy" \| "check" \| "arrowUp" \| "pen" \| "arrow" \| "arrowUpFromDot" \| "arrowDownFromDot" \| "highlighter" \| "eraser" \| "shapes" \| "shapeRectangle" \| "shapeEllipse" \| "shapeTriangle" \| "imageOff" \| "bot" \| "atSign" \| "chevronDown" \| "chevronUp" \| "chevronLeft" \| "chevronRight" \| "chevronsLeft" \| "paste" \| "cut" \| "delete" \| "bringToFront" \| "sendToBack" \| "selectAll" \| "file" \| "upload" \| "undo" \| "redo" \| "refresh" \| "plus" \| "play" \| "minus" \| "ellipsisVertical" \| "group" \| "ungroup" \| "moveVertical" \| "hand" \| "handGrab" \| "mousePointer" \| "pointer" \| "settings" \| "share" \| "palette" \| "ordering" \| "layoutTemplate" \| "align" \| "alignStartHorizontal" \| "alignCenterHorizontal" \| "alignEndHorizontal" \| "alignStartVertical" \| "alignCenterVertical" \| "alignEndVertical" \| "viewport" \| "logOut" \| "usersRound" \| "google" \| "facebook" \| "github" \| "braces" \| "heart", string>> & Record<string, string> |  |  |
| debugInfo | UpmadeDebugInfo |  |  |
| editorId | string |  | Optional unique identifier for namespacing storage keys across multiple editor instances. |
| fallbackLocale | "de" \| "en" \| "fr" \| string & {} |  | The locale used to resolve terms missing from the active locale. |
| globalContextMenuItems | ContextMenuItem[] |  |  |
| isChatBoxAddAgentVisible | boolean |  | Whether the chat box offers "Add agent" above it (a small "+" after the agents once there are some) and its right Alt+"+" shortcut. Off by default; agents on the board can still be picked above the chat box and by the labels of their cursors. |
| isChatBoxLoading | boolean |  | Whether the chat box shows its progress ring and turns its send button into a stop button. |
| isChatBoxVisible | boolean |  |  |
| isMoreMenuVisible | boolean |  |  |
| isPanningEnabled | boolean |  |  |
| isSelectionReferenced | boolean |  | Whether the selected objects are references of the next prompt: each one shows as a chip above the chat box, and the session sends their names and IDs with the prompt. Users switch it with "Objects" in the chat box's "+" menu, which emits \`isSelectionReferencedChange\` with the new value, so an app that binds this can keep its value in step. Which objects can be referenced is decided by \`objectConfig.isReferenceable\`. Defaults to \`false\`. |
| isToolbarVisible | boolean |  |  |
| isUtilityPanelVisible | boolean |  |  |
| isWatermarkVisible | boolean |  | Whether the Upmade watermark (the Upmade mark and "upmade.io") is shown. Keeping it visible helps support the project. |
| isWorkspaceManagerVisible | boolean |  |  |
| isZoomPanelVisible | boolean |  |  |
| isZoomingEnabled | boolean |  |  |
| locale | "de" \| "en" \| "fr" \| string & {} |  | The current locale (language) code applied to the editor, e.g. 'en', 'de', 'fr'. |
| locales | UpmadeLocale[] |  | An array of available locale definitions (with optional partial term overrides). |
| lockDrawingScale | boolean |  |  |
| loginConfig | UpmadeLoginConfig |  | Optional login configuration. When provided, a "Sign in" button is shown that opens a login dialog with the configured providers. |
| moreMenuItems | IUpmadeMenuItem<any>[] |  |  |
| objectConfig | UpmadeObjectConfig |  | Configures how objects behave, in one place for all objects: which objects get a titlebar, and which can be rotated or resized. Each option is a boolean or a function of the object. |
| objectContextMenuItems | ContextMenuItem[] |  |  |
| objectTitlebar | UpmadeObjectTitlebarConfig |  | Content of the titlebar rendered above every object for which \`objectConfig.hasTitlebar\` is true. The same configuration applies to all objects. Leave unset to disable titlebars. |
| scaleMax | number |  |  |
| scaleMin | number |  |  |
| syncConfig | UpmadeSyncConfig |  |  |
| theme | "dark" \| "light" \| string & {} |  |  |
| themes | UpmadeTheme[] |  |  |
| toolbarItems | UpmadeToolbarItem[] |  | The tools of the toolbar. \`createWidgetToolbarItem()\`, part of the default, offers the registered widgets and is hidden without any. Add it to an own list, or \`createWidgetToolbarItem(widget)\` for a single one. |
| user | IUpmadeUser |  |  |
| userCursorActions | UpmadeCursorLabelAction[] |  | Buttons after the name or status on collaborators' cursor labels, e.g. to follow a user. None by default. Clicks call the action's \`onClick\` and emit \`cursorLabelAction\`. |
| userStatus | string |  | What the current user is doing, e.g. \`'typing…'\` or a message they typed. Collaborators see it in place of the user's name on the cursor label, like an agent's status; unset or \`''\` shows the name. |
| viewportBoundaryBottom | number |  |  |
| viewportBoundaryLeft | number |  |  |
| viewportBoundaryRight | number |  |  |
| viewportBoundaryTop | number |  |  |
| widgets | readonly UpmadeWidgetRegistration[] |  | The widgets that can be used on the board: packages built with \`@upmade/widget-kit\`, or \`{ widget, network, services }\` to approve the servers and services one asks for. Widgets on the board whose package is missing keep their data and show a placeholder. |
| workspaces | UpmadeWorkspace[] |  | Authoritative workspace catalog for this editor instance. When provided, provider-only workspaces are hidden but not deleted. |

### Methods

| Name | Signature | Description |
| --- | --- | --- |
| addAgent | addAgent(agent: UpmadeAgent) => Promise<UpmadeAgent> | Adds an agent and shows its cursor. Adding the same agent again does nothing. An agent belongs to one editor at a time; an agent of an editor that was removed from the page moves here. Call it after the editor emitted \`isReady\`. |
| addChatReferences | addChatReferences(items: (string \| UpmadeBaseObject \| UpmadeChatBoxChip)[]) => Promise<void> | Adds references to the next prompt, each shown as a chip above the chat box. Pass an object or its ID for a reference built like those of the selection, or a chip of your own. Added references stay until the user closes their chips or they are removed with \`removeChatReferences()\` or replaced with \`setChatReferences()\`. Objects that don't exist or can't be referenced are skipped. |
| addObject | addObject<T extends UpmadeBaseObject>(object: T) => Promise<T \| null> |  |
| addObjects | addObjects<T extends UpmadeBaseObject>(objects: T[]) => Promise<T[]> |  |
| addWidget | addWidget<T extends UpmadeWidgetTypes>(widget: UpmadeWidgetDefinition<T> \| string, options?: UpmadeWidgetCreateOptions<T>) => Promise<UpmadeWidgetObject<T> \| null> | Adds a widget to the canvas. |
| alignObjects | alignObjects(alignment: UpmadeAlignment) => Promise<void> |  |
| backToContent | backToContent() => Promise<boolean> |  |
| beginSceneBootstrap | beginSceneBootstrap() => Promise<void> |  |
| bringForward | bringForward(object?: UpmadeBaseObject<any>) => Promise<void> |  |
| bringToFront | bringToFront(object?: UpmadeBaseObject<any>) => Promise<void> |  |
| callWidget | callWidget<T extends UpmadeWidgetTypes, K extends UpmadeWidgetCallableAction<T>>(widget: UpmadeWidgetObject<T> \| string, action: K, input: UpmadeWidgetActionInput<T, K>, options?: { signal?: AbortSignal; }) => Promise<UpmadeWidgetActionOutput<T, K>> | Runs one of a widget's actions. What it changes is one undo step. The widget doesn't have to be visible. |
| canExportSelectedObjectAs | canExportSelectedObjectAs(format: UpmadeObjectExportFormat) => Promise<boolean> |  |
| centerAllObjects | centerAllObjects(animate?: boolean) => Promise<boolean> |  |
| centerObjectInViewport | centerObjectInViewport(object: UpmadeBaseObject) => Promise<UpmadeBaseObject<HTMLElement \| SVGElement>> |  |
| centerObjects | centerObjects(objects: UpmadeBaseObject[], animate?: boolean) => Promise<boolean> |  |
| clearChatReferences | clearChatReferences() => Promise<void> | Removes every reference, as if the user closed all chips: selected objects are referenced again when they are selected again. |
| clearObjectElementHighlights | clearObjectElementHighlights(objectId?: string) => Promise<void> | Removes element highlights. |
| clearSelection | clearSelection() => Promise<void> |  |
| closeExportDialog | closeExportDialog() => Promise<void> |  |
| closeImportDialog | closeImportDialog() => Promise<void> |  |
| closeLoginDialog | closeLoginDialog() => Promise<void> |  |
| closeMoreMenu | closeMoreMenu() => Promise<void> |  |
| closeSettingsDialog | closeSettingsDialog() => Promise<void> |  |
| closeShareDialog | closeShareDialog() => Promise<void> |  |
| closeUserDialog | closeUserDialog() => Promise<void> |  |
| closeWorkspaceManagerMenu | closeWorkspaceManagerMenu() => Promise<void> |  |
| copy | copy() => Promise<void> |  |
| createWorkspace | createWorkspace(workspace: UpmadeWorkspace) => Promise<UpmadeWorkspace \| null> |  |
| cut | cut() => Promise<void> |  |
| delete | delete() => Promise<void> |  |
| deleteWorkspace | deleteWorkspace(workspace: UpmadeWorkspace) => Promise<void> |  |
| disable | disable() => Promise<void> |  |
| downloadAsJson | downloadAsJson(filename?: string) => Promise<void> |  |
| enable | enable() => Promise<void> |  |
| endSceneBootstrap | endSceneBootstrap() => Promise<void> |  |
| exportAsJson | exportAsJson() => Promise<string> |  |
| exportSelectedObject | exportSelectedObject(format: UpmadeObjectExportFormat) => Promise<void> |  |
| exportViewportAsPng | exportViewportAsPng() => Promise<void> |  |
| exportViewportAsSvg | exportViewportAsSvg() => Promise<void> |  |
| exportWidget | exportWidget<T extends UpmadeWidgetTypes>(widget: UpmadeWidgetObject<T> \| string, format: UpmadeWidgetExportFormat<T>) => Promise<File> | Runs one of a widget's exports. Doesn't download the file. |
| findObjects | findObjects<T extends UpmadeBaseObject>(predicate: (obj: UpmadeBaseObject<Element>) => boolean) => Promise<T[]> |  |
| getActiveWorkspace | getActiveWorkspace() => Promise<UpmadeWorkspace> |  |
| getAgent | getAgent(id: string) => Promise<UpmadeAgent \| null> | Returns an added agent by its ID. |
| getAgents | getAgents() => Promise<UpmadeAgent[]> | Returns the added agents. |
| getAllObjects | getAllObjects<T extends UpmadeBaseObject>() => Promise<T[]> |  |
| getAvailableLocales | getAvailableLocales() => Promise<LocaleCode[]> | Gets the list of available locale codes (built-in and registered). |
| getChatReferences | getChatReferences() => Promise<UpmadeChatBoxChip[]> | Returns the references of the next prompt, in the order their chips are shown above the chat box. |
| getDisplayableShortcuts | getDisplayableShortcuts() => Promise<Omit<UpmadeShortcut, "action" \| "condition">[]> |  |
| getLocale | getLocale() => Promise<LocaleCode> | Gets the currently active locale code. |
| getObjectById | getObjectById<T extends UpmadeBaseObject>(id: string) => Promise<T \| null> |  |
| getObjectsInViewport | getObjectsInViewport() => Promise<UpmadeBaseObject[]> |  |
| getObjectsTotalCount | getObjectsTotalCount() => Promise<number> |  |
| getRemoteAgents | getRemoteAgents() => Promise<UpmadeRemoteAgentPresence[]> | Returns the agents of collaborators, as shared through presence. |
| getScreenshot | getScreenshot(format?: "png" \| "svg") => Promise<string \| null> |  |
| getSelectedObjectSupportedExportFormats | getSelectedObjectSupportedExportFormats() => Promise<UpmadeObjectExportFormat[]> |  |
| getSelectedObjects | getSelectedObjects() => Promise<UpmadeBaseObject[]> |  |
| getViewport | getViewport() => Promise<UpmadeViewportState> |  |
| getWorkspaces | getWorkspaces() => Promise<UpmadeWorkspace[]> |  |
| group | group(objects: UpmadeBaseObject<any>[]) => Promise<UpmadeGroup \| null> |  |
| hideContextMenu | hideContextMenu() => Promise<void> |  |
| highlightObjectElements | highlightObjectElements(objectId: string, highlights: UpmadeObjectElementHighlight[]) => Promise<void> | Highlights elements inside an object's content, replacing its previous highlights. Highlights are local: they are neither saved nor shown to collaborators. |
| importFromFile | importFromFile() => Promise<void> |  |
| importFromJson | importFromJson(json: string) => Promise<void> |  |
| loadObjectsFromJson | loadObjectsFromJson(json: string) => Promise<number> |  |
| loadSharedWorkspace | loadSharedWorkspace(token: string) => Promise<void> |  |
| openContextMenu | openContextMenu(options: { x: number; y: number; objectId?: string; }) => Promise<void> |  |
| openExportDialog | openExportDialog() => Promise<void> |  |
| openImportDialog | openImportDialog() => Promise<void> |  |
| openLoginDialog | openLoginDialog() => Promise<void> |  |
| openMoreMenu | openMoreMenu() => Promise<void> |  |
| openSettingsDialog | openSettingsDialog() => Promise<void> |  |
| openShareDialog | openShareDialog() => Promise<void> |  |
| openUserDialog | openUserDialog() => Promise<void> |  |
| openWorkspaceManagerMenu | openWorkspaceManagerMenu() => Promise<void> |  |
| panTo | panTo(x: number, y: number) => Promise<void> |  |
| panToObject | panToObject(object: UpmadeBaseObject) => Promise<void> |  |
| paste | paste(x: number, y: number) => Promise<void> |  |
| queryObjectElements | queryObjectElements(objectId: string, selector: string, limit?: number) => Promise<UpmadeObjectElementInfo[]> | Describes the elements inside an object's content that match a CSS selector, in document order. The object must be mounted, which an iframe object is until it is removed, also outside the viewport. |
| redo | redo() => Promise<void> |  |
| registerFonts | registerFonts(fonts: UpmadeFontMap) => Promise<void> | Registers custom fonts for the editor runtime. |
| registerLocales | registerLocales(locales: UpmadeLocale[]) => Promise<void> | Registers additional locale definitions (with optional partial term overrides). |
| registerTool | registerTool(toolName: string, toolClass: any, toolConfig?: UpmadeTextToolConfig \| UpmadeBrushToolConfig \| UpmadeLineToolConfig \| UpmadeShapeToolConfig \| UpmadeWidgetToolConfig) => Promise<UpmadeBaseTool \| null> |  |
| reinitSync | reinitSync() => Promise<void> |  |
| removeAgent | removeAgent(agent: UpmadeAgent \| string, options?: { immediate?: boolean; }) => Promise<boolean> | Removes an agent: its running action is rolled back, its queued actions resolve with \`'agent-removed'\`, and its cursor and history are dropped. The agent can be added again. While the chat box shows, the cursor first flies back behind it; the promise resolves once the agent is gone. \`immediate: true\` removes it at once. |
| removeChatReferences | removeChatReferences(ids: string[]) => Promise<void> | Removes references by ID, as if the user closed their chips: a reference of the selection stays hidden until its object is selected again, and the reference of a picked element forgets that element. |
| removeObject | removeObject<T extends UpmadeBaseObject>(object: T) => Promise<T \| null> |  |
| removeObjects | removeObjects<T extends UpmadeBaseObject>(objects: T[]) => Promise<T[]> |  |
| screenToWorld | screenToWorld(x: number, y: number) => Promise<{ x: number; y: number; }> |  |
| selectAllObjectsInViewport | selectAllObjectsInViewport() => Promise<void> |  |
| selectObjects | selectObjects(objects: UpmadeBaseObject[]) => Promise<void> |  |
| sendBackward | sendBackward(object?: UpmadeBaseObject<any>) => Promise<void> |  |
| sendToBack | sendToBack(object?: UpmadeBaseObject<any>) => Promise<void> |  |
| setActiveTool | setActiveTool(toolName: string) => Promise<void> |  |
| setActiveWorkspace | setActiveWorkspace(id: string) => Promise<void> |  |
| setChatReferences | setChatReferences(items: (string \| UpmadeBaseObject \| UpmadeChatBoxChip)[]) => Promise<void> | Replaces the references added with \`addChatReferences()\` or \`setChatReferences()\` by \`items\`, which take the same forms. References of the selection and of \`@\` mentions stay. \`setChatReferences([])\` removes the added ones. |
| setLocale | setLocale(code: LocaleCode) => Promise<void> | Sets the active locale (language) and re-renders the UI. |
| setLoginLoading | setLoginLoading(provider: string \| null) => Promise<void> |  |
| setObjectElementPicking | setObjectElementPicking(objectId: string, enabled: boolean, options?: UpmadeObjectElementPickingOptions) => Promise<void> | Turns element picking on or off for an object whose content has elements, such as an iframe object. While picking, the element under the pointer is highlighted, and a click emits \`objectElementPick\` instead of reaching the content. Picking works while the object is interactive, which it is while selected. |
| setViewport | setViewport(x: number, y: number, scale: number) => Promise<void> |  |
| t | t(key: UpmadeTermKey, vars?: UpmadeTermVars) => Promise<string> | Resolves a term key to its translated string for the active locale. |
| triggerNotification | triggerNotification(notification: Omit<UpmadeNotification, "id"> & Partial<Pick<UpmadeNotification, "id" \| "timestamp">>) => Promise<void> | Triggers a UI notification programmatically. |
| triggerSelectionChange | triggerSelectionChange() => Promise<void> |  |
| undo | undo() => Promise<void> |  |
| ungroup | ungroup(groups: UpmadeGroup[]) => Promise<UpmadeBaseObject<any>[]> |  |
| updateObject | updateObject<T extends UpmadeBaseObject>(object: T, updatedProperties: Partial<T>) => Promise<T \| null> |  |
| updateWidget | updateWidget<T extends UpmadeWidgetTypes>(widget: UpmadeWidgetObject<T> \| string, patch: UpmadeWidgetPatch<T["data"]>) => Promise<void> | Changes the data of a widget, as one undo step. |
| updateWorkspace | updateWorkspace(workspace: UpmadeWorkspace) => Promise<void> |  |
| worldToScreen | worldToScreen(x: number, y: number) => Promise<{ x: number; y: number; }> |  |
| zoomIn | zoomIn(factor?: number, duration?: number) => Promise<void> |  |
| zoomOut | zoomOut(factor?: number, duration?: number) => Promise<void> |  |
| zoomTo | zoomTo(scale: number, worldX?: number, worldY?: number) => Promise<void> |  |

### Events

| Name | Detail | Description |
| --- | --- | --- |
| activeWorkspaceChange | ActiveWorkspaceChangeEvent |  |
| agentsChange | UpmadeAgentsChangeEvent | Emitted when agents are added or removed, or when what is shown of them changes (name, color, avatar, status, visibility, activity). Never emitted for plain cursor motion. |
| awarenessChange | Map<number, Record<string, any>> |  |
| chatBoxAgentChipChange | UpmadeChatBoxChip | Emitted with the editor's agent chip whenever the agent the chat box's prompts are addressed to changes: the user picked one with "Add agent", clicked one above the chat box or its cursor label, or pressed Alt+Q. Emitted with \`null\` when they let go of it by clicking it again or with Backspace in the empty input. When the agent leaves the board, e.g. with its remove button, the next agent above the chat box takes over (the one before it if it was last), or \`null\` with none left. The agent stays addressed across prompts. Its \`agentId\` is the agent the prompts are addressed to. Use it to route prompts yourself, without a \`chatSession\` or after \`preventDefault()\` on \`chatSubmit\`. |
| chatBoxMenuItemSelect | IUpmadeMenuItemSelectEvent | Emitted when an item of the chat box's "+" menu is picked, after its \`action\` (for "Objects", once selection chips were switched on or off; for "Mention", once \`@\` was typed). \`detail.item.id\` is \`'selection'\`, \`'file'\` or \`'mention'\` for the default items; \`detail.parent\` is the item's parent (\`null\` on the top level). |
| chatReferenceRemove | UpmadeChatBoxChip | Emitted with the reference whose chip's remove button the user activated. The editor removes the reference unless a listener calls \`preventDefault()\`. |
| chatReferencesChange | UpmadeChatChipsChangeEvent | Emitted whenever the references of the next prompt change, for any reason. |
| chatStop | void | Emitted when the user stops the current chat response: the response of the agent the chat box addresses (its \`forAgent()\` session), or without one the \`chatSession\`'s own. Other agents keep working. |
| chatSubmit | string | Emitted with the chat box text when the user submits it. With a \`chatSession\`, the prompt is sent to it unless a listener calls \`preventDefault()\`. With the agent chip, the agent is added to the board unless it is there, and the prompt runs as that agent (\`chatSession.forAgent(agent)\`); \`preventDefault()\` stops both. \`chatBoxAgentChipChange\` tells which agent chip (if any) the prompt is sent with; it stays for the next prompts. |
| cursorLabelAction | UpmadeCursorLabelActionEvent | Emitted when a button on a cursor label is clicked (after the button's own \`onClick\`), e.g. the "X" that sends an agent back behind its chip in the chat box. See \`UpmadeAgent.cursorActions\` and the \`userCursorActions\` prop. |
| cursorLabelClick | UpmadeCursorLabelClickEvent | Emitted when the label of a local agent's cursor is clicked (not one of its buttons). While the chat box shows, the agent becomes the selected one above it, and the chat box's prompts go to it. |
| isPublicChange | IUpmadeIsPublicChangeEvent |  |
| isReady | EditorIsReadyEvent |  |
| isSelectionReferencedChange | boolean | Emitted with the new value when the user switches \`isSelectionReferenced\` with "Objects" in the "+" menu. |
| localeChange | "de" \| "en" \| "fr" \| string & {} |  |
| login | LoginEvent |  |
| logout | void |  |
| objectElementClick | UpmadeObjectElementClickEvent | Emitted when the user clicks an element inside the content of an interactive (selected) object. The click works as usual. |
| objectElementHover | UpmadeObjectElementHoverEvent | Emitted when the pointer moves onto another element inside the content of an interactive (selected) object, such as an iframe object, and with \`element: null\` when it leaves the content or the object stops being interactive. |
| objectElementPick | UpmadeObjectElementPickEvent | Emitted when the user picks an element inside an object that is picking elements, see \`setObjectElementPicking\`. |
| objectsAdded | ObjectsAddedEvent | Emitted when objects are added. \`source\` is set when an agent made the change. |
| objectsChange | UpmadeBaseObject<HTMLElement \| SVGElement>[] |  |
| objectsRemoved | ObjectsRemovedEvent | Emitted when objects are removed. \`source\` is set when an agent made the change. |
| objectsSelectionChange | UpmadeBaseObject<HTMLElement \| SVGElement>[] |  |
| objectsUpdated | ObjectsUpdatedEvent | Emitted when objects are updated. \`source\` is set when an agent made the change. |
| objectTitlebarAction | UpmadeObjectTitlebarActionEvent | Emitted when a button or a menu item in an object titlebar is clicked. |
| themeChange | "dark" \| "light" \| string & {} |  |
| undoStateChange | UpmadeUndoState |  |
| viewportChange | UpmadeViewportState |  |

