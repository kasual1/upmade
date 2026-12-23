<script setup lang="ts">
import {
  UpmadeAgent,
  type UpmadeChatBoxAgentItem,
  UpmadeChatSession,
  UpmadeEditor,
  UpmadeWorkspace,
} from '@upmade/vue-editor'
import { vueThemeDark } from '../../../const/vue-theme-dark'
import { vueThemeLight } from '../../../const/vue-theme-light'
import { createSeedObjects } from '../../../const/seed-objects'
import { editorStyle, hostStyle } from '../../shared/demo-shared'
import { createAgentsTransport, SUGGESTED_PROMPT } from './agents-script'

/** The agents "Add agent" offers, in place of Pink, Green and Yellow. `shape` is the face each one shows. */
const AGENT_ITEMS: UpmadeChatBoxAgentItem[] = [
  { id: 'designer', label: 'Designer', color: '#7C3AED', shape: 'circle' },
  { id: 'writer', label: 'Writer', color: '#0EA5E9', shape: 'pill' },
]

const themes = [vueThemeLight, vueThemeDark]
const workspaces = [new UpmadeWorkspace({ objects: createSeedObjects() })]

// On the board from the start, and selected above the chat box with chatBoxAgentId="helper". Its color matches no
// item, so it shows a dot instead of a face.
const agents = [new UpmadeAgent({ id: 'helper', name: 'Helper', color: '#F59E0B' })]

// Answers from a script instead of a model. In your app, use createHttpTransport('/api/chat').
const session = new UpmadeChatSession({ transport: createAgentsTransport() })
</script>

<template>
  <div :style="hostStyle">
    <UpmadeEditor
      editorId="agents-custom"
      chatBoxAgentId="helper"
      theme="light"
      :themes="themes"
      :workspaces="workspaces"
      :agents="agents"
      :isChatBoxVisible="true"
      :isChatBoxAddAgentVisible="true"
      :chatBoxAgentItems="AGENT_ITEMS"
      :chatSession="session"
      :chatBoxValue="SUGGESTED_PROMPT"
      :style="editorStyle"
    />
  </div>
</template>
