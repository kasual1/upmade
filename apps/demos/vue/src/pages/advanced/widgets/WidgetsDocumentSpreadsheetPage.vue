<script setup lang="ts">
import { getEditorRef, UpmadeEditor } from '@upmade/vue-editor'
import { documentWidget } from '@upmade/widget-document'
import { spreadsheetWidget } from '@upmade/widget-spreadsheet'
import { vueThemeDark } from '../../../const/vue-theme-dark'
import { vueThemeLight } from '../../../const/vue-theme-light'
import { editorStyle, hostStyle } from '../../shared/demo-shared'
import { INVITATION, SHOPPING_LIST } from './widgets-content'

const editor = getEditorRef('editor')
const themes = [vueThemeLight, vueThemeDark]
const widgets = [documentWidget, spreadsheetWidget]

async function onReady() {
  if (!editor.value) {
    return
  }

  // Next to each other, or below each other on phones.
  const isNarrow = (await editor.value.getViewport()).width < 600
  const [documentPlace, sheetPlace] = isNarrow
    ? [{ x: 0, y: 0, width: 436, height: 300 }, { x: 0, y: 360, width: 436, height: 240 }]
    : [{ x: 0, y: 0, width: 370, height: 400 }, { x: 400, y: 0, width: 436, height: 280 }]

  await editor.value.addWidget(documentWidget, { ...documentPlace, data: INVITATION })
  const sheet = await editor.value.addWidget(spreadsheetWidget, sheetPlace)
  if (!sheet) {
    return
  }

  await editor.value.callWidget(sheet, 'set_cells', { cells: SHOPPING_LIST })
  await editor.value.callWidget(sheet, 'format_cells', { range: 'A1:D1', format: { bold: true, border: 'bottom' } })
  await editor.value.callWidget(sheet, 'format_cells', { range: 'C2:D5', format: { number: 'currency:EUR' } })
  // On phones, the toolbar needs some room below.
  await (isNarrow ? editor.value.setViewport(218, 348, 0.69) : editor.value.centerAllObjects(false))
}
</script>

<template>
  <div :style="hostStyle">
    <UpmadeEditor
      ref="editor"
      editorId="widgets-document-spreadsheet"
      theme="light"
      :themes="themes"
      :widgets="widgets"
      :isPanningEnabled="false"
      :isZoomingEnabled="false"
      :isMoreMenuVisible="false"
      :isWorkspaceManagerVisible="false"
      :style="editorStyle"
      @isReady="onReady"
    />
  </div>
</template>
