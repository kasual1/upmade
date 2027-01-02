<script setup lang="ts">
import { sortByOrder } from '@upmade/widget/client';
import { computed, onMounted, shallowRef, useTemplateRef } from 'vue';
import { addItems, widget } from './widget';

const data = shallowRef(widget.data.get());
widget.data.subscribe(change => (data.value = change.data));
const items = computed(() => sortByOrder(data.value.items));

const title = useTemplateRef('title');
onMounted(() => widget.bindText(title.value!, ['title']));

function addOnEnter(event: KeyboardEvent) {
  const input = event.currentTarget as HTMLInputElement;
  // With an input method, Enter also confirms a word. All browsers give it the code 229 then.
  if (event.keyCode !== 229 && input.value.trim()) {
    widget.data.update(addItems(widget.data.get(), [input.value.trim()]));
    input.value = '';
  }
}

function setDone(id: string, event: Event) {
  widget.data.update({ items: { [id]: { done: (event.target as HTMLInputElement).checked } } });
}
</script>

<template>
  <input ref="title" class="title" aria-label="Title" />
  <ul>
    <li v-for="[id, { text, done }] in items" :key="id">
      <label>
        <input type="checkbox" :checked="done" @change="setDone(id, $event)" />
        <span>{{ text }}</span>
      </label>
      <button type="button" aria-label="Delete" @click="widget.data.update({ items: { [id]: null } })">&times;</button>
    </li>
  </ul>
  <input class="new" aria-label="New task" placeholder="Add a task" maxlength="500" @keydown.enter="addOnEnter" />
</template>
