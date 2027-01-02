<script setup lang="ts">
import { BroadcastSyncProvider, IndexedDBSyncProvider, UpmadeEditor, UpmadeWorkspace } from '@upmade/vue-editor'
import { checklistWidget } from '@upmade/widget-checklist'

const syncConfig = { providers: [IndexedDBSyncProvider, BroadcastSyncProvider] }
const workspaces = [new UpmadeWorkspace({ id: 'widgets', name: 'Widgets' })]
const widgets = [checklistWidget]
</script>

<template>
  <main>
    <UpmadeEditor
      theme="light"
      :sync-config="syncConfig"
      :workspaces="workspaces"
      active-workspace-id="widgets"
      :widgets="widgets"
    />
  </main>
</template>
