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

## Properties

| Property    | Attribute    | Description                                                                                            | Type                     | Default  |
| ----------- | ------------ | ------------------------------------------------------------------------------------------------------ | ------------------------ | -------- |
| `backLabel` | `back-label` | Accessible label of the back button of nested levels.                                                  | `string`                 | `'Back'` |
| `items`     | --           | Items of the root level. An item with `children` opens them as the next level instead of being picked. | `IUpmadeMenuItem<any>[]` | `[]`     |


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
