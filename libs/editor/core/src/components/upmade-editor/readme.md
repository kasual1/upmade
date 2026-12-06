| `objectContextMenuItems`    | --                             |                                                                                                                                                                    | `ContextMenuItem[]`                         | `[     { label: 'menu.copy', icon: 'copy', group: 'clipboard', action: () => this.engineRef.copy() },     { label: 'menu.cut', icon: 'cut', group: 'clipboard', action: () => this.engineRef.cut() },     {       label: 'menu.paste',       icon: 'paste',       group: 'clipboard',       action: (menu, _) => this.engineRef.paste(menu.x, menu.y),     },     {       label: 'menu.export',       icon: 'upload',       group: 'clipboard',       isVisible: (_, objects) => this.canExportObjects(objects),       action: (_, objects) => {         const format = this.getPreferredExportFormat(objects);         if (!format) {           return;         }          void this.engineRef.exportSelectedObject(format);       },     },     {       label: 'menu.order',       icon: 'ordering',       group: 'other',       children: [         { label: 'menu.bringToFront', icon: 'bringToFront', action: () => this.engineRef.bringToFront() },         { label: 'menu.sendToBack', icon: 'sendToBack', action: () => this.engineRef.sendToBack() },         { label: 'menu.moveUp', icon: 'arrowUpFromDot', action: () => this.engineRef.bringForward() },         { label: 'menu.moveDown', icon: 'arrowDownFromDot', action: () => this.engineRef.sendBackward() },       ],     },     {       label: 'menu.align',       icon: 'align',       group: 'other',       children: [         { label: 'menu.alignLeft', icon: 'alignStartVertical', action: () => this.engineRef.alignObjects(UpmadeAlignment.StartHorizontal) },         { label: 'menu.alignCenterHorizontal', icon: 'alignCenterHorizontal', action: () => this.engineRef.alignObjects(UpmadeAlignment.CenterHorizontal) },         { label: 'menu.alignRight', icon: 'alignEndVertical', action: () => this.engineRef.alignObjects(UpmadeAlignment.EndHorizontal) },         { label: 'menu.alignTop', icon: 'alignStartHorizontal', action: () => this.engineRef.alignObjects(UpmadeAlignment.StartVertical) },         { label: 'menu.alignCenterVertical', icon: 'alignCenterVertical', action: () => this.engineRef.alignObjects(UpmadeAlignment.CenterVertical) },         { label: 'menu.alignBottom', icon: 'alignEndHorizontal', action: () => this.engineRef.alignObjects(UpmadeAlignment.EndVertical) },       ],     },     { label: 'menu.group', icon: 'group', group: 'other', action: () => this.engineRef.groupSelectedObjects() },     { label: 'menu.ungroup', icon: 'ungroup', group: 'other', action: () => this.engineRef.ungroupSelectedObjects() },     { label: 'menu.delete', icon: 'delete', group: 'destructive', action: () => this.engineRef.delete() },   ]` |
# upmade-edito
<!-- Auto Generated Below -->


## Properties

