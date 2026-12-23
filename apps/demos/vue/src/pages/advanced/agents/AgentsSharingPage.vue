<script setup lang="ts">
import {
  BroadcastSyncProvider,
  createScriptedTransport,
  type IUpmadeUser,
  UpmadeAgent,
  UpmadeChatSession,
  UpmadeEditor,
  type UpmadeSyncConfig,
  UpmadeWorkspace,
} from '@upmade/vue-editor'
import { ref } from 'vue'
import { vueThemeDark } from '../../../const/vue-theme-dark'
import { vueThemeLight } from '../../../const/vue-theme-light'
import { editorStyle, hostStyle, toolbarStyle } from '../../shared/demo-shared'
import { answerFlowchartPrompt, SUGGESTED_PROMPT } from '../ai-integration/canvas-tools-script'

/** The colors the tabs' Assistants are picked from. */
const COLORS = ['#7C3AED', '#0EA5E9', '#F59E0B', '#10B981', '#EC4899']

const themes = [vueThemeLight, vueThemeDark]
// Awareness shares presence between the tabs: each tab sees the other tab's agent at work.
const syncConfig: UpmadeSyncConfig = { providers: [BroadcastSyncProvider.with({ awareness: true })] }
const tabId = Math.random().toString(36).slice(2, 6)
// One user per tab, so the other tab counts as a collaborator.
const user: IUpmadeUser = { id: `tab-${tabId}`, displayName: `Tab ${tabId}` }
// A fixed ID, so both tabs open the same board. No seed objects, or each tab would add its own copies.
const workspaces = [new UpmadeWorkspace({ id: 'agents-sharing-demo', name: 'Sharing' })]

// Each tab has its own Assistant, named after the tab, in a color picked from the tab ID.
const agent = new UpmadeAgent({
  id: `assistant-${tabId}`,
  name: `Assistant ${tabId}`,
  color: COLORS[parseInt(tabId, 36) % COLORS.length],
})
const isShared = ref(agent.broadcast)

// The model works through the Assistant's cursor.
// Answers from a script instead of a model. In your app, use createHttpTransport('/api/chat').
const session = new UpmadeChatSession({
  agent,
  transport: createScriptedTransport(answerFlowchartPrompt, { delayMs: 400, stream: { chunkSize: 40, chunkDelayMs: 12 } }),
})

function setShared(event: Event) {
  // Off: the other tab no longer sees the Assistant, at once. Its changes still sync.
  agent.broadcast = (event.target as HTMLInputElement).checked
  isShared.value = agent.broadcast
}
</script>

<template>
  <div :style="hostStyle">
    <div :style="toolbarStyle">
      <label :style="{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '13px', color: '#333', cursor: 'pointer' }">
        <input type="checkbox" :checked="isShared" @change="setShared" />
        <span>Share my agent</span>
      </label>
      <span :style="{ marginLeft: 'auto', fontSize: '12px', color: '#888' }">Open this page in a second tab</span>
    </div>
    <UpmadeEditor
      editorId="agents-sharing"
      :syncConfig="syncConfig"
      :user="user"
      theme="light"
      :themes="themes"
      :workspaces="workspaces"
      :isMoreMenuVisible="false"
      :isWorkspaceManagerVisible="false"
      :isChatBoxVisible="true"
      :chatSession="session"
      :chatBoxValue="SUGGESTED_PROMPT"
      :style="editorStyle"
    />
  </div>
</template>
