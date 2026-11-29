# upmade-drilldown-menu

A menu whose items can have nested children, at any depth. Picking an item with children keeps the menu open and slides its children in from the right, under a header with a back button and the parent's label; going back slides the previous level in again. Picking an item without children emits `itemSelect` with the item and its immediate parent (`null` on the root level).

The menu looks like `upmade-menu` and uses its `--upmade-menu-*` and `--upmade-menu-item-*` CSS custom properties. Its height animates between levels; each level scrolls on its own when taller than `--upmade-portal-max-height`. With `prefers-reduced-motion: reduce`, levels switch without animation.

It shows the items it is given and never changes them. New `items` (or `reset()`) show the root level again.

## Usage

```html
<upmade-portal anchor={anchor} onClose={close}>
  <upmade-drilldown-menu items={menuItems} backLabel="Back" onItemSelect={select}></upmade-drilldown-menu>
</upmade-portal>
```

## Keyboard

| Key                      | Action                                                                 |
| ------------------------ | ---------------------------------------------------------------------- |
| `ArrowDown` / `ArrowUp`  | Moves focus within the shown level, wrapping; includes the back button |
| `Home` / `End`           | Focuses the first / last entry of the shown level                      |
| `Enter` / `Space`        | Picks the focused item, or opens its children                          |
| `ArrowRight`             | Opens the focused item's children                                      |
| `ArrowLeft` / `Backspace`| Goes back one level and focuses the item that was opened               |

Escape and Tab are left to the surrounding `upmade-portal`.

<!-- Auto Generated Below -->


## Overview

A menu whose items can have nested children (any depth). Picking an item with children keeps the menu
open and slides its children in, with a header to go back; picking any other item emits `itemSelect`.
Looks like `upmade-menu` and uses its `--upmade-menu-*` CSS variables.

With `virtualFocus`, the menu never takes focus, e.g. while an input keeps it for typing: a highlighted row stands in
for the focused one, and the input forwards its keys as `keydown` events dispatched on the menu's element.

## Properties

| Property       | Attribute       | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Type                     | Default     |
| -------------- | --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ | ----------- |
| `backLabel`    | `back-label`    | Accessible label of the back button of nested levels.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | `string`                 | `'Back'`    |
| `highlightKey` | `highlight-key` | With `virtualFocus`: when it changes, e.g. with a new filter, the first item of the shown level is highlighted.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | `string`                 | `undefined` |
| `items`        | --              | Items of the root level. An item with `children` opens them as the next level instead of being picked.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | `IUpmadeMenuItem<any>[]` | `[]`        |
| `virtualFocus` | `virtual-focus` | Leaves focus where it is, e.g. in an input the user types into, instead of moving it into the menu. A highlighted row then stands in for the focused one: the pointer moves it, and so do the keys dispatched on the menu's element as `keydown` events (↑ and ↓, which reach a nested level's back row too, → or Enter to open an item's children, ← or Enter on the back row to go back, Enter or Tab to pick). A key the menu used is marked with `preventDefault()`. When `items` change, the shown level and the highlighted row stay while they are still there. A polite live region announces the highlighted row. | `boolean`                | `false`     |


## Events

| Event        | Description                                                                                            | Type                                      |
| ------------ | ------------------------------------------------------------------------------------------------------ | ----------------------------------------- |
| `itemSelect` | Emitted when an item without children is picked, with its immediate parent (`null` on the root level). | `CustomEvent<IUpmadeMenuItemSelectEvent>` |


## Methods

### `reset() => Promise<void>`

Shows the root level again, without animation.

#### Returns

Type: `Promise<void>`




## Dependencies

### Used by

 - [upmade-chat-box](../upmade-chat-box)

### Depends on

- upmade-icon

### Graph
```mermaid
graph TD;
  upmade-drilldown-menu --> upmade-icon
  upmade-chat-box --> upmade-drilldown-menu
  style upmade-drilldown-menu fill:#f9f,stroke:#333,stroke-width:4px
```

----------------------------------------------

*Built with [StencilJS](https://stenciljs.com/)*
