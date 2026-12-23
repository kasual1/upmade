<script setup lang="ts">
import { createScriptedTransport, UpmadeAgent, UpmadeChatSession, UpmadeEditor } from '@upmade/vue-editor'
import { shallowRef } from 'vue'
import ChatTranscript from '../../../components/ChatTranscript.vue'
import InfoPanel from '../../../components/InfoPanel.vue'
import { vueThemeDark } from '../../../const/vue-theme-dark'
import { vueThemeLight } from '../../../const/vue-theme-light'
import { contentEditorStyle, contentStyle, hostStyle } from '../../shared/demo-shared'
import { answerFlowchartPromptAndSelectAll, SUGGESTED_PROMPT } from '../ai-integration/canvas-tools-script'

const themes = [vueThemeLight, vueThemeDark]

const session = new UpmadeChatSession({
  agent: new UpmadeAgent({ id: 'assistant', name: 'Assistant', color: '#7C3AED' }),
  transport: createScriptedTransport(answerFlowchartPromptAndSelectAll, { delayMs: 400, stream: { chunkSize: 40, chunkDelayMs: 12 } }),
})

const boundSession = shallowRef<UpmadeChatSession>()
</script>

<template>
  <div :style="hostStyle">
    <div :style="contentStyle">
      <UpmadeEditor
        editorId="agents-assistant"
        chatBoxAgentId="assistant"
        theme="light"
        :themes="themes"
        :isChatBoxVisible="true"
        :chatSession="boundSession"
        :chatBoxValue="SUGGESTED_PROMPT"
        :style="contentEditorStyle"
        @isReady="boundSession = session"
      />
      <InfoPanel width="260px" bodyPadding="0" contentColumn>
        <ChatTranscript :session="session" />
      </InfoPanel>
    </div>
  </div>
</template>
