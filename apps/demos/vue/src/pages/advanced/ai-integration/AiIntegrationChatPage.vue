<script setup lang="ts">
import { createScriptedTransport, UpmadeChatSession, UpmadeEditor } from '@upmade/vue-editor'
import { vueThemeDark } from '../../../const/vue-theme-dark'
import { vueThemeLight } from '../../../const/vue-theme-light'
import { editorStyle, hostStyle } from '../../shared/demo-shared'
import { answerDemoPrompt, SUGGESTED_PROMPT } from './chat-script'

const themes = [vueThemeLight, vueThemeDark]

// Created once per page: the session keeps the conversation and runs the model's tool calls on the canvas. It opts out
// of Vue's reactivity, so a plain const is enough.
const session = new UpmadeChatSession({
  transport: createScriptedTransport(answerDemoPrompt, { delayMs: 400, stream: { chunkSize: 40, chunkDelayMs: 12 } }),
})
</script>

<template>
  <div :style="hostStyle">
    <UpmadeEditor
      editorId="ai-integration-chat"
      theme="light"
      :themes="themes"
      :isPanningEnabled="false"
      :isZoomingEnabled="false"
      :isChatBoxVisible="true"
      :chatSession="session"
      :chatBoxValue="SUGGESTED_PROMPT"
      :style="editorStyle"
    />
  </div>
</template>
