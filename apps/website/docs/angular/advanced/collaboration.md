---
sidebar_label: Collaboration
displayed_sidebar: tutorialSidebar
title: "Collaboration Concept | Upmade for Angular"
description: "Understand the core concept of Collaboration in Upmade — cross-tab sync and multi-user editing using Yjs providers."
---

import LiveDemo from '@site/src/components/LiveDemo';

# Collaboration

## Overview

Collaboration in Upmade is built on sync providers, the same mechanism used for persistence. Register collaboration providers through the editor's `syncConfig` prop to control *where* and *how* document state is shared across tabs and users. Providers are composable and can combine local browser channels with network transport.

Upmade comes with the following built-in collaboration providers:

- [BroadcastChannel Provider](../api-reference/providers.md#broadcast-provider)
- [WebSocket Provider](../api-reference/providers.md#websocket-provider)
- [Hocuspocus Provider](../api-reference/providers.md#hocuspocus-provider)

## Cross-Tab Sync

Use `BroadcastSyncProvider` to synchronize document updates across browser tabs on the same device through the BroadcastChannel API.

By default, the tabs share only the document. To share presence between the tabs as well, that is the cursors and selections of users and the [agents](./ai-agents.md) of each tab, use `BroadcastSyncProvider.with({ awareness: true })`. See [Broadcast Provider](../api-reference/providers.md#broadcast-provider).

<LiveDemo
  repoUrl="https://github.com/kasual1/upmade/tree/main/apps/demos/angular"
  demoPath="/advanced/collaboration/local"
  repoFiles={['src/app/pages/advanced/collaboration/collaboration-local.component.ts']}
/>

## Real-Time Multi-User Sync

To collaborate across devices or users, combine local persistence with a network provider. A common production pattern uses `IndexedDBSyncProvider` for offline resilience together with `HocuspocusSyncProvider` (or `WebSocketSyncProvider`) for real-time sync. The `HocuspocusSyncProvider` also supports connection multiplexing for managing multiple documents efficiently.

Network providers share presence: collaborators see each other's cursors and selections, and the [agents](./ai-agents.md) of each editor.

<LiveDemo
  repoUrl="https://github.com/kasual1/upmade/tree/main/apps/demos/angular"
  demoPath="/advanced/collaboration/realtime"
  repoFiles={['src/app/pages/advanced/collaboration/collaboration-realtime.component.ts']}
/>

## Users

Give everybody on the board a [`user`](./user-management.md#setting-the-user) with an ID of their own. The ID tells whose selection is whose. Without it, or with the same ID, people take each other's selection away, and stop each other while they type in a [widget](./widgets.md). Two tabs with the same ID count as one person, too.

Signed-in people have an ID already. For everybody else, make one up. With `isGuest`, the editor still offers them to sign in:

```ts
import { type IUpmadeUser } from '@upmade/angular-editor';

readonly user: IUpmadeUser = { id: crypto.randomUUID(), displayName: 'Guest', isGuest: true };
```

```html
<upmade-editor [user]="user" [syncConfig]="syncConfig"></upmade-editor>
```

## Widgets

The data of [widgets](./widgets.md#working-together-and-undo) is part of the document, so the same providers share it. Before you register the first widget, update all apps that open your boards to Upmade 0.7.4 or later.

## Carets

While a collaborator edits a text or the text in a shape, the others see their caret there, blinking, in the collaborator's `color` (of the `user` they are signed in as) and as wide as their own caret, see [Text](../api-reference/theming.md#text). Their name sits at the caret's top-right instead of at their cursor, whose arrow hides as they type and shows while they move the pointer. Where the caret can't be placed exactly, such as at a line wrap, in a line with right-to-left text, or past the edge of a shape that cuts its text off, it isn't drawn, and their name stays at their cursor or above their selection.

Carets are shared as presence, like cursors: with a network provider, or between tabs with `BroadcastSyncProvider.with({ awareness: true })`. In the states of the `awarenessChange` event, a collaborator's caret is the `textCaret` field: `{ objectId, head }`, the text and the caret's position in its document, or `null` while they edit no text.

## API Details

For the full list of related APIs, see the following reference sections.

- [Collaboration](../api-reference/editor.md#collaboration)
