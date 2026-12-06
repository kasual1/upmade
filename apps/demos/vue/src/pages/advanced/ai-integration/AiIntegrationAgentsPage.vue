<script setup lang="ts">
import { UpmadeChatSession, UpmadeEditor, UpmadeWorkspace } from '@upmade/vue-editor'
import { vueThemeDark } from '../../../const/vue-theme-dark'
import { vueThemeLight } from '../../../const/vue-theme-light'
import { editorStyle, hostStyle } from '../../shared/demo-shared'
import { createDemoTransport, SUGGESTED_PROMPT } from './chat-script'

const USER = { id: 'demo-user', name: 'Demo User' }

const themes = [vueThemeLight, vueThemeDark]
const workspaces = [new UpmadeWorkspace()]

// One session for the whole chat box: a prompt addressed to an agent runs in that agent's own session
// (`session.forAgent(agent)`), so several agents can work at once.
// Kept as a plain const so Vue never wraps it in a reactive proxy.
const session = new UpmadeChatSession({ transport: createDemoTransport() })
</script>

<template>
  <div :style="hostStyle">
    <UpmadeEditor
      editorId="ai-integration-agents"
      theme="light"
      :themes="themes"
      :workspaces="workspaces"
      :user="USER"
      :isChatBoxVisible="true"
      :isChatBoxAddAgentVisible="true"
      :chatSession="session"
      chatBoxAgentId="pink"
      :chatBoxValue="SUGGESTED_PROMPT"
      :isMoreMenuVisible="false"
      :isWorkspaceManagerVisible="false"
      :style="editorStyle"
    />
  </div>
</template>
