<script setup lang="ts">
import {
  createScriptedTransport,
  UpmadeChatSession,
  UpmadeEditor,
  type UpmadeChatMessage,
  type UpmadeChatRequest,
  type UpmadeChatTransport,
} from '@upmade/vue-editor'
import { ref, shallowRef } from 'vue'
import { vueThemeDark } from '../../../const/vue-theme-dark'
import { vueThemeLight } from '../../../const/vue-theme-light'
import { contentEditorStyle, contentStyle, hostStyle, toolbarStyle } from '../../shared/demo-shared'
import { answerInstructionsPrompt, SUGGESTED_PROMPT } from './instructions-script'

/** The design systems to pick from, as the `instructions` the model gets. */
const DESIGN_SYSTEMS = {
  Green: 'Build every widget with our design system: background #ccf6db, text color #0a0a0a, accent color #4ade80, text on accent #0a0a0a, corners 28px, font system-ui.',
  Blue: 'Build every widget with our design system: background #d7eeff, text color #0a0a0a, accent color #6fc3ff, text on accent #0a0a0a, corners 12px, font system-ui.',
  Mono: 'Build every widget with our design system: background #f4f4f2, text color #0a0a0a, accent color #0a0a0a, text on accent #ffffff, corners 0px, font monospace.',
}

type DesignSystemName = keyof typeof DESIGN_SYSTEMS

const designSystems = Object.keys(DESIGN_SYSTEMS) as DesignSystemName[]
const designSystem = ref<DesignSystemName>('Green')
const lastRequest = shallowRef<UpmadeChatRequest | null>(null)

// Widgets without a frame of their own: the design system decides on the corners.
const themes = [vueThemeLight, vueThemeDark].map(theme => ({ ...theme, iframe: { borderRadius: '0px', boxShadow: 'none' } }))

const scripted = createScriptedTransport(answerInstructionsPrompt, { delayMs: 400, stream: { chunkSize: 40, chunkDelayMs: 12 } })

const transport: UpmadeChatTransport = (request, options) => {
  lastRequest.value = request
  return scripted(request, options)
}

const session = shallowRef(createSession(designSystem.value))

function createSession(name: DesignSystemName, messages: readonly UpmadeChatMessage[] = []) {
  return new UpmadeChatSession({ transport, instructions: DESIGN_SYSTEMS[name], messages: [...messages] })
}

function setDesignSystem(event: Event) {
  const name = (event.target as HTMLSelectElement).value as DesignSystemName
  designSystem.value = name

  // Instructions are fixed for a session's lifetime: a new session takes over the conversation.
  const previousSession = session.value
  const newSession = createSession(name, previousSession.messages)
  previousSession.stop()
  session.value = newSession
}
</script>

<template>
  <div :style="hostStyle">
    <div class="instructions-toolbar" :style="toolbarStyle">
      <label>
        <span>Design system</span>
        <select :value="designSystem" @change="setDesignSystem">
          <option v-for="name in designSystems" :key="name" :value="name">{{ name }}</option>
        </select>
      </label>
    </div>
    <div :style="contentStyle">
      <UpmadeEditor
        editorId="ai-integration-instructions"
        theme="light"
        :themes="themes"
        :isPanningEnabled="false"
        :isZoomingEnabled="false"
        :isChatBoxVisible="true"
        :chatSession="session"
        :chatBoxValue="SUGGESTED_PROMPT"
        :style="contentEditorStyle"
      />
      <aside class="instructions-request" aria-label="What your server gets">
        <h2>What your server gets</h2>
        <p class="hint">With every request, next to the messages and tools.</p>
        <template v-if="lastRequest">
          <h3>instructions</h3>
          <pre>{{ lastRequest.instructions }}</pre>
        </template>
        <p v-else class="hint">Send a prompt to see the newest request.</p>
      </aside>
    </div>
  </div>
</template>

<style scoped>
.instructions-toolbar label {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: #333;
}

/* Like the framework picker in the docs' navbar. */
.instructions-toolbar select {
  appearance: none;
  padding: 5px 32px 5px 14px;
  border: 2px solid #0a0a0a;
  border-radius: 999px;
  background: #fff
    url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 12'%3E%3Cpath d='M2.5 4.5 6 8l3.5-3.5' fill='none' stroke='%230a0a0a' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E")
    right 12px center / 12px no-repeat;
  color: #0a0a0a;
  font: inherit;
  font-weight: 600;
  line-height: 1.35;
  cursor: pointer;
}

.instructions-toolbar select:hover {
  background-color: #ececee;
}

.instructions-toolbar select:focus-visible {
  outline: 2.5px solid #19793c;
  outline-offset: 3px;
}

/* The open menu, in browsers that can style it. Others show their own. */
@supports (appearance: base-select) {
  .instructions-toolbar select,
  .instructions-toolbar select::picker(select) {
    appearance: base-select;
  }

  .instructions-toolbar select::picker-icon {
    display: none;
  }

  .instructions-toolbar select::picker(select) {
    margin-top: 6px;
    padding: 6px;
    border: 2px solid #0a0a0a;
    border-radius: 16px;
    background: #fff;
    box-shadow: 0 1px 2px rgba(16, 16, 24, 0.04), 0 14px 36px rgba(16, 16, 24, 0.12);
  }

  .instructions-toolbar option {
    padding: 6px 12px;
    border-radius: 10px;
    font-weight: 400;
  }

  .instructions-toolbar option:hover,
  .instructions-toolbar option:focus-visible {
    outline: none;
    background: #ececee;
  }

  .instructions-toolbar option:checked {
    background: #ccf6db;
    color: #19793c;
    font-weight: 600;
  }

  .instructions-toolbar option::checkmark {
    display: none;
  }
}

.instructions-request {
  width: 260px;
  box-sizing: border-box;
  overflow: auto;
  padding: 8px 12px;
  border-left: 2px solid #0a0a0a;
  background: #fafaf8;
  font-size: 12px;
  color: #333;
}

.instructions-request h2 {
  margin: 0 0 4px;
  font-size: 13px;
}

.instructions-request h3 {
  margin: 10px 0 4px;
  font-size: 12px;
  font-family: monospace;
  color: #666;
}

.instructions-request pre {
  margin: 0;
  padding: 6px 8px;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  background: #fff;
  border: 1px solid #e5e5e0;
  border-radius: 6px;
}

.instructions-request .hint {
  margin: 0 0 8px;
  color: #888;
}
</style>
