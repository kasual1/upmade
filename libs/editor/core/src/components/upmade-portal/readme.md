# upmade-portal



<!-- Auto Generated Below -->


## Properties

| Property         | Attribute    | Description                                                                                                                                                                                                                    | Type                      | Default     |
| ---------------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------- | ----------- |
| `anchor`         | --           |                                                                                                                                                                                                                                | `HTMLElement`             | `undefined` |
| `animated`       | `animated`   | Whether the content fades and scales in as it opens, from the side of the anchor it opens on, and back out as it closes. Off by default. Without motion (`prefers-reduced-motion`), it opens and closes at once.               | `boolean`                 | `false`     |
| `autoFocus`      | `auto-focus` |                                                                                                                                                                                                                                | `boolean`                 | `true`      |
| `offsetX`        | `offset-x`   |                                                                                                                                                                                                                                | `number`                  | `undefined` |
| `offsetY`        | `offset-y`   |                                                                                                                                                                                                                                | `number`                  | `undefined` |
| `position`       | `position`   | Where the content goes: `'auto'` (the default) below the target, else above it, aligned to the target's side nearer the edge of the viewport; `'above-start'` above the target, aligned to its left edge, while it fits there. | `"above-start" \| "auto"` | `'auto'`    |
| `positionTarget` | --           | The element the content is placed against, when other than `anchor`. The anchor still counts as part of the portal for outside clicks and gets the focus back on Escape.                                                       | `HTMLElement`             | `undefined` |


## Events

| Event   | Description | Type                |
| ------- | ----------- | ------------------- |
| `close` |             | `CustomEvent<void>` |


## Slots

| Slot | Description      |
| ---- | ---------------- |
|      | The default slot |


## Dependencies

### Used by

 - [upmade-chat-box](../upmade-chat-box)
 - [upmade-editor](../upmade-editor)
 - [upmade-menu-item](../upmade-menu-item)
 - [upmade-more-menu](../upmade-more-menu)
 - [upmade-split-button](../upmade-split-button)

### Graph
```mermaid
graph TD;
  upmade-chat-box --> upmade-portal
  upmade-editor --> upmade-portal
  upmade-menu-item --> upmade-portal
  upmade-more-menu --> upmade-portal
  upmade-split-button --> upmade-portal
  style upmade-portal fill:#f9f,stroke:#333,stroke-width:4px
```

----------------------------------------------

*Built with [StencilJS](https://stenciljs.com/)*
