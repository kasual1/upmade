<script setup lang="ts">
import {
  createScriptedTransport,
  getEditorRef,
  UpmadeChatSession,
  type UpmadeChatTransport,
  UpmadeEditor,
} from '@upmade/vue-editor'
import { ref } from 'vue'
import { vueThemeDark } from '../../../const/vue-theme-dark'
import { vueThemeLight } from '../../../const/vue-theme-light'
import { editorStyle, hostStyle } from '../../shared/demo-shared'
import { answerDemoPrompt, SUGGESTED_PROMPT } from './chat-script'

const editor = getEditorRef('editor')
const themes = [vueThemeLight, vueThemeDark]
const chatBoxValue = ref(SUGGESTED_PROMPT)
let lastPrompt = ''

const session = new UpmadeChatSession({ transport: createBusyTransport() })

session.on('end', ({ status }) => {
  if (status === 'error') {
    void editor.value?.triggerNotification({ type: 'error', message: 'The server is busy. Please send your prompt again.' })
    // Sending cleared the chat box: put the prompt back, so it can be sent again.
    chatBoxValue.value = lastPrompt
  }
})

function rememberPrompt(event: CustomEvent<string>) {
  lastPrompt = event.detail
  chatBoxValue.value = ''
}

/**
 * Stands in for a server that is busy at first: the first request fails, the ones after it are answered from a script.
 * In your app, use createHttpTransport('/api/chat'), which throws when your server answers with an error.
 */
function createBusyTransport(): UpmadeChatTransport {
  const scripted = createScriptedTransport(answerDemoPrompt, { delayMs: 400, stream: { chunkSize: 40, chunkDelayMs: 12 } })
  let isBusy = true

  return async (request, options) => {
    if (isBusy) {
      isBusy = false
      await new Promise(resolve => setTimeout(resolve, 1000))
      throw new Error('503 Service Unavailable')
    }
    return scripted(request, options)
  }
}
</script>

<template>
  <div :style="hostStyle">
    <UpmadeEditor
      ref="editor"
      editorId="ai-integration-prompt-end"
      theme="light"
      :themes="themes"
      :isPanningEnabled="false"
      :isZoomingEnabled="false"
      :isChatBoxVisible="true"
      :chatSession="session"
      :chatBoxValue="chatBoxValue"
      :style="editorStyle"
      @chatSubmit="rememberPrompt"
    />
  </div>
</template>
