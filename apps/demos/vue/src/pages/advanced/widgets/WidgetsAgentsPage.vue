<script setup lang="ts">
import { createScriptedTransport, getEditorRef, UpmadeChatSession, UpmadeEditor } from '@upmade/vue-editor'
import { documentWidget } from '@upmade/widget-document'
import { spreadsheetWidget } from '@upmade/widget-spreadsheet'
import { ref } from 'vue'
import ChatTranscript from '../../../components/ChatTranscript.vue'
import { useInfoPanel } from '../../../components/info-panel'
import InfoPanel from '../../../components/InfoPanel.vue'
import InfoPanelToggle from '../../../components/InfoPanelToggle.vue'
import Toolbar from '../../../components/Toolbar.vue'
import { vueThemeDark } from '../../../const/vue-theme-dark'
import { vueThemeLight } from '../../../const/vue-theme-light'
import { contentEditorStyle, contentStyle, hostStyle } from '../../shared/demo-shared'
import { answerWidgetsPrompt, LABELS_PROMPT, TOTAL_PROMPT } from './agents-script'
import { listCustomersTool } from './customers-tool'
import { BUDGET } from './widgets-content'

const infoPanel = useInfoPanel({ hasToolbarToggle: true, showOnMobile: true })
const editor = getEditorRef('editor')
const themes = [vueThemeLight, vueThemeDark]
const widgets = [documentWidget, spreadsheetWidget]
const chatBoxValue = ref(LABELS_PROMPT)
const canUndo = ref(false)

// Created once per page. The model gets the tools for widgets because widgets are registered.
const session = new UpmadeChatSession({
  transport: createScriptedTransport(answerWidgetsPrompt, { delayMs: 400, stream: { chunkSize: 40, chunkDelayMs: 12 } }),
  tools: [listCustomersTool],
})
session.on('change', () => (canUndo.value = !session.running))

async function onReady() {
  const sheet = await editor.value?.addWidget(spreadsheetWidget, {
    name: 'Budget',
    x: -170,
    y: -180,
    width: 340,
    height: 300,
  })
  if (!editor.value || !sheet) {
    return
  }

  await editor.value.callWidget(sheet, 'set_cells', { cells: BUDGET })
  await editor.value.callWidget(sheet, 'format_cells', { range: 'A1:C1', format: { bold: true, border: 'bottom' } })
  await editor.value.callWidget(sheet, 'format_cells', {
    range: 'B:C',
    format: { number: 'currency:EUR:0', align: 'right' },
  })
}

/** The model works as the user, so everything a prompt changed is one step for undo. */
async function undoPrompt() {
  await editor.value?.undo()
  canUndo.value = false
}
</script>

<template>
  <div :style="hostStyle">
    <Toolbar>
      <button @click="chatBoxValue = LABELS_PROMPT">Address Labels</button>
      <button @click="chatBoxValue = TOTAL_PROMPT">Total Row</button>
      <button :disabled="!canUndo" @click="undoPrompt">Undo</button>
      <InfoPanelToggle :panel="infoPanel" />
    </Toolbar>
    <div :style="contentStyle">
      <UpmadeEditor
        ref="editor"
        editorId="widgets-agents"
        theme="light"
        :themes="themes"
        :widgets="widgets"
        :isPanningEnabled="false"
        :isZoomingEnabled="false"
        :isMoreMenuVisible="false"
        :isWorkspaceManagerVisible="false"
        :isChatBoxVisible="true"
        :chatSession="session"
        :chatBoxValue="chatBoxValue"
        :style="contentEditorStyle"
        @chatSubmit="chatBoxValue = ''"
        @isReady="onReady"
        @objectsRemoved="editor?.centerAllObjects()"
      />
      <InfoPanel :panel="infoPanel" width="260px" bodyPadding="0" contentColumn>
        <ChatTranscript :session="session" />
      </InfoPanel>
    </div>
  </div>
</template>
