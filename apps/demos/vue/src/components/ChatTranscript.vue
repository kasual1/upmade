<script setup lang="ts">
import { nextTick, ref, shallowRef, watch } from 'vue'
import type { UpmadeChatMessage, UpmadeChatSession } from '@upmade/vue-editor'

/**
 * Lists the messages of a chat session in an info panel next to the editor. The chat box only takes prompts, so an app
 * shows the conversation itself: `session.messages`, read again on each `change` event.
 */
const props = defineProps<{ session: UpmadeChatSession }>()

const ROLE_LABELS: Record<UpmadeChatMessage['role'], string> = { user: 'You', assistant: 'Model', tool: 'Tools' }

/** A message as one line: its texts, and its tool calls (→) and tool results (←) by name. */
function describeMessage(message: UpmadeChatMessage): string {
  return message.parts
    .map(part => {
      if (part.type === 'text') return part.text
      if (part.type === 'tool-call')
        return part.name === 'call_widget' ? `→ ${part.name}: ${(part.input as { action: string }).action}` : `→ ${part.name}`
      if (part.type === 'tool-result') return `← ${part.name}${part.isError ? ' (failed)' : ''}`
      return `[${part.type}]`
    })
    .join('\n')
}

const messages = shallowRef<readonly UpmadeChatMessage[]>([])

// Follows the given session: another session shows its own messages.
watch(
  () => props.session,
  (session, _previous, onCleanup) => {
    messages.value = session.messages
    onCleanup(session.on('change', () => (messages.value = session.messages)))
  },
  { immediate: true },
)

const list = ref<HTMLOListElement | null>(null)

// Keeps the newest message in view.
watch(messages, async () => {
  await nextTick()
  const panel = list.value?.parentElement
  panel?.scrollTo({ top: panel.scrollHeight, behavior: 'smooth' })
})
</script>

<template>
  <ol ref="list" class="chat-transcript" aria-label="Conversation">
    <li v-if="messages.length === 0" class="empty">The conversation shows up here.</li>
    <li v-for="(message, index) in messages" :key="index" :data-role="message.role">
      <span class="role">{{ ROLE_LABELS[message.role] }}</span>
      <span class="text">{{ describeMessage(message) }}</span>
    </li>
  </ol>
</template>

<style scoped>
/* Shown inside an InfoPanel, which draws the frame and scrolls. */
.chat-transcript {
  list-style: none;
  margin: 0;
  padding: 8px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 12px;
}

li {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 6px 8px;
  border: 1px solid #e5e5e0;
  border-radius: 6px;
  background: #fff;
}

li[data-role='user'] {
  border-color: #a5edbf;
  background: #e2faeb;
}

.role {
  color: #333;
  font-weight: 600;
}

.text {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  color: #333;
}

li[data-role='tool'] .text {
  color: #666;
}

li.empty {
  border: none;
  background: none;
  color: #888;
}
</style>