| Property                    | Attribute                       | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Type                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Default                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| --------------------------- | ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `activeUsers`               | --                              |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `IUpmadeUser[]`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | `undefined`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `activeWorkspaceId`         | `active-workspace-id`           | Optional workspace ID to set as active. If provided, the editor will automatically activate the workspace with this ID.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | `string`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | `undefined`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `assetStorageConfig`        | --                              |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `UpmadeAssetStorageConfig`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | `DEFAULT_ASSET_STORAGE_CONFIG`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `chatBoxMenuItems`          | --                              | Items of the chat box's "+" menu, left of the input. An item with `children` drills down: the menu stays open and slides in its children (any depth) with a back button. Defaults to "Objects" and "File" (`UPMADE_DEFAULT_CHAT_BOX_MENU_ITEMS`): "Objects" (`UPMADE_CHAT_BOX_MENU_SELECTION_ITEM`) turns chips for the selected objects on or off and shows a check mark while they are on; `chatContext.fromSelection` sets whether they start on. "File" (`UPMADE_CHAT_BOX_MENU_FILE_ITEM`) does nothing of its own: handle it in `chatBoxMenuItemSelect`. "Mention" (`UPMADE_CHAT_BOX_MENU_MENTION_ITEM`) types `@` into the chat box, which opens its `@` menu; it shows only while `@` mentions are on (`chatContext.agentMentions`). Agents are not in this menu: they are added with "Add agent" above the chat box and its `@` menu. An item's `action` runs with its parent when it is picked. `[]` hides the "+". | `IUpmadeMenuItem<any>[]`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | `[...UPMADE_DEFAULT_CHAT_BOX_MENU_ITEMS]`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `chatBoxMode`               | `chat-box-mode`                 | Initial chat box mode. A collapsed chat box expands automatically when its text overflows one row.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | `"collapsed" \| "expanded"`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | `"collapsed"`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `chatBoxValue`              | `chat-box-value`                | Text to put in the chat box, e.g. a suggested prompt. It is put there when the chat box appears and whenever this prop changes; the user can edit it, and sending a prompt clears it as usual.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | `string`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | `undefined`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `chatContext`               | --                              | Configures the chips above the chat box, which name what the next prompt refers to. Without it, selected objects get chips only once the user turns on "Objects" in the "+" menu (or with `fromSelection`), and elements picked inside a selected object then replace its chip with one chip per element. Which objects can become chips is decided by `objectConfig.isReferenceable`. The editor's agent chip (picked in the "+" menu) is shown before these chips.                                                                                                                                                                                                                                                                                                                                                                                                                                                         | `UpmadeChatContextConfig`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | `undefined`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `chatSession`               | --                              | A chat session the chat box sends its prompts to, with the chat box chips as what they refer to. A prompt sent with the agent chip goes to `forAgent(agent)` instead. While the session or one of its `forAgent()` sessions runs, the chat box shows its progress and the stop button stops them. Call `preventDefault()` on `chatSubmit` to send a prompt yourself.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | `UpmadeChatSession`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | `undefined`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `cursorTarget`              | --                              | The element to use as the target for the cursor. Defaults to the editor container if not set.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | `HTMLElement`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | `undefined`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `customFonts`               | --                              | Registers fonts for runtime usage (for example custom object rendering). Text-tool config tooltip options are controlled via toolbarItems[].config.availableFonts.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | `{ [x: string]: UpmadeFontRegistration; }`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | `{}`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `customSvgIcons`            | --                              |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `Partial<Record<"info" \| "type" \| "image" \| "download" \| "command" \| "cursor" \| "square" \| "x" \| "copy" \| "check" \| "arrowUp" \| "pen" \| "arrow" \| "arrowUpFromDot" \| "arrowDownFromDot" \| "highlighter" \| "eraser" \| "shapes" \| "shapeRectangle" \| "shapeEllipse" \| "shapeTriangle" \| "imageOff" \| "bot" \| "atSign" \| "chevronDown" \| "chevronUp" \| "chevronLeft" \| "chevronRight" \| "chevronsLeft" \| "paste" \| "cut" \| "delete" \| "bringToFront" \| "sendToBack" \| "selectAll" \| "file" \| "upload" \| "undo" \| "redo" \| "plus" \| "play" \| "minus" \| "ellipsisVertical" \| "group" \| "ungroup" \| "moveVertical" \| "hand" \| "handGrab" \| "mousePointer" \| "pointer" \| "settings" \| "share" \| "palette" \| "ordering" \| "layoutTemplate" \| "align" \| "alignStartHorizontal" \| "alignCenterHorizontal" \| "alignEndHorizontal" \| "alignStartVertical" \| "alignCenterVertical" \| "alignEndVertical" \| "viewport" \| "logOut" \| "usersRound" \| "google" \| "facebook" \| "github" \| "braces" \| "heart", string>> & Record<string, string>` | `{}`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `debugInfo`                 | --                              |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `UpmadeDebugInfo`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | `{     showViewportInfo: false,     showObjectInfo: false,     showSyncProviderInfo: true,     showMigrationInfo: true,     showAssetResolverInfo: false,   }`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `editorId`                  | `editor-id`                     | Optional unique identifier for namespacing storage keys across multiple editor instances.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | `string`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | `undefined`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `fallbackLocale`            | `fallback-locale`               | The locale used to resolve terms missing from the active locale.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | `"de" \| "en" \| "fr" \| string & {}`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `"en"`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `globalContextMenuItems`    | --                              |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `ContextMenuItem[]`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | `[     {       label: "menu.paste",       icon: "paste",       action: (menu) => this.engineRef.paste(menu.x, menu.y),     },     {       label: "menu.selectAll",       icon: "selectAll",       action: () => this.selectAllObjectsInViewport(),     },   ]`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `isChatBoxAddAgentVisible`  | `is-chat-box-add-agent-visible` | Whether the chat box offers "Add agent" above it (a small "+" after the agents once there are some) and its right Alt+"+" shortcut. Off by default; agents can still be addressed with `@` and the labels of their cursors.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | `boolean`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | `false`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `isChatBoxLoading`          | `is-chat-box-loading`           | Whether the chat box shows its progress ring and turns its send button into a stop button.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | `boolean`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | `false`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `isChatBoxVisible`          | `is-chat-box-visible`           |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `boolean`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | `false`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `isMoreMenuVisible`         | `is-more-menu-visible`          |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `boolean`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | `true`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `isPanningEnabled`          | `is-panning-enabled`            |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `boolean`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | `true`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `isToolbarVisible`          | `is-toolbar-visible`            |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `boolean`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | `true`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `isUtilityPanelVisible`     | `is-utility-panel-visible`      |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `boolean`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | `true`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `isWatermarkVisible`        | `is-watermark-visible`          | Whether the Upmade watermark (the Upmade mark and "upmade.io") is shown. Keeping it visible helps support the project.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | `boolean`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | `true`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `isWorkspaceManagerVisible` | `is-workspace-manager-visible`  |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `boolean`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | `true`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `isZoomPanelVisible`        | `is-zoom-panel-visible`         |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `boolean`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | `true`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `isZoomingEnabled`          | `is-zooming-enabled`            |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `boolean`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | `true`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `locale`                    | `locale`                        | The current locale (language) code applied to the editor, e.g. 'en', 'de', 'fr'.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | `"de" \| "en" \| "fr" \| string & {}`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `"en"`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `locales`                   | --                              | An array of available locale definitions (with optional partial term overrides).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | `UpmadeLocale[]`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | `undefined`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `lockDrawingScale`          | `lock-drawing-scale`            |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `boolean`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | `true`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `loginConfig`               | --                              | Optional login configuration. When provided, a "Sign in" button is shown that opens a login dialog with the configured providers.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | `UpmadeLoginConfig`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | `undefined`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `moreMenuItems`             | --                              |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `IUpmadeMenuItem<any>[]`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | `[     {       id: "share",       label: "menu.share",       icon: "share",       isVisible: async () => hasRemoteSyncProvider(this.syncConfig),       action: () => {         if (!this.isLoggedIn && this.loginConfig) {           this.openLoginDialog();           return;         }         this.shareDialogRef.open();       },     },     {       id: "export",       label: "menu.export",       icon: "upload",       action: async () => {         const preview = await this.engineRef.getScreenshot("png");         this.exportRef.open(preview ?? undefined);       },     },     {       id: "import",       label: "menu.import",       icon: "download",       action: () => this.engineRef.importFromFile(),     },     {       id: "settings",       label: "menu.settings",       icon: "settings",       action: () => this.settingsRef.open(),     },   ]`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `objectConfig`              | --                              | Configures how objects behave, in one place for all objects: which objects get a titlebar, and which can be rotated or resized. Each option is a boolean or a function of the object.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | `UpmadeObjectConfig`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | `undefined`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `objectContextMenuItems`    | --                              |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `ContextMenuItem[]`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | `[     {       label: "menu.copy",       icon: "copy",       group: "clipboard",       action: () => this.engineRef.copy(),     },     {       label: "menu.cut",       icon: "cut",       group: "clipboard",       action: () => this.engineRef.cut(),     },     {       label: "menu.paste",       icon: "paste",       group: "clipboard",       action: (menu, _) => this.engineRef.paste(menu.x, menu.y),     },     {       label: "menu.export",       icon: "upload",       group: "clipboard",       isVisible: (_, objects) => this.canExportObjects(objects),       action: (_, objects) => {         const format = this.getPreferredExportFormat(objects);         if (!format) {           return;         }          void this.engineRef.exportSelectedObject(format);       },     },     {       label: "menu.order",       icon: "ordering",       group: "other",       children: [         {           label: "menu.bringToFront",           icon: "bringToFront",           action: () => this.engineRef.bringToFront(),         },         {           label: "menu.sendToBack",           icon: "sendToBack",           action: () => this.engineRef.sendToBack(),         },         {           label: "menu.moveUp",           icon: "arrowUpFromDot",           action: () => this.engineRef.bringForward(),         },         {           label: "menu.moveDown",           icon: "arrowDownFromDot",           action: () => this.engineRef.sendBackward(),         },       ],     },     {       label: "menu.align",       icon: "align",       group: "other",       children: [         {           label: "menu.alignLeft",           icon: "alignStartVertical",           action: () =>             this.engineRef.alignObjects(UpmadeAlignment.StartHorizontal),         },         {           label: "menu.alignCenterHorizontal",           icon: "alignCenterHorizontal",           action: () =>             this.engineRef.alignObjects(UpmadeAlignment.CenterHorizontal),         },         {           label: "menu.alignRight",           icon: "alignEndVertical",           action: () =>             this.engineRef.alignObjects(UpmadeAlignment.EndHorizontal),         },         {           label: "menu.alignTop",           icon: "alignStartHorizontal",           action: () =>             this.engineRef.alignObjects(UpmadeAlignment.StartVertical),         },         {           label: "menu.alignCenterVertical",           icon: "alignCenterVertical",           action: () =>             this.engineRef.alignObjects(UpmadeAlignment.CenterVertical),         },         {           label: "menu.alignBottom",           icon: "alignEndHorizontal",           action: () =>             this.engineRef.alignObjects(UpmadeAlignment.EndVertical),         },       ],     },     {       label: "menu.group",       icon: "group",       group: "other",       children: [         {           label: "menu.group",           icon: "group",           action: (_, objects) => this.engineRef.group(objects),         },         {           label: "menu.ungroup",           icon: "ungroup",           action: (_, objects) => {             const groups = objects.filter(               (object): object is UpmadeGroup =>                 object.__class__ === "UpmadeGroup",             );             this.engineRef.ungroup(groups);           },         },       ],     },     {       label: "menu.delete",       icon: "delete",       group: "edit",       action: () => this.engineRef.delete(),     },   ]` |
| `objectTitlebar`            | --                              | Content of the titlebar rendered above every object for which `objectConfig.hasTitlebar` is true. The same configuration applies to all objects. Leave unset to disable titlebars.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | `UpmadeObjectTitlebarConfig`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | `undefined`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `scaleMax`                  | `scale-max`                     |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `number`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | `1000`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `scaleMin`                  | `scale-min`                     |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `number`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | `0.0001`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `syncConfig`                | --                              |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `UpmadeSyncConfig`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | `DEFAULT_SYNC_CONFIG`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `theme`                     | `theme`                         |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `"dark" \| "light" \| string & {}`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | `"light"`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `themes`                    | --                              |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `UpmadeTheme[]`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | `undefined`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `toolbarItems`              | --                              |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `UpmadeToolbarItem[]`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `[     {       name: "selection",       type: "tool",       isDefault: true,       tool: UpmadeSelectionTool,       icon: "cursor",     },     {       name: "brush",       type: "tool",       tool: UpmadeBrushTool,       icon: "pen",       config: DEFAULT_BRUSH_CONFIG,     },     {       name: "eraser",       type: "tool",       tool: UpmadeEraserTool,       icon: "eraser",     },     {       name: "line",       type: "tool",       tool: UpmadeLineTool,       icon: "arrow",       config: DEFAULT_LINE_TOOL_CONFIG,     },     {       name: "shape",       type: "tool",       tool: UpmadeShapeTool,       icon: "shapeRectangle",       config: DEFAULT_SHAPE_CONFIG,       subOptions: [         {           id: "rectangle",           icon: "shapeRectangle",           label: "Rectangle",           value: ShapeType.Rectangle,           toolProperty: "shapeType",         },         {           id: "ellipse",           icon: "shapeEllipse",           label: "Ellipse",           value: ShapeType.Ellipse,           toolProperty: "shapeType",         },         {           id: "triangle",           icon: "shapeTriangle",           label: "Triangle",           value: ShapeType.Triangle,           toolProperty: "shapeType",         },       ],     },     {       name: "text",       type: "tool",       tool: UpmadeTextTool,       icon: "type",       config: DEFAULT_TEXT_CONFIG,     },     {       name: "image",       type: "tool",       tool: UpmadeImageTool,       icon: "image",     },     {       name: "config",       type: "config",     },   ]`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `user`                      | --                              |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `IUpmadeUser`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | `undefined`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `userCursorActions`         | --                              | Buttons after the name or status on collaborators' cursor labels, e.g. to follow a user. None by default. Clicks call the action's `onClick` and emit `cursorLabelAction`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | `UpmadeCursorLabelAction[]`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | `undefined`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `userStatus`                | `user-status`                   | What the current user is doing, e.g. `'typing…'` or a message they typed. Collaborators see it in place of the user's name on the cursor label, like an agent's status; unset or `''` shows the name.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | `string`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | `undefined`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `viewportBoundaryBottom`    | `viewport-boundary-bottom`      |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `number`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | `Infinity`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `viewportBoundaryLeft`      | `viewport-boundary-left`        |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `number`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | `-Infinity`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `viewportBoundaryRight`     | `viewport-boundary-right`       |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `number`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | `Infinity`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `viewportBoundaryTop`       | `viewport-boundary-top`         |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `number`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | `-Infinity`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `workspaces`                | --                              | Authoritative workspace catalog for this editor instance. When provided, provider-only workspaces are hidden but not deleted.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | `UpmadeWorkspace[]`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | `undefined`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |


