import { sortByOrder } from '@upmade/widget/client';
import { useEffect, useRef, useSyncExternalStore, type KeyboardEvent } from 'react';
import { addItems, widget } from './widget';

/** `onReady` is called once everything is on the page. */
export function App({ onReady }: { onReady: () => void }) {
  const { items } = useSyncExternalStore(widget.data.subscribe, widget.data.get);
  const title = useRef<HTMLInputElement>(null);

  useEffect(() => widget.bindText(title.current!, ['title']), []);
  useEffect(onReady, [onReady]);

  const addOnEnter = ({ key, nativeEvent, currentTarget: input }: KeyboardEvent<HTMLInputElement>) => {
    // With an input method, Enter also confirms a word. All browsers give it the code 229 then.
    if (key === 'Enter' && nativeEvent.keyCode !== 229 && input.value.trim()) {
      widget.data.update(addItems(widget.data.get(), [input.value.trim()]));
      input.value = '';
    }
  };

  return (
    <>
      <input ref={title} className="title" aria-label="Title" />
      <ul>
        {sortByOrder(items).map(([id, { text, done }]) => (
          <li key={id}>
            <label>
              <input
                type="checkbox"
                checked={done}
                onChange={event => widget.data.update({ items: { [id]: { done: event.target.checked } } })}
              />
              <span>{text}</span>
            </label>
            <button type="button" aria-label="Delete" onClick={() => widget.data.update({ items: { [id]: null } })}>
              &times;
            </button>
          </li>
        ))}
      </ul>
      <input className="new" aria-label="New task" placeholder="Add a task" maxLength={500} onKeyDown={addOnEnter} />
    </>
  );
}
