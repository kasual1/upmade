<script setup lang="ts">
import {
  createScriptedTransport,
  type UpmadeChatBoxAgentItem,
  UpmadeChatSession,
  UpmadeEditor,
  UpmadeWorkspace,
} from '@upmade/vue-editor'
import { vueThemeDark } from '../../../const/vue-theme-dark'
import { vueThemeLight } from '../../../const/vue-theme-light'
import { editorStyle, hostStyle } from '../../shared/demo-shared'
import { answerDemoPrompt, SUGGESTED_PROMPT } from './chat-script'

const USER = { id: 'demo-user', name: 'Demo User' }

const themes = [vueThemeLight, vueThemeDark]
const workspaces = [new UpmadeWorkspace()]

/** The agents "Add agent" and the "@" menu offer, in place of Pink, Green and Yellow. */
const agentItems: UpmadeChatBoxAgentItem[] = [
  { id: 'designer', label: 'Designer', color: '#7C3AED', shape: 'circle' },
  { id: 'writer', label: 'Writer', color: '#0EA5E9', shape: 'pill' },
]

// One session for the whole chat box: a prompt addressed to an agent runs in that agent's own session
// (`session.forAgent(agent)`), so several agents can work at once.
// Kept as a plain const so Vue never wraps it in a reactive proxy.
const session = new UpmadeChatSession({
  transport: createScriptedTransport(answerDemoPrompt, { delayMs: 400, stream: { chunkSize: 40, chunkDelayMs: 12 } }),
})
</script>

<template>
  <div :style="hostStyle">
    <UpmadeEditor
      editorId="ai-integration-custom-agents"
      theme="light"
      :themes="themes"
      :workspaces="workspaces"
      :user="USER"
      :isChatBoxVisible="true"
      :isChatBoxAddAgentVisible="true"
      :chatBoxAgentItems="agentItems"
      :chatSession="session"
      chatBoxAgentId="designer"
      :chatBoxValue="SUGGESTED_PROMPT"
      :isMoreMenuVisible="false"
      :isWorkspaceManagerVisible="false"
      :style="editorStyle"
    />
  </div>
</template>
