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

  await editor.value.addWidget(documentWidget, { x: -590, y: -230, width: 500, height: 460, data: INVITATION })
  const sheet = await editor.value.addWidget(spreadsheetWidget, { x: -50, y: -230, width: 640, height: 360 })
  if (!sheet) {
    return
  }

  await editor.value.callWidget(sheet, 'set_cells', { cells: SHOPPING_LIST })
  await editor.value.callWidget(sheet, 'format_cells', { range: 'A1:D1', format: { bold: true, fill: '#e5e7eb' } })
  await editor.value.callWidget(sheet, 'format_cells', { range: 'C2:D5', format: { number: 'currency:EUR' } })
  await editor.value.centerAllObjects(false)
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
      :style="editorStyle"
      @isReady="onReady"
    />
  </div>
</template>
