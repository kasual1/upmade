<script setup lang="ts">
import { createScriptedTransport, UpmadeChatSession, UpmadeEditor } from '@upmade/vue-editor'
import ChatTranscript from '../../../components/ChatTranscript.vue'
import InfoPanel from '../../../components/InfoPanel.vue'
import { vueThemeDark } from '../../../const/vue-theme-dark'
import { vueThemeLight } from '../../../const/vue-theme-light'
import { contentEditorStyle, contentStyle, hostStyle } from '../../shared/demo-shared'
import { answerReportPrompt, SUGGESTED_PROMPT } from './custom-tool-script'
import { addSalesReportTool } from './sales-report-tool'

const themes = [vueThemeLight, vueThemeDark]

// Created once per page: the session keeps the conversation and runs the model's tool calls on the canvas. It opts out
// of Vue's reactivity, so a plain const is enough.
const session = new UpmadeChatSession({
  transport: createScriptedTransport(answerReportPrompt, { delayMs: 400, stream: { chunkSize: 40, chunkDelayMs: 12 } }),
  tools: [addSalesReportTool],
})
</script>

<template>
  <div :style="hostStyle">
    <div :style="contentStyle">
      <UpmadeEditor
        editorId="ai-integration-custom-tool"
        theme="light"
        :themes="themes"
        :isPanningEnabled="false"
        :isZoomingEnabled="false"
        :isChatBoxVisible="true"
        :chatSession="session"
        :chatBoxValue="SUGGESTED_PROMPT"
        :style="contentEditorStyle"
      />
      <InfoPanel width="260px" bodyPadding="0" contentColumn>
        <ChatTranscript :session="session" />
      </InfoPanel>
    </div>
  </div>
</template>
