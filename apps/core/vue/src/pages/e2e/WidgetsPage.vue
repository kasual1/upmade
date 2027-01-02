<script setup lang="ts">
import { BroadcastSyncProvider, IndexedDBSyncProvider, UpmadeEditor, UpmadeWorkspace } from '@upmade/vue-editor'
import { checklistWidget } from '@upmade/widget-checklist'
import { onMounted, onUnmounted, ref } from 'vue'

const syncConfig = { providers: [IndexedDBSyncProvider, BroadcastSyncProvider] }
const workspaces = [new UpmadeWorkspace({ id: 'widgets', name: 'Widgets' })]
// Everything in it that isn't frozen is a proxy.
const widgets = ref([{ widget: checklistWidget }])

/** Registers the same widgets again. Tests cause it with the event `render-app`. */
const render = () => (widgets.value = [...widgets.value])
onMounted(() => addEventListener('render-app', render))
onUnmounted(() => removeEventListener('render-app', render))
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
