<script setup lang="ts">
import {
  createScriptedTransport,
  getEditorRef,
  UpmadeChatSession,
  UpmadeEditor,
  UpmadeWorkspace,
} from '@upmade/vue-editor'
import { ref } from 'vue'
import ChatTranscript from '../../../components/ChatTranscript.vue'
import InfoPanel from '../../../components/InfoPanel.vue'
import { vueThemeDark } from '../../../const/vue-theme-dark'
import { vueThemeLight } from '../../../const/vue-theme-light'
import { createSeedObjects } from '../../../const/seed-objects'
import { contentEditorStyle, contentStyle, hostStyle } from '../../shared/demo-shared'
import { answerChipsPrompt, SUGGESTED_PROMPT } from './chips-script'

const editor = getEditorRef('editor')
const themes = [vueThemeLight, vueThemeDark]
const workspaces = [new UpmadeWorkspace({ objects: createSeedObjects() })]
const isSelectionReferenced = ref(true)

const session = new UpmadeChatSession({
  transport: createScriptedTransport(answerChipsPrompt, { delayMs: 400, stream: { chunkSize: 40, chunkDelayMs: 12 } }),
})

async function selectCircle() {
  const circle = (await editor.value?.getAllObjects())?.find(object => object.name === 'Circle')
  if (circle) {
    await editor.value?.selectObjects([circle])
  }
}

function setSelectionReferenced(event: CustomEvent<boolean>) {
  isSelectionReferenced.value = event.detail
}
</script>

<template>
  <div :style="hostStyle">
    <div :style="contentStyle">
      <UpmadeEditor
        ref="editor"
        editorId="ai-integration-chips"
        theme="light"
        :themes="themes"
        :workspaces="workspaces"
        :isPanningEnabled="false"
        :isZoomingEnabled="false"
        :isChatBoxVisible="true"
        :chatSession="session"
        :isSelectionReferenced="isSelectionReferenced"
        :chatBoxValue="SUGGESTED_PROMPT"
        :style="contentEditorStyle"
        @isSelectionReferencedChange="setSelectionReferenced"
        @isReady="selectCircle"
      />
      <InfoPanel width="260px" bodyPadding="0" contentColumn>
        <ChatTranscript :session="session" />
      </InfoPanel>
    </div>
  </div>
</template>
