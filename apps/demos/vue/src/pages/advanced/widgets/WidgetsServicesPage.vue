<script setup lang="ts">
import {
  getEditorRef,
  HttpAssetProvider,
  UpmadeEditor,
  type UpmadeWidgetObject,
  type UpmadeWidgetRegistration,
} from '@upmade/vue-editor'
import { photoWidget } from '@upmade/widget-photo'
import { ref, shallowRef } from 'vue'
import { useInfoPanel } from '../../../components/info-panel'
import InfoPanel from '../../../components/InfoPanel.vue'
import InfoPanelToggle from '../../../components/InfoPanelToggle.vue'
import Toolbar from '../../../components/Toolbar.vue'
import { vueThemeDark } from '../../../const/vue-theme-dark'
import { vueThemeLight } from '../../../const/vue-theme-light'
import { contentEditorStyle, contentStyle, hostStyle } from '../../shared/demo-shared'
import { removeBackground } from './remove-background'

const infoPanel = useInfoPanel({ hasToolbarToggle: true, showOnMobile: true })
const editor = getEditorRef('editor')
const themes = [vueThemeLight, vueThemeDark]
/** Where the board finds its pictures: the photo "mug" is the file mug.webp of this app. */
const assetStorage = { providers: [HttpAssetProvider.with({ resolveUrl: id => `${encodeURIComponent(id)}.webp`, quiet: true })] }
const photo = shallowRef<UpmadeWidgetObject | null>(null)
const log = ref<string[]>([])

const widgets: UpmadeWidgetRegistration[] = [
  {
    widget: photoWidget,
    services: {
      // Runs in the app, not in the widget. So an API key stays on your side.
      'remove-background': async ({ image }: { image: Blob }, { caller }) => {
        log.value.push(`remove-background (${caller})`, `← ${describe(image)}`)
        const cutout = await removeBackground(image)
        log.value.push(`→ ${describe(cutout)}`)
        return { image: cutout }
      },
    },
  },
]

function describe(image: Blob) {
  return `${image.type}, ${Math.round(image.size / 1024)} KB`
}

async function onReady() {
  const data = { name: 'Mug', original: { $asset: 'mug' } }
  photo.value =
    (await editor.value?.addWidget(photoWidget, { x: -170, y: -205, width: 340, height: 340, data })) ?? null
}

async function removePhotoBackground() {
  if (!photo.value) {
    return
  }

  await editor.value?.callWidget(photo.value, 'remove_background', {})
}
</script>

<template>
  <div :style="hostStyle">
    <Toolbar>
      <button :disabled="!photo" @click="removePhotoBackground">Remove Background</button>
      <InfoPanelToggle :panel="infoPanel" />
    </Toolbar>
    <div :style="contentStyle">
      <UpmadeEditor
        ref="editor"
        editorId="widgets-services"
        theme="light"
        :themes="themes"
        :widgets="widgets"
        :assetStorageConfig="assetStorage"
        :isPanningEnabled="false"
        :isZoomingEnabled="false"
        :isMoreMenuVisible="false"
        :isWorkspaceManagerVisible="false"
        :style="contentEditorStyle"
        @isReady="onReady"
      />
      <InfoPanel :panel="infoPanel" width="240px">
        <h3>Service Calls</h3>
        <p v-if="log.length === 0">Remove the background, and the app logs the call here.</p>
        <pre>{{ log.join('\n') }}</pre>
      </InfoPanel>
    </div>
  </div>
</template>

<style scoped>
pre {
  margin: 0;
  white-space: pre-wrap;
}
</style>
