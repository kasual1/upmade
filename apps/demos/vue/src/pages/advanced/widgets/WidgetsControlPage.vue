<script setup lang="ts">
import { getEditorRef, UpmadeEditor, UpmadeWidgetObject, type UpmadeBaseObject } from '@upmade/vue-editor'
import { checklistWidget, type Checklist } from '@upmade/widget-checklist'
import { computed, ref, shallowRef } from 'vue'
import { useInfoPanel } from '../../../components/info-panel'
import InfoPanel from '../../../components/InfoPanel.vue'
import InfoPanelToggle from '../../../components/InfoPanelToggle.vue'
import Toolbar from '../../../components/Toolbar.vue'
import { vueThemeDark } from '../../../const/vue-theme-dark'
import { vueThemeLight } from '../../../const/vue-theme-light'
import { editorStyle, hostStyle } from '../../shared/demo-shared'

const TASKS: Checklist['data'] = {
  title: 'Summer party',
  items: {
    music: { text: 'Choose the music', done: true, order: 1 },
    cake: { text: 'Order the cake', done: false, order: 2 },
  },
}

const infoPanel = useInfoPanel({ hasToolbarToggle: true, showOnMobile: true })
const editor = getEditorRef('editor')
const themes = [vueThemeLight, vueThemeDark]
const widgets = ref([checklistWidget])
const checklist = shallowRef<UpmadeWidgetObject<Checklist> | null>(null)
const data = shallowRef<Checklist['data'] | null>(null)
const exportedText = ref('')
const tasks = computed(() => Object.values(data.value?.items ?? {}))
const doneCount = computed(() => tasks.value.filter(task => task.done).length)

function onReady() {
  void editor.value?.addWidget(checklistWidget, { x: -160, y: -185, width: 320, height: 300, data: TASKS })
}

function onObjectsChange(event: CustomEvent<UpmadeBaseObject[]>) {
  const widget = event.detail.find(
    (object): object is UpmadeWidgetObject<Checklist> => object instanceof UpmadeWidgetObject,
  )
  checklist.value = widget ?? null
  data.value = widget?.data ?? null
}

async function addTask() {
  if (!checklist.value) {
    return
  }

  await editor.value?.callWidget(checklist.value, 'add_items', { texts: ['Water the plants'] })
}

async function completeAll() {
  if (!checklist.value) {
    return
  }

  const items = Object.fromEntries(Object.keys(checklist.value.data.items).map(id => [id, { done: true }]))
  await editor.value?.updateWidget(checklist.value, { items })
}

async function exportText() {
  if (!checklist.value) {
    return
  }

  const file = await editor.value?.exportWidget(checklist.value, 'txt')
  exportedText.value = (await file?.text()) ?? ''
}
</script>

<template>
  <div :style="hostStyle">
    <Toolbar>
      <button :disabled="!checklist" @click="addTask">Add Task</button>
      <button :disabled="!checklist" @click="completeAll">Complete All</button>
      <button :disabled="!checklist" @click="exportText">Export Text</button>
      <InfoPanelToggle :panel="infoPanel" />
    </Toolbar>
    <div class="content">
      <UpmadeEditor
        ref="editor"
        editorId="widgets-control"
        theme="light"
        :themes="themes"
        :widgets="widgets"
        :isPanningEnabled="false"
        :isZoomingEnabled="false"
        :isMoreMenuVisible="false"
        :isWorkspaceManagerVisible="false"
        :style="editorStyle"
        @isReady="onReady"
        @objectsChange="onObjectsChange"
      />
      <InfoPanel :panel="infoPanel" width="220px">
        <h3>{{ data?.title ?? 'No checklist' }}</h3>
        <p>{{ doneCount }} of {{ tasks.length }} done</p>
        <h3>Export</h3>
        <pre>{{ exportedText }}</pre>
      </InfoPanel>
    </div>
  </div>
</template>

<style scoped>
.content {
  display: flex;
  flex: 1;
  min-height: 0;
  position: relative;
}

pre {
  margin: 0;
  white-space: pre-wrap;
}
</style>
