<script setup lang="ts">
import {
  getEditorRef,
  UpmadeChatSession,
  UpmadeEditor,
  UpmadeIframeObject,
  type UpmadeObjectConfig,
  type UpmadeObjectTitlebarActionEvent,
  type UpmadeObjectTitlebarConfig,
} from '@upmade/vue-editor'
import { vueThemeDark } from '../../../const/vue-theme-dark'
import { vueThemeLight } from '../../../const/vue-theme-light'
import { editorStyle, hostStyle } from '../../shared/demo-shared'
import { BUILD_PROMPT, createGenerativeUiTransport } from './widget-script'

const editor = getEditorRef('editor')

const themes = [vueThemeLight, vueThemeDark].map(theme => ({
  ...theme,
  iframe: { borderRadius: '22px', boxShadow: 'none' },
  loadingPlaceholder: { ...theme.loadingPlaceholder, boxShadow: 'none' },
}))

const objectConfig: UpmadeObjectConfig = {
  isRotatable: object => !(object instanceof UpmadeIframeObject),
  hasTitlebar: object => object instanceof UpmadeIframeObject,
}

const objectTitlebar: UpmadeObjectTitlebarConfig = {
  right: [
    {
      id: 'color',
      type: 'menu',
      icon: 'palette',
      tooltip: 'Color',
      items: [
        { id: 'green', label: 'Green' },
        { id: 'blue', label: 'Blue' },
        { id: 'pink', label: 'Pink' },
        { id: 'purple', label: 'Purple' },
      ],
    },
  ],
}

const session = new UpmadeChatSession({ transport: createGenerativeUiTransport() })

async function onTitlebarAction(event: CustomEvent<UpmadeObjectTitlebarActionEvent>) {
  const { elementId, menuItemId, objectId } = event.detail

  if (elementId !== 'color' || !menuItemId) {
    return
  }

  const ui = await editor.value?.getObjectById(objectId)

  if (!ui || ui.isLoading) {
    return
  }

  void session.send({
    text: `Make it ${menuItemId}`,
    chips: [{ id: objectId, label: ui.name ?? 'Generated UI', objectId }],
  })
}
</script>

<template>
  <div :style="hostStyle">
    <UpmadeEditor
      ref="editor"
      editorId="generative-ui-titlebar"
      theme="light"
      :themes="themes"
      :objectConfig="objectConfig"
      :objectTitlebar="objectTitlebar"
      :isPanningEnabled="false"
      :isZoomingEnabled="false"
      :isChatBoxVisible="true"
      :chatSession="session"
      :chatBoxValue="BUILD_PROMPT"
      :style="editorStyle"
      @objectTitlebarAction="onTitlebarAction"
    />
  </div>
</template>
