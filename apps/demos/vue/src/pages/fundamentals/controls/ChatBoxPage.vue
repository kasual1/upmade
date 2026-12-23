<script setup lang="ts">
import { createScriptedTransport, UpmadeChatSession, UpmadeEditor, UpmadeWorkspace } from '@upmade/vue-editor'
import { ref } from 'vue'
import { createSeedObjects } from '../../../const/seed-objects'
import { vueThemeDark } from '../../../const/vue-theme-dark'
import { vueThemeLight } from '../../../const/vue-theme-light'
import { answerDemoPrompt, SUGGESTED_PROMPT } from '../../advanced/ai-integration/chat-script'
import { editorStyle, hostStyle, toolbarStyle } from '../../shared/demo-shared'

const isChatBoxVisible = ref(true)
const themes = [vueThemeLight, vueThemeDark]
const workspaces = [new UpmadeWorkspace({ objects: createSeedObjects() })]

// Answers from a script instead of a model. In your app, use createHttpTransport('/api/chat').
const session = new UpmadeChatSession({
  transport: createScriptedTransport(answerDemoPrompt, { delayMs: 400, stream: { chunkSize: 40, chunkDelayMs: 12 } }),
})

function setChatBoxVisible(event: Event) {
  isChatBoxVisible.value = (event.target as HTMLInputElement).checked
}
</script>

<template>
  <div :style="hostStyle">
    <div :style="toolbarStyle">
      <label class="checkbox-control">
        <input type="checkbox" :checked="isChatBoxVisible" @change="setChatBoxVisible" />
        <span>Chat box</span>
      </label>
    </div>
    <UpmadeEditor
      editorId="chat-box"
      theme="light"
      :themes="themes"
      :workspaces="workspaces"
      :isChatBoxVisible="isChatBoxVisible"
      :chatSession="session"
      :chatBoxValue="SUGGESTED_PROMPT"
      :style="editorStyle"
    />
  </div>
</template>

<style scoped>
.checkbox-control {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: #333;
  font-size: 13px;
  cursor: pointer;
}
</style>
