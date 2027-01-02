---
sidebar_label: Import/Export
displayed_sidebar: tutorialSidebar
title: "Import/Export Concept | Upmade for Angular"
description: "Understand how to programmatically export the viewport as PNG or SVG, export the workspace as JSON, and import a workspace from JSON in Upmade."
---

import LiveDemo from '@site/src/components/LiveDemo';

# Import/Export

## Overview

Upmade lets you export the current viewport as PNG or SVG and lets you export and import workspaces as JSON. This is useful when you want to save a visual snapshot, preserve an editable canvas state, or move a workspace between environments. 

You can either use the dedicated [export dialog](../fundamentals/controls.md#export-dialog) and [import dialog](../fundamentals/controls.md#import-dialog), or handle these operations programmatically from code.

## Exporting the Viewport

Call `exportViewportAsPng()` or `exportViewportAsSvg()` on the editor to export the current viewport and trigger a browser download.

<LiveDemo
  repoUrl="https://github.com/kasual1/upmade/tree/main/apps/demos/angular"
  demoPath="/advanced/import-export/viewport-export"
  repoFiles={['src/app/pages/advanced/import-export/import-export-viewport-export.component.ts']}
/>

The picture of a [widget](./widgets.md) is a card with its icon and title. To get what is in it, use [the exports of the widget](./widgets.md#export).

## Exporting the Workspace

Call `exportAsJson()` on the engine to serialize the active workspace into a JSON string. If you just need a file download instead of the raw string, call `downloadAsJson()`.

<LiveDemo
  repoUrl="https://github.com/kasual1/upmade/tree/main/apps/demos/angular"
  demoPath="/advanced/import-export/workspace-export"
  repoFiles={['src/app/pages/advanced/import-export/import-export-workspace-export.component.ts']}
/>

The JSON includes the data of [widgets](./widgets.md), but not their code. Images and the files of widgets are part of it as long as they are stored in the browser. With an upload server of your own, it only has references to them.

## Importing a Workspace

To import a previously exported workspace, use `importFromJson()`. This will create a new workspace with the imported data and automaticallyswitch to it.

<LiveDemo
  repoUrl="https://github.com/kasual1/upmade/tree/main/apps/demos/angular"
  demoPath="/advanced/import-export/workspace-import"
  repoFiles={['src/app/pages/advanced/import-export/import-export-workspace-import.component.ts']}
/>

[Widgets](./widgets.md#versions-and-missing-widgets) that your app hasn't registered are imported too. They show a placeholder until you register them.

To load the objects of an export into the current workspace instead, call [`loadObjectsFromJson()`](../api-reference/engine.md#loadobjectsfromjson) on the engine. Of a widget that is still on the board, this only writes what differs, and undoing it keeps what others have changed since.

## Objects From Newer Versions

A workspace can contain objects that your version of Upmade can't read, for example of a type that a later version added. The workspace still loads, with a placeholder for each of these objects. Users can move and delete a placeholder, but not copy it. Everything else that is stored for the object stays unchanged.

- **Exporting** keeps these objects in the JSON and logs a warning with their IDs, because some of their data may be stored elsewhere and missing from the export.
- **Importing** skips them and logs a warning. A group keeps its other objects.

## API Details

For the full list of related APIs, see the following reference sections.

- [Export & Import](../api-reference/editor.md#export--import)
