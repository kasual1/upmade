<script lang="ts">
  import { sortByOrder } from '@upmade/widget/client';
  import { addItems, widget } from './widget';

  let data = $state.raw(widget.data.get());
  widget.data.subscribe(change => (data = change.data));
  const items = $derived(sortByOrder(data.items));

  function addOnEnter(event: KeyboardEvent & { currentTarget: HTMLInputElement }) {
    const input = event.currentTarget;
    // With an input method, Enter also confirms a word. All browsers give it the code 229 then.
    if (event.key === 'Enter' && event.keyCode !== 229 && input.value.trim()) {
      widget.data.update(addItems(widget.data.get(), [input.value.trim()]));
      input.value = '';
    }
  }
</script>

<input class="title" aria-label="Title" {@attach element => widget.bindText(element, ['title'])} />
<ul>
  {#each items as [id, { text, done }] (id)}
    <li>
      <label>
        <input
          type="checkbox"
          checked={done}
          onchange={event => widget.data.update({ items: { [id]: { done: event.currentTarget.checked } } })}
        />
        <span>{text}</span>
      </label>
      <button type="button" aria-label="Delete" onclick={() => widget.data.update({ items: { [id]: null } })}>
        &times;
      </button>
    </li>
  {/each}
</ul>
<input class="new" aria-label="New task" placeholder="Add a task" maxlength="500" onkeydown={addOnEnter} />
