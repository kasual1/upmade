<script setup lang="ts">
import { UpmadeChatSession, UpmadeEditor, UpmadeIframeObject, type UpmadeObjectConfig } from '@upmade/vue-editor'
import ChatTranscript from '../../../components/ChatTranscript.vue'
import InfoPanel from '../../../components/InfoPanel.vue'
import { vueThemeDark } from '../../../const/vue-theme-dark'
import { vueThemeLight } from '../../../const/vue-theme-light'
import { contentEditorStyle, contentStyle, hostStyle } from '../../shared/demo-shared'
import { BUILD_PROMPT, createGenerativeUiTransport } from './widget-script'

const themes = [vueThemeLight, vueThemeDark].map(theme => ({
  ...theme,
  iframe: { borderRadius: '22px', boxShadow: 'none' },
  loadingPlaceholder: { ...theme.loadingPlaceholder, boxShadow: 'none' },
}))

const objectConfig: UpmadeObjectConfig = {
  isRotatable: object => !(object instanceof UpmadeIframeObject),
}

const session = new UpmadeChatSession({ transport: createGenerativeUiTransport() })
</script>

<template>
  <div :style="hostStyle">
    <div :style="contentStyle">
      <UpmadeEditor
        editorId="generative-ui-build"
        theme="light"
        :themes="themes"
        :objectConfig="objectConfig"
        :isPanningEnabled="false"
        :isZoomingEnabled="false"
        :isChatBoxVisible="true"
        :chatSession="session"
        :chatBoxValue="BUILD_PROMPT"
        :style="contentEditorStyle"
      />
      <InfoPanel width="260px" bodyPadding="0" contentColumn>
        <ChatTranscript :session="session" />
      </InfoPanel>
    </div>
  </div>
</template>