## Events

| Event                    | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Type                                                         |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| `activeWorkspaceChange`  |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | `CustomEvent<ActiveWorkspaceChangeEvent>`                    |
| `agentsChange`           | Emitted when agents are added or removed, or when what is shown of them changes (name, color, avatar, status, visibility, activity). Never emitted for plain cursor motion.                                                                                                                                                                                                                                                                                                                                                                                                                   | `CustomEvent<UpmadeAgentsChangeEvent>`                       |
| `awarenessChange`        |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | `CustomEvent<Map<number, Record<string, any>>>`              |
| `chatBoxAgentChipChange` | Emitted with the editor's agent chip whenever the agent the chat box's prompts are addressed to changes: the user picked one in the "+" menu (before `chatBoxMenuItemSelect`) or with `@`, or clicked an agent above the chat box or the label of its cursor; and with `null` when they let go of it (its remove button, Backspace in the empty input) or the agent left the board. The agent stays addressed across prompts. Its `agentId` is the agent the prompts are addressed to. Use it to route prompts yourself, without a `chatSession` or after `preventDefault()` on `chatSubmit`. | `CustomEvent<UpmadeChatBoxChip>`                             |
| `chatBoxMenuItemSelect`  | Emitted when an item of the chat box's "+" menu is picked, after its `action` (for "Objects", once selection chips were switched on or off; for "Mention", once `@` was typed). `detail.item.id` is `'selection'`, `'file'` or `'mention'` for the default items; `detail.parent` is the item's parent (`null` on the top level).                                                                                                                                                                                                                                                             | `CustomEvent<IUpmadeMenuItemSelectEvent>`                    |
| `chatChipRemove`         | Emitted with the chat box chip whose remove button the user activated. The editor removes the chip unless a listener calls `preventDefault()`.                                                                                                                                                                                                                                                                                                                                                                                                                                                | `CustomEvent<UpmadeChatBoxChip>`                             |
| `chatChipsChange`        | Emitted whenever the chat box chips change, for any reason.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | `CustomEvent<UpmadeChatChipsChangeEvent>`                    |
| `chatStop`               | Emitted when the user stops the current chat response: the response of the agent the chat box addresses (its `forAgent()` session), or without one the `chatSession`'s own. Other agents keep working.                                                                                                                                                                                                                                                                                                                                                                                        | `CustomEvent<void>`                                          |
| `chatSubmit`             | Emitted with the chat box text when the user submits it. With a `chatSession`, the prompt is sent to it unless a listener calls `preventDefault()`. With the agent chip, the agent is added to the board unless it is there, and the prompt runs as that agent (`chatSession.forAgent(agent)`); `preventDefault()` stops both. `chatBoxAgentChipChange` tells which agent chip (if any) the prompt is sent with; it stays for the next prompts.                                                                                                                                               | `CustomEvent<string>`                                        |
| `cursorLabelAction`      | Emitted when a button on a cursor label is clicked (after the button's own `onClick`), e.g. the "X" that sends an agent back behind its chip in the chat box. See `UpmadeAgent.cursorActions` and the `userCursorActions` prop.                                                                                                                                                                                                                                                                                                                                                               | `CustomEvent<UpmadeCursorLabelActionEvent>`                  |
| `cursorLabelClick`       | Emitted when the label of a local agent's cursor is clicked (not one of its buttons). While the chat box shows, the agent becomes the selected one above it, and the chat box's prompts go to it.                                                                                                                                                                                                                                                                                                                                                                                             | `CustomEvent<UpmadeCursorLabelClickEvent>`                   |
| `isPublicChange`         |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | `CustomEvent<IUpmadeIsPublicChangeEvent>`                    |
| `isReady`                |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | `CustomEvent<EditorIsReadyEvent>`                            |
| `localeChange`           |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | `CustomEvent<"de" \| "en" \| "fr" \| string & {}>`           |
| `login`                  |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | `CustomEvent<LoginEvent>`                                    |
| `logout`                 |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | `CustomEvent<void>`                                          |
| `objectElementClick`     | Emitted when the user clicks an element inside the content of an interactive (selected) object. The click works as usual.                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | `CustomEvent<UpmadeObjectElementClickEvent>`                 |
| `objectElementHover`     | Emitted when the pointer moves onto another element inside the content of an interactive (selected) object, such as an iframe object, and with `element: null` when it leaves the content or the object stops being interactive.                                                                                                                                                                                                                                                                                                                                                              | `CustomEvent<UpmadeObjectElementHoverEvent>`                 |
| `objectElementPick`      | Emitted when the user picks an element inside an object that is picking elements, see `setObjectElementPicking`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `CustomEvent<UpmadeObjectElementPickEvent>`                  |
| `objectsAdded`           | Emitted when objects are added. `source` is set when an agent made the change.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | `CustomEvent<ObjectsAddedEvent>`                             |
| `objectsChange`          |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | `CustomEvent<UpmadeBaseObject<HTMLElement \| SVGElement>[]>` |
| `objectsRemoved`         | Emitted when objects are removed. `source` is set when an agent made the change.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `CustomEvent<ObjectsRemovedEvent>`                           |
| `objectsSelectionChange` |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | `CustomEvent<UpmadeBaseObject<HTMLElement \| SVGElement>[]>` |
| `objectsUpdated`         | Emitted when objects are updated. `source` is set when an agent made the change.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `CustomEvent<ObjectsUpdatedEvent>`                           |
| `objectTitlebarAction`   | Emitted when a button or a menu item in an object titlebar is clicked.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | `CustomEvent<UpmadeObjectTitlebarActionEvent>`               |
| `themeChange`            |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | `CustomEvent<"dark" \| "light" \| string & {}>`              |
| `undoStateChange`        |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | `CustomEvent<UpmadeUndoState>`                               |
| `viewportChange`         |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | `CustomEvent<UpmadeViewportState>`                           |


## Methods

### `addAgent(agent: UpmadeAgent) => Promise<UpmadeAgent>`

Adds an agent and shows its cursor. Adding the same agent again does nothing. An agent belongs to
one editor at a time; an agent of an editor that was removed from the page moves here.
Call it after the editor emitted `isReady`.

#### Parameters

| Name    | Type          | Description                      |
| ------- | ------------- | -------------------------------- |
| `agent` | `UpmadeAgent` | - A `new UpmadeAgent({ name })`. |

#### Returns

Type: `Promise<UpmadeAgent>`

The same agent.

### `addChatChips(items: (string | UpmadeChatBoxChip)[]) => Promise<void>`

Adds chips above the chat box. Pass an object ID for a chip built like the selection chips, or a chip of
your own. Added chips stay until the user closes them or they are removed with `removeChatChips()`.
IDs of objects that don't exist or can't be referenced are skipped.

#### Parameters

| Name    | Type                              | Description |
| ------- | --------------------------------- | ----------- |
| `items` | `(string \| UpmadeChatBoxChip)[]` |             |

#### Returns

Type: `Promise<void>`



### `addObject<T extends UpmadeBaseObject>(object: T) => Promise<T | null>`



#### Parameters

| Name     | Type | Description |
| -------- | ---- | ----------- |
| `object` | `T`  |             |

#### Returns

Type: `Promise<T>`



### `addObjects<T extends UpmadeBaseObject>(objects: T[]) => Promise<T[]>`



#### Parameters

| Name      | Type  | Description |
| --------- | ----- | ----------- |
| `objects` | `T[]` |             |

#### Returns

Type: `Promise<T[]>`



### `alignObjects(alignment: UpmadeAlignment) => Promise<void>`



#### Parameters

| Name        | Type              | Description |
| ----------- | ----------------- | ----------- |
| `alignment` | `UpmadeAlignment` |             |

#### Returns

Type: `Promise<void>`



### `backToContent() => Promise<boolean>`



#### Returns

Type: `Promise<boolean>`



### `beginSceneBootstrap() => Promise<void>`



#### Returns

Type: `Promise<void>`



### `bringForward(object?: UpmadeBaseObject<any>) => Promise<void>`



#### Parameters

| Name     | Type                    | Description |
| -------- | ----------------------- | ----------- |
| `object` | `UpmadeBaseObject<any>` |             |

#### Returns

Type: `Promise<void>`



### `bringToFront(object?: UpmadeBaseObject<any>) => Promise<void>`



#### Parameters

| Name     | Type                    | Description |
| -------- | ----------------------- | ----------- |
| `object` | `UpmadeBaseObject<any>` |             |

#### Returns

Type: `Promise<void>`



### `canExportSelectedObjectAs(format: UpmadeObjectExportFormat) => Promise<boolean>`



#### Parameters

| Name     | Type             | Description |
| -------- | ---------------- | ----------- |
| `format` | `"svg" \| "png"` |             |

#### Returns

Type: `Promise<boolean>`



### `centerAllObjects(animate?: boolean) => Promise<boolean>`



#### Parameters

| Name      | Type      | Description |
| --------- | --------- | ----------- |
| `animate` | `boolean` |             |

#### Returns

Type: `Promise<boolean>`



### `centerObjectInViewport(object: UpmadeBaseObject) => Promise<UpmadeBaseObject<HTMLElement | SVGElement>>`



#### Parameters

| Name     | Type                                          | Description |
| -------- | --------------------------------------------- | ----------- |
| `object` | `UpmadeBaseObject<HTMLElement \| SVGElement>` |             |

#### Returns

Type: `Promise<UpmadeBaseObject<HTMLElement | SVGElement>>`



### `centerObjects(objects: UpmadeBaseObject[], animate?: boolean) => Promise<boolean>`



#### Parameters

| Name      | Type                                            | Description |
| --------- | ----------------------------------------------- | ----------- |
| `objects` | `UpmadeBaseObject<HTMLElement \| SVGElement>[]` |             |
| `animate` | `boolean`                                       |             |

#### Returns

Type: `Promise<boolean>`



### `clearChatChips() => Promise<void>`

Removes every chip, as if the user closed them all: selected objects get their chips back when they are selected
again.

#### Returns

Type: `Promise<void>`



### `clearObjectElementHighlights(objectId?: string) => Promise<void>`

Removes element highlights.

#### Parameters

| Name       | Type     | Description                                                                                    |
| ---------- | -------- | ---------------------------------------------------------------------------------------------- |
| `objectId` | `string` | - The object whose highlights are removed. Removes the highlights of all objects when omitted. |

#### Returns

Type: `Promise<void>`



### `clearSelection() => Promise<void>`



#### Returns

Type: `Promise<void>`



### `closeExportDialog() => Promise<void>`



#### Returns

Type: `Promise<void>`



### `closeImportDialog() => Promise<void>`



#### Returns

Type: `Promise<void>`



### `closeLoginDialog() => Promise<void>`



#### Returns

Type: `Promise<void>`



### `closeMoreMenu() => Promise<void>`



#### Returns

Type: `Promise<void>`



### `closeSettingsDialog() => Promise<void>`



#### Returns

Type: `Promise<void>`



### `closeShareDialog() => Promise<void>`



#### Returns

Type: `Promise<void>`



### `closeUserDialog() => Promise<void>`



#### Returns

Type: `Promise<void>`



### `closeWorkspaceManagerMenu() => Promise<void>`



#### Returns

Type: `Promise<void>`



### `copy() => Promise<void>`



#### Returns

Type: `Promise<void>`



### `createWorkspace(workspace: UpmadeWorkspace) => Promise<UpmadeWorkspace | null>`



#### Parameters

| Name        | Type              | Description |
| ----------- | ----------------- | ----------- |
| `workspace` | `UpmadeWorkspace` |             |

#### Returns

Type: `Promise<UpmadeWorkspace>`



### `cut() => Promise<void>`



#### Returns

Type: `Promise<void>`



### `delete() => Promise<void>`



#### Returns

Type: `Promise<void>`



### `deleteWorkspace(workspace: UpmadeWorkspace) => Promise<void>`



#### Parameters

| Name        | Type              | Description |
| ----------- | ----------------- | ----------- |
| `workspace` | `UpmadeWorkspace` |             |

#### Returns

Type: `Promise<void>`



### `disable() => Promise<void>`



#### Returns

Type: `Promise<void>`



### `downloadAsJson(filename?: string) => Promise<void>`



#### Parameters

| Name       | Type     | Description |
| ---------- | -------- | ----------- |
| `filename` | `string` |             |

#### Returns

Type: `Promise<void>`



### `enable() => Promise<void>`



#### Returns

Type: `Promise<void>`



### `endSceneBootstrap() => Promise<void>`



#### Returns

Type: `Promise<void>`



### `exportAsJson() => Promise<string>`



#### Returns

Type: `Promise<string>`



### `exportSelectedObject(format: UpmadeObjectExportFormat) => Promise<void>`



#### Parameters

| Name     | Type             | Description |
| -------- | ---------------- | ----------- |
| `format` | `"svg" \| "png"` |             |

#### Returns

Type: `Promise<void>`



### `exportViewportAsPng() => Promise<void>`



#### Returns

Type: `Promise<void>`



### `exportViewportAsSvg() => Promise<void>`



#### Returns

Type: `Promise<void>`



### `findObjects<T extends UpmadeBaseObject>(predicate: (obj: UpmadeBaseObject<Element>) => boolean) => Promise<T[]>`



#### Parameters

| Name        | Type                                          | Description |
| ----------- | --------------------------------------------- | ----------- |
| `predicate` | `(obj: UpmadeBaseObject<Element>) => boolean` |             |

#### Returns

Type: `Promise<T[]>`



### `getActiveWorkspace() => Promise<UpmadeWorkspace>`



#### Returns

Type: `Promise<UpmadeWorkspace>`



### `getAgent(id: string) => Promise<UpmadeAgent | null>`

Returns an added agent by its ID.

#### Parameters

| Name | Type     | Description       |
| ---- | -------- | ----------------- |
| `id` | `string` | - The agent's ID. |

#### Returns

Type: `Promise<UpmadeAgent>`



### `getAgents() => Promise<UpmadeAgent[]>`

Returns the added agents.

#### Returns

Type: `Promise<UpmadeAgent[]>`



### `getAllObjects<T extends UpmadeBaseObject>() => Promise<T[]>`



#### Returns

Type: `Promise<T[]>`



### `getAvailableLocales() => Promise<LocaleCode[]>`

Gets the list of available locale codes (built-in and registered).

#### Returns

Type: `Promise<LocaleCode[]>`



### `getChatChips() => Promise<UpmadeChatBoxChip[]>`

Returns the chips above the chat box, in the order they are shown.

#### Returns

Type: `Promise<UpmadeChatBoxChip[]>`



### `getDisplayableShortcuts() => Promise<Omit<UpmadeShortcut, "action" | "condition">[]>`



#### Returns

Type: `Promise<Omit<UpmadeShortcut, "action" | "condition">[]>`



### `getLocale() => Promise<LocaleCode>`

Gets the currently active locale code.

#### Returns

Type: `Promise<LocaleCode>`



### `getObjectById<T extends UpmadeBaseObject>(id: string) => Promise<T | null>`



#### Parameters

| Name | Type     | Description |
| ---- | -------- | ----------- |
| `id` | `string` |             |

#### Returns

Type: `Promise<T>`



### `getObjectsInViewport() => Promise<UpmadeBaseObject[]>`



#### Returns

Type: `Promise<UpmadeBaseObject<HTMLElement | SVGElement>[]>`



### `getObjectsTotalCount() => Promise<number>`



#### Returns

Type: `Promise<number>`



### `getRemoteAgents() => Promise<UpmadeRemoteAgentPresence[]>`

Returns the agents of collaborators, as shared through presence.

#### Returns

Type: `Promise<UpmadeRemoteAgentPresence[]>`



### `getScreenshot(format?: "png" | "svg") => Promise<string | null>`



#### Parameters

| Name     | Type             | Description |
| -------- | ---------------- | ----------- |
| `format` | `"svg" \| "png"` |             |

#### Returns

Type: `Promise<string>`



### `getSelectedObjectSupportedExportFormats() => Promise<UpmadeObjectExportFormat[]>`



#### Returns

Type: `Promise<UpmadeObjectExportFormat[]>`



### `getSelectedObjects() => Promise<UpmadeBaseObject[]>`



#### Returns

Type: `Promise<UpmadeBaseObject<HTMLElement | SVGElement>[]>`



### `getViewport() => Promise<UpmadeViewportState>`



#### Returns

Type: `Promise<UpmadeViewportState>`



### `getWorkspaces() => Promise<UpmadeWorkspace[]>`



#### Returns

Type: `Promise<UpmadeWorkspace[]>`



### `group(objects: UpmadeBaseObject<any>[]) => Promise<UpmadeGroup | null>`



#### Parameters

| Name      | Type                      | Description |
| --------- | ------------------------- | ----------- |
| `objects` | `UpmadeBaseObject<any>[]` |             |

#### Returns

Type: `Promise<UpmadeGroup>`



### `hideContextMenu() => Promise<void>`



#### Returns

Type: `Promise<void>`



### `highlightObjectElements(objectId: string, highlights: UpmadeObjectElementHighlight[]) => Promise<void>`

Highlights elements inside an object's content, replacing its previous highlights.
Highlights are local: they are neither saved nor shown to collaborators.

#### Parameters

| Name         | Type                             | Description                                                                                     |
| ------------ | -------------------------------- | ----------------------------------------------------------------------------------------------- |
| `objectId`   | `string`                         | - The object ID.                                                                                |
| `highlights` | `UpmadeObjectElementHighlight[]` | - `{ selector, color?, label? }` entries. Every element that matches a selector is highlighted. |

#### Returns

Type: `Promise<void>`



### `importFromFile() => Promise<void>`



#### Returns

Type: `Promise<void>`



### `importFromJson(json: string) => Promise<void>`



#### Parameters

| Name   | Type     | Description |
| ------ | -------- | ----------- |
| `json` | `string` |             |

#### Returns

Type: `Promise<void>`



### `loadObjectsFromJson(json: string) => Promise<number>`



#### Parameters

| Name   | Type     | Description |
| ------ | -------- | ----------- |
| `json` | `string` |             |

#### Returns

Type: `Promise<number>`



### `loadSharedWorkspace(token: string) => Promise<void>`



#### Parameters

| Name    | Type     | Description |
| ------- | -------- | ----------- |
| `token` | `string` |             |

#### Returns

Type: `Promise<void>`



### `openContextMenu(options: { x: number; y: number; objectId?: string; }) => Promise<void>`



#### Parameters

| Name      | Type                                           | Description |
| --------- | ---------------------------------------------- | ----------- |
| `options` | `{ x: number; y: number; objectId?: string; }` |             |

#### Returns

Type: `Promise<void>`



### `openExportDialog() => Promise<void>`



#### Returns

Type: `Promise<void>`



### `openImportDialog() => Promise<void>`



#### Returns

Type: `Promise<void>`



### `openLoginDialog() => Promise<void>`



#### Returns

Type: `Promise<void>`



### `openMoreMenu() => Promise<void>`



#### Returns

Type: `Promise<void>`



### `openSettingsDialog() => Promise<void>`



#### Returns

Type: `Promise<void>`



### `openShareDialog() => Promise<void>`



#### Returns

Type: `Promise<void>`



### `openUserDialog() => Promise<void>`



#### Returns

Type: `Promise<void>`



### `openWorkspaceManagerMenu() => Promise<void>`



#### Returns

Type: `Promise<void>`



### `panTo(x: number, y: number) => Promise<void>`



#### Parameters

| Name | Type     | Description |
| ---- | -------- | ----------- |
| `x`  | `number` |             |
| `y`  | `number` |             |

#### Returns

Type: `Promise<void>`



### `panToObject(object: UpmadeBaseObject) => Promise<void>`



#### Parameters

| Name     | Type                                          | Description |
| -------- | --------------------------------------------- | ----------- |
| `object` | `UpmadeBaseObject<HTMLElement \| SVGElement>` |             |

#### Returns

Type: `Promise<void>`



### `paste(x: number, y: number) => Promise<void>`



#### Parameters

| Name | Type     | Description |
| ---- | -------- | ----------- |
| `x`  | `number` |             |
| `y`  | `number` |             |

#### Returns

Type: `Promise<void>`



### `queryObjectElements(objectId: string, selector: string, limit?: number) => Promise<UpmadeObjectElementInfo[]>`

Describes the elements inside an object's content that match a CSS selector, in document order.
The object must be mounted, which it is while it is in or near the viewport.

#### Parameters

| Name       | Type     | Description                                                |
| ---------- | -------- | ---------------------------------------------------------- |
| `objectId` | `string` | - The object ID.                                           |
| `selector` | `string` | - A CSS selector, e.g. `'button'` or `'[data-upmade-id]'`. |
| `limit`    | `number` | - Maximum number of elements, 1 to 500. Defaults to 100.   |

#### Returns

Type: `Promise<UpmadeObjectElementInfo[]>`

The matching elements, each with a `selector` that can be used to highlight it or point an agent's cursor
at it with `agent.moveTo({ objectId, selector })`.

### `redo() => Promise<void>`



#### Returns

Type: `Promise<void>`



### `registerFonts(fonts: UpmadeFontMap) => Promise<void>`

Registers custom fonts for the editor runtime.

#### Parameters

| Name    | Type                                       | Description                                                   |
| ------- | ------------------------------------------ | ------------------------------------------------------------- |
| `fonts` | `{ [x: string]: UpmadeFontRegistration; }` | - Mapping from font keys to family names or font definitions. |

#### Returns

Type: `Promise<void>`



### `registerLocales(locales: UpmadeLocale[]) => Promise<void>`

Registers additional locale definitions (with optional partial term overrides).

#### Parameters

| Name      | Type             | Description                           |
| --------- | ---------------- | ------------------------------------- |
| `locales` | `UpmadeLocale[]` | - The locale definitions to register. |

#### Returns

Type: `Promise<void>`



### `registerTool(toolName: string, toolClass: any, toolConfig?: UpmadeTextToolConfig | UpmadeBrushToolConfig | UpmadeLineToolConfig | UpmadeShapeToolConfig) => Promise<UpmadeBaseTool | null>`



#### Parameters

| Name         | Type                                                                                             | Description |
| ------------ | ------------------------------------------------------------------------------------------------ | ----------- |
| `toolName`   | `string`                                                                                         |             |
| `toolClass`  | `any`                                                                                            |             |
| `toolConfig` | `UpmadeTextToolConfig \| UpmadeBrushToolConfig \| UpmadeLineToolConfig \| UpmadeShapeToolConfig` |             |

#### Returns

Type: `Promise<UpmadeBaseTool>`



### `reinitSync() => Promise<void>`



#### Returns

Type: `Promise<void>`



### `removeAgent(agent: UpmadeAgent | string, options?: { immediate?: boolean; }) => Promise<boolean>`

Removes an agent: its running action is rolled back, its queued actions resolve with
`'agent-removed'`, and its cursor and history are dropped. The agent can be added again.
While the chat box shows, the cursor first flies back behind it; the promise resolves once the agent is
gone. `immediate: true` removes it at once.

#### Parameters

| Name      | Type                       | Description                          |
| --------- | -------------------------- | ------------------------------------ |
| `agent`   | `string \| UpmadeAgent`    | - The agent or its ID.               |
| `options` | `{ immediate?: boolean; }` | - `immediate`: skip the flight home. |

#### Returns

Type: `Promise<boolean>`

`false` if the agent was not added.

### `removeChatChips(ids: string[]) => Promise<void>`

Removes chips by ID, as if the user closed them: a selection chip stays hidden until its object is
selected again, and the chip of a picked element forgets that element.

#### Parameters

| Name  | Type       | Description |
| ----- | ---------- | ----------- |
| `ids` | `string[]` |             |

#### Returns

Type: `Promise<void>`



### `removeObject<T extends UpmadeBaseObject>(object: T) => Promise<T | null>`



#### Parameters

| Name     | Type | Description |
| -------- | ---- | ----------- |
| `object` | `T`  |             |

#### Returns

Type: `Promise<T>`



### `removeObjects<T extends UpmadeBaseObject>(objects: T[]) => Promise<T[]>`



#### Parameters

| Name      | Type  | Description |
| --------- | ----- | ----------- |
| `objects` | `T[]` |             |

#### Returns

Type: `Promise<T[]>`



### `screenToWorld(x: number, y: number) => Promise<{ x: number; y: number; }>`



#### Parameters

| Name | Type     | Description |
| ---- | -------- | ----------- |
| `x`  | `number` |             |
| `y`  | `number` |             |

#### Returns

Type: `Promise<{ x: number; y: number; }>`



### `selectAllObjectsInViewport() => Promise<void>`



#### Returns

Type: `Promise<void>`



### `selectObjects(objects: UpmadeBaseObject[]) => Promise<void>`



#### Parameters

| Name      | Type                                            | Description |
| --------- | ----------------------------------------------- | ----------- |
| `objects` | `UpmadeBaseObject<HTMLElement \| SVGElement>[]` |             |

#### Returns

Type: `Promise<void>`



### `sendBackward(object?: UpmadeBaseObject<any>) => Promise<void>`



#### Parameters

| Name     | Type                    | Description |
| -------- | ----------------------- | ----------- |
| `object` | `UpmadeBaseObject<any>` |             |

#### Returns

Type: `Promise<void>`



### `sendToBack(object?: UpmadeBaseObject<any>) => Promise<void>`



#### Parameters

| Name     | Type                    | Description |
| -------- | ----------------------- | ----------- |
| `object` | `UpmadeBaseObject<any>` |             |

#### Returns

Type: `Promise<void>`



### `setActiveTool(toolName: string) => Promise<void>`



#### Parameters

| Name       | Type     | Description |
| ---------- | -------- | ----------- |
| `toolName` | `string` |             |

#### Returns

Type: `Promise<void>`



### `setActiveWorkspace(id: string) => Promise<void>`



#### Parameters

| Name | Type     | Description |
| ---- | -------- | ----------- |
| `id` | `string` |             |

#### Returns

Type: `Promise<void>`



### `setLocale(code: LocaleCode) => Promise<void>`

Sets the active locale (language) and re-renders the UI.

#### Parameters

| Name   | Type                                    | Description                               |
| ------ | --------------------------------------- | ----------------------------------------- |
| `code` | `(string & {}) \| "en" \| "de" \| "fr"` | - The locale code to activate, e.g. 'de'. |

#### Returns

Type: `Promise<void>`



### `setLoginLoading(provider: string | null) => Promise<void>`



#### Parameters

| Name       | Type     | Description |
| ---------- | -------- | ----------- |
| `provider` | `string` |             |

#### Returns

Type: `Promise<void>`



### `setObjectElementPicking(objectId: string, enabled: boolean, options?: UpmadeObjectElementPickingOptions) => Promise<void>`

Turns element picking on or off for an object whose content has elements, such as an iframe object.
While picking, the element under the pointer is highlighted, and a click emits `objectElementPick`
instead of reaching the content. Picking works while the object is interactive, which it is while selected.

#### Parameters

| Name       | Type                                | Description                                                                         |
| ---------- | ----------------------------------- | ----------------------------------------------------------------------------------- |
| `objectId` | `string`                            | - The object ID.                                                                    |
| `enabled`  | `boolean`                           | - Whether the object picks elements.                                                |
| `options`  | `UpmadeObjectElementPickingOptions` | - `selector` limits picking to matching elements, `color` sets the highlight color. |

#### Returns

Type: `Promise<void>`



### `setViewport(x: number, y: number, scale: number) => Promise<void>`



#### Parameters

| Name    | Type     | Description |
| ------- | -------- | ----------- |
| `x`     | `number` |             |
| `y`     | `number` |             |
| `scale` | `number` |             |

#### Returns

Type: `Promise<void>`



### `t(key: UpmadeTermKey, vars?: UpmadeTermVars) => Promise<string>`

Resolves a term key to its translated string for the active locale.

#### Parameters

| Name   | Type                                 | Description                                          |
| ------ | ------------------------------------ | ---------------------------------------------------- |
| `key`  | `keyof UpmadeTerms`                  | - The term key to resolve.                           |
| `vars` | `{ [x: string]: string \| number; }` | - Optional values for `{placeholder}` interpolation. |

#### Returns

Type: `Promise<string>`



### `triggerNotification(notification: Omit<UpmadeNotification, "id"> & Partial<Pick<UpmadeNotification, "id" | "timestamp">>) => Promise<void>`

Triggers a UI notification programmatically.

#### Parameters

| Name           | Type                                                                                      | Description                                                |
| -------------- | ----------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| `notification` | `Omit<UpmadeNotification, "id"> & Partial<Pick<UpmadeNotification, "id" \| "timestamp">>` | - Notification payload. `id` and `timestamp` are optional. |

#### Returns

Type: `Promise<void>`



### `triggerSelectionChange() => Promise<void>`



#### Returns

Type: `Promise<void>`



### `undo() => Promise<void>`



#### Returns

Type: `Promise<void>`



### `ungroup(groups: UpmadeGroup[]) => Promise<UpmadeBaseObject<any>[]>`



#### Parameters

| Name     | Type            | Description |
| -------- | --------------- | ----------- |
| `groups` | `UpmadeGroup[]` |             |

#### Returns

Type: `Promise<UpmadeBaseObject<any>[]>`



### `updateObject<T extends UpmadeBaseObject>(object: T, updatedProperties: Partial<T>) => Promise<T | null>`



#### Parameters

| Name                | Type                         | Description |
| ------------------- | ---------------------------- | ----------- |
| `object`            | `T`                          |             |
| `updatedProperties` | `{ [P in keyof T]?: T[P]; }` |             |

#### Returns

Type: `Promise<T>`



### `updateWorkspace(workspace: UpmadeWorkspace) => Promise<void>`



#### Parameters

| Name        | Type              | Description |
| ----------- | ----------------- | ----------- |
| `workspace` | `UpmadeWorkspace` |             |

#### Returns

Type: `Promise<void>`



### `worldToScreen(x: number, y: number) => Promise<{ x: number; y: number; }>`



#### Parameters

| Name | Type     | Description |
| ---- | -------- | ----------- |
| `x`  | `number` |             |
| `y`  | `number` |             |

#### Returns

Type: `Promise<{ x: number; y: number; }>`



### `zoomIn(factor?: number, duration?: number) => Promise<void>`



#### Parameters

| Name       | Type     | Description |
| ---------- | -------- | ----------- |
| `factor`   | `number` |             |
| `duration` | `number` |             |

#### Returns

Type: `Promise<void>`



### `zoomOut(factor?: number, duration?: number) => Promise<void>`



#### Parameters

| Name       | Type     | Description |
| ---------- | -------- | ----------- |
| `factor`   | `number` |             |
| `duration` | `number` |             |

#### Returns

Type: `Promise<void>`



### `zoomTo(scale: number, worldX?: number, worldY?: number) => Promise<void>`



#### Parameters

| Name     | Type     | Description |
| -------- | -------- | ----------- |
| `scale`  | `number` |             |
| `worldX` | `number` |             |
| `worldY` | `number` |             |

#### Returns

Type: `Promise<void>`




## Dependencies

### Depends on

- [upmade-workspace-manager](../upmade-workspace-manager)
- [upmade-back-to-content](../upmade-back-to-content)
- [upmade-notification-card](../upmade-notification-card)
- [upmade-context-menu](../upmade-context-menu)
- [upmade-portal](../upmade-portal)
- [upmade-titlebar-menu](../upmade-titlebar-menu)
- upmade-engine
- [upmade-chat-box](../upmade-chat-box)
- [upmade-toolbar](../upmade-toolbar)
- [upmade-zoom-panel](../upmade-zoom-panel)
- [upmade-settings](../upmade-settings)
- [upmade-export](../upmade-export)
- [upmade-active-users](../upmade-active-users)
- [upmade-current-user](../upmade-current-user)
- [upmade-current-user-dialog](../upmade-current-user-dialog)
- [upmade-button](../upmade-button)
- [upmade-more-menu](../upmade-more-menu)
- [upmade-share-dialog](../upmade-share-dialog)
- [upmade-login-dialog](../upmade-login-dialog)

### Graph
```mermaid
graph TD;
  upmade-editor --> upmade-workspace-manager
  upmade-editor --> upmade-back-to-content
  upmade-editor --> upmade-notification-card
  upmade-editor --> upmade-context-menu
  upmade-editor --> upmade-portal
  upmade-editor --> upmade-titlebar-menu
  upmade-editor --> upmade-engine
  upmade-editor --> upmade-chat-box
  upmade-editor --> upmade-toolbar
  upmade-editor --> upmade-zoom-panel
  upmade-editor --> upmade-settings
  upmade-editor --> upmade-export
  upmade-editor --> upmade-active-users
  upmade-editor --> upmade-current-user
  upmade-editor --> upmade-current-user-dialog
  upmade-editor --> upmade-button
  upmade-editor --> upmade-more-menu
  upmade-editor --> upmade-share-dialog
  upmade-editor --> upmade-login-dialog
  upmade-workspace-manager --> upmade-split-button
  upmade-split-button --> upmade-icon
  upmade-split-button --> upmade-portal
  upmade-split-button --> upmade-menu
  upmade-menu --> upmade-menu-item
  upmade-menu-item --> upmade-icon
  upmade-menu-item --> upmade-portal
  upmade-back-to-content --> upmade-icon
  upmade-notification-card --> upmade-icon
  upmade-context-menu --> upmade-icon
  upmade-titlebar-menu --> upmade-menu
  upmade-engine --> upmade-icon
  upmade-engine --> upmade-object-titlebar-layer
  upmade-engine --> upmade-awareness-cursors
  upmade-engine --> upmade-agentic-cursors
  upmade-engine --> upmade-cursor-trail
  upmade-engine --> upmade-watermark
  upmade-object-titlebar-layer --> upmade-icon
  upmade-chat-box --> upmade-chat-agents
  upmade-chat-box --> upmade-icon
  upmade-chat-box --> upmade-drilldown-menu
  upmade-chat-box --> upmade-portal
  upmade-chat-agents --> upmade-icon
  upmade-drilldown-menu --> upmade-icon
  upmade-toolbar --> upmade-utility-panel
  upmade-toolbar --> upmade-icon
  upmade-toolbar --> upmade-tooltip
  upmade-toolbar --> upmade-tool-config
  upmade-toolbar --> upmade-color
  upmade-utility-panel --> upmade-icon
  upmade-tool-config --> upmade-stroke-size
  upmade-tool-config --> upmade-font-size
  upmade-tool-config --> upmade-line-endings
  upmade-tool-config --> upmade-shape-fill
  upmade-tool-config --> upmade-font-family
  upmade-tool-config --> upmade-color-palette
  upmade-tool-config --> upmade-opacity-slider
  upmade-tool-config --> upmade-icon
  upmade-stroke-size --> upmade-color
  upmade-font-size --> upmade-font
  upmade-font-family --> upmade-dropdown
  upmade-color-palette --> upmade-color
  upmade-zoom-panel --> upmade-icon
  upmade-settings --> upmade-dropdown
  upmade-settings --> upmade-slide-toggle
  upmade-settings --> upmade-numeric-input
  upmade-settings --> upmade-dialog
  upmade-settings --> upmade-master-detail
  upmade-master-detail --> upmade-icon
  upmade-export --> upmade-input
  upmade-export --> upmade-dropdown
  upmade-export --> upmade-dialog
  upmade-export --> upmade-pill-tabs
  upmade-pill-tabs --> upmade-icon
  upmade-active-users --> upmade-avatar
  upmade-current-user --> upmade-avatar
  upmade-current-user-dialog --> upmade-dialog
  upmade-current-user-dialog --> upmade-avatar
  upmade-current-user-dialog --> upmade-button
  upmade-more-menu --> upmade-icon
  upmade-more-menu --> upmade-portal
  upmade-more-menu --> upmade-menu
  upmade-share-dialog --> upmade-dialog
  upmade-share-dialog --> upmade-slide-toggle
  upmade-share-dialog --> upmade-icon
  upmade-login-dialog --> upmade-dialog
  upmade-login-dialog --> upmade-icon
  style upmade-editor fill:#f9f,stroke:#333,stroke-width:4px
```

----------------------------------------------

*Built with [StencilJS](https://stenciljs.com/)*
