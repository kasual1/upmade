<script setup lang="ts">
import { createScriptedTransport, UpmadeChatSession, UpmadeEditor, UpmadeWorkspace } from '@upmade/vue-editor'
import { vueThemeDark } from '../../../const/vue-theme-dark'
import { vueThemeLight } from '../../../const/vue-theme-light'
import { editorStyle, hostStyle } from '../../shared/demo-shared'
import { answerDemoPrompt, SUGGESTED_PROMPT } from './chat-script'

const USER = { id: 'demo-user', name: 'Demo User' }

const themes = [vueThemeLight, vueThemeDark]
const workspaces = [new UpmadeWorkspace()]

// Created once per page instance: the session keeps the conversation and runs the model's tool calls on the canvas.
// Kept as a plain const so Vue never wraps it in a reactive proxy.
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
      :workspaces="workspaces"
      :user="USER"
      :isChatBoxVisible="true"
      :chatSession="session"
      :chatBoxValue="SUGGESTED_PROMPT"
      :isMoreMenuVisible="false"
      :isWorkspaceManagerVisible="false"
      :style="editorStyle"
    />
  </div>
</template>
